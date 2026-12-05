import type { ParsedRequest, ReplyPack } from "./types";
import type { EventClassification, RawCalEvent } from "./engine/parse";

export class ApiError extends Error {
  status?: number;
  napping: boolean;

  constructor(message: string, status?: number, napping = true) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.napping = napping;
  }
}

export interface MediaPart {
  mimeType: string;
  data: string;
}

export interface ReadPayload {
  images?: MediaPart[];
  audio?: MediaPart;
  text?: string;
  today?: string;
  weekday?: string;
}

export interface ExplainPayload {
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

async function postJson<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network error", undefined, true);
  }

  if (!res.ok) {
    let msg = "napping";
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // ignore non-json error
    }
    throw new ApiError(msg, res.status, true);
  }

  return (await res.json()) as T;
}

export function apiRead(payload: ReadPayload): Promise<ParsedRequest> {
  return postJson<ParsedRequest>("/api/read", payload);
}

export function apiExplain(payload: ExplainPayload): Promise<ReplyPack> {
  return postJson<ReplyPack>("/api/explain", payload);
}

export function apiClassify(
  events: RawCalEvent[],
  clock?: { today?: string; weekday?: string }
): Promise<EventClassification[]> {
  return postJson<EventClassification[]>("/api/classify", {
    events,
    today: clock?.today,
    weekday: clock?.weekday,
  });
}

export async function apiSpeak(text: string): Promise<Blob> {
  const res = await fetch("/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    throw new ApiError("speak failed", res.status, false);
  }
  return res.blob();
}
