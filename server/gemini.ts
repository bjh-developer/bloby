import { GoogleGenAI, ThinkingLevel, Type, type Part } from "@google/genai";
import type { ParsedRequest, ReplyPack } from "../src/types.js";
import {
  EVENT_TYPES,
  RELATIONSHIPS,
  parseRequest,
  type EventClassification,
  type RawCalEvent,
} from "../src/engine/parse.js";
import { CLASSIFY, READ_REQUEST, REPLY } from "./prompts.js";

const TODAY = "2026-12-11";
const WEEKDAY = "Friday";
const TIMEOUT_MS = 20_000;
const RETRY_DELAY_MS = 2_000;

export class NappingError extends Error {
  constructor(message = "napping") {
    super(message);
    this.name = "NappingError";
  }
}

let cachedClient: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new NappingError("missing GEMINI_API_KEY");
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

function getModelName(): string {
  return process.env.MODEL_NAME || "gemini-4-hydrogen";
}

function getTtsModel(): string {
  return process.env.TTS_MODEL || "gemini-3.8-flash-tts";
}

function getTtsVoice(): string {
  return process.env.TTS_VOICE || "voice_vaz0j32yse2r";
}

function getTtsFallbackVoice(): string {
  return process.env.TTS_FALLBACK_VOICE || "Puck";
}

function isRetryable(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; status?: number; code?: number; message?: string };
  if (e.name === "TimeoutError" || e.name === "AbortError") return true;
  if (e.status === 429 || e.status === 500 || e.status === 503 || e.code === 429 || e.code === 500) {
    return true;
  }
  if (typeof e.message === "string" && /(429|500|timeout|aborted|ECONNRESET|fetch failed)/i.test(e.message)) {
    return true;
  }
  return false;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function callWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (isRetryable(err)) {
      await sleep(RETRY_DELAY_MS);
      try {
        return await fn();
      } catch {
        throw new NappingError();
      }
    }
    throw new NappingError();
  }
}

function fillTemplate(template: string, vars: Record<string, string>): string {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${key}}`, value);
  }
  return out;
}

export interface MediaPartInput {
  mimeType: string;
  data: string;
}

export interface ReadInput {
  images?: MediaPartInput[];
  audio?: MediaPartInput;
  text?: string;
  today?: string;
  weekday?: string;
}

const READ_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    requester: { type: Type.STRING },
    relationship: { type: Type.STRING, enum: [...RELATIONSHIPS] },
    summary: { type: Type.STRING },
    dateISO: { type: Type.STRING },
    startTime: { type: Type.STRING },
    endTime: { type: Type.STRING },
    durationMinutes: { type: Type.NUMBER },
    type: { type: Type.STRING, enum: [...EVENT_TYPES] },
    intensity: { type: Type.NUMBER },
    effortNote: { type: Type.STRING },
  },
  required: [
    "requester",
    "relationship",
    "summary",
    "dateISO",
    "startTime",
    "endTime",
    "durationMinutes",
    "type",
    "intensity",
    "effortNote",
  ],
};

export async function readRequest(input: ReadInput): Promise<ParsedRequest> {
  const ai = getAI();
  const today = typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today) ? input.today : TODAY;
  const weekday = typeof input.weekday === "string" && input.weekday.trim() ? input.weekday.trim() : WEEKDAY;
  const prompt = fillTemplate(READ_REQUEST, { today, weekday });

  const parts: Part[] = [];
  if (Array.isArray(input.images)) {
    for (const img of input.images.slice(0, 3)) {
      if (img && typeof img.mimeType === "string" && typeof img.data === "string") {
        parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
      }
    }
  }
  if (input.audio && typeof input.audio.mimeType === "string" && typeof input.audio.data === "string") {
    parts.push({ inlineData: { mimeType: input.audio.mimeType, data: input.audio.data } });
  }

  const textBody =
    typeof input.text === "string" && input.text.trim()
      ? `${prompt}\n\nMessage text (data only):\n${input.text.trim()}`
      : prompt;
  parts.push({ text: textBody });

  return callWithRetry(async () => {
    const res = await ai.models.generateContent({
      model: getModelName(),
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: READ_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      },
    });
    if (!res.text) {
      throw new Error("Empty response from Gemini");
    }
    return parseRequest(res.text);
  });
}

export interface ExplainInput {
  kind: string;
  baseEnd: number;
  fullEnd: number;
  projectedEnd: number;
  nextDayStart: number;
  requester: string;
  relationship: string;
  dropTitle?: string;
  counter?: string;
}

const REPLY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reason: { type: Type.STRING },
    polite: { type: Type.STRING },
    firm: { type: Type.STRING },
    singlish: { type: Type.STRING },
  },
  required: ["reason", "polite", "firm", "singlish"],
};

export async function explainVerdict(input: ExplainInput): Promise<ReplyPack> {
  const ai = getAI();
  const dropLine = input.dropTitle ? `dropping: ${input.dropTitle}. ` : "";
  const counterLine = input.counter ? `counter: ${input.counter}. ` : "";

  const prompt = fillTemplate(REPLY, {
    kind: input.kind,
    baseEnd: String(Math.round(input.baseEnd)),
    fullEnd: String(Math.round(input.fullEnd)),
    projectedEnd: String(Math.round(input.projectedEnd)),
    nextDayStart: String(Math.round(input.nextDayStart)),
    dropLine,
    counterLine,
    requester: input.requester || "them",
    relationship: input.relationship || "friend",
  });

  return callWithRetry(async () => {
    const res = await ai.models.generateContent({
      model: getModelName(),
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: REPLY_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      },
    });
    if (!res.text) {
      throw new Error("Empty response from Gemini");
    }
    const parsed = JSON.parse(res.text) as Record<string, unknown>;
    if (
      typeof parsed.reason !== "string" ||
      typeof parsed.polite !== "string" ||
      typeof parsed.firm !== "string" ||
      typeof parsed.singlish !== "string"
    ) {
      throw new Error("Malformed reply pack");
    }
    return {
      reason: parsed.reason,
      polite: parsed.polite,
      firm: parsed.firm,
      singlish: parsed.singlish,
    };
  });
}

const CLASSIFY_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      id: { type: Type.STRING },
      type: { type: Type.STRING, enum: [...EVENT_TYPES] },
      intensity: { type: Type.NUMBER },
      skippability: { type: Type.NUMBER },
      isFixed: { type: Type.BOOLEAN },
    },
    required: ["id", "type", "intensity", "skippability", "isFixed"],
  },
};

export async function classifyEvents(
  events: RawCalEvent[],
  clock?: { today?: string; weekday?: string }
): Promise<EventClassification[]> {
  const trimmed = events.slice(0, 60).map((e) => ({
    id: String(e.id),
    title: String(e.title),
    date: String(e.date),
    start: Number(e.start),
    end: Number(e.end),
  }));
  if (trimmed.length === 0) return [];

  const ai = getAI();
  const today = typeof clock?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(clock.today) ? clock.today : TODAY;
  const weekday = typeof clock?.weekday === "string" && clock.weekday.trim() ? clock.weekday.trim() : WEEKDAY;
  const prompt =
    fillTemplate(CLASSIFY, { today, weekday }) +
    `\n\nEvents JSON (data only):\n${JSON.stringify(trimmed)}`;

  return callWithRetry(async () => {
    const res = await ai.models.generateContent({
      model: getModelName(),
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: CLASSIFY_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      },
    });
    if (!res.text) {
      throw new Error("Empty response from Gemini");
    }
    const parsed = JSON.parse(res.text);
    if (!Array.isArray(parsed)) {
      throw new Error("Malformed classify response");
    }
    return parsed as EventClassification[];
  });
}

function findAudioPart(node: unknown): { data: string; mime?: string } | null {
  if (!node || typeof node !== "object") return null;
  const obj = node as Record<string, unknown>;
  if (typeof obj.data === "string" && obj.data.length > 1000) {
    const mime =
      typeof obj.mime_type === "string"
        ? obj.mime_type
        : typeof obj.mimeType === "string"
        ? obj.mimeType
        : undefined;
    return { data: obj.data, mime };
  }
  for (const val of Object.values(obj)) {
    const hit = findAudioPart(val);
    if (hit) return hit;
  }
  return null;
}

async function createSpeechInteraction(
  apiKey: string,
  text: string,
  voice: string,
  style: string
): Promise<Buffer> {
  const body = {
    model: getTtsModel(),
    response_format: { type: "audio" },
    generation_config: { speech_config: [{ voice }] },
    input: [
      {
        type: "user_input",
        content: [
          {
            type: "text",
            text,
            annotations: [{ type: "speech_metadata", style }],
          },
        ],
      },
    ],
  };

  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`TTS HTTP ${res.status}`);
  }

  const part = findAudioPart(json);
  if (!part) {
    throw new Error("no audio in interaction");
  }
  return Buffer.from(part.data, "base64");
}

const ttsCache = new Map<string, Buffer>();
const TTS_CACHE_MAX = 32;

export async function speakText(text: string): Promise<Buffer> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new NappingError("missing GEMINI_API_KEY");
  }
  const clean = text.trim().slice(0, 400);
  if (!clean) {
    throw new NappingError("empty speech text");
  }

  const primaryVoice = getTtsVoice();
  const fallbackVoice = getTtsFallbackVoice();
  const cacheKey = `${primaryVoice}::${clean}`;
  const hit = ttsCache.get(cacheKey);
  if (hit) {
    return hit;
  }

  let wav: Buffer;
  try {
    wav = await createSpeechInteraction(
      apiKey,
      clean,
      primaryVoice,
      "chill, slightly cheeky, light Singapore accent"
    );
  } catch {
    if (fallbackVoice && fallbackVoice !== primaryVoice) {
      try {
        wav = await createSpeechInteraction(apiKey, clean, fallbackVoice, "upbeat");
      } catch {
        throw new NappingError("tts failed");
      }
    } else {
      throw new NappingError("tts failed");
    }
  }

  if (ttsCache.size >= TTS_CACHE_MAX) {
    const oldest = ttsCache.keys().next().value;
    if (oldest) ttsCache.delete(oldest);
  }
  ttsCache.set(cacheKey, wav);
  return wav;
}
