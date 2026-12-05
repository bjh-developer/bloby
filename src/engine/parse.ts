import type { CalEvent, EventType, ParsedRequest, Relationship, Tone } from "../types.js";
import { clamp } from "./eventTypes.js";

export const EVENT_TYPES: readonly EventType[] = [
  "focus",
  "oneOnOne",
  "teamMeeting",
  "bigMeeting",
  "bigSocial",
  "hangout",
  "helpingFriend",
  "familyMeal",
  "admin",
  "travel",
  "exercise",
  "rest",
] as const;

export const RELATIONSHIPS: readonly Relationship[] = [
  "friend",
  "family",
  "boss",
  "colleague",
  "stranger",
] as const;

export interface RawCalEvent {
  id: string;
  title: string;
  date: string;
  start: number;
  end: number;
}

export interface EventClassification {
  id: string;
  type: string;
  intensity: number;
  skippability: number;
  isFixed: boolean;
}

const EVENT_TYPE_SET = new Set<string>(EVENT_TYPES);
const RELATIONSHIP_SET = new Set<string>(RELATIONSHIPS);

export function eventTypeOf(s: string): EventType {
  return EVENT_TYPE_SET.has(s) ? (s as EventType) : "hangout";
}

export function relationOf(s: string): Relationship {
  return RELATIONSHIP_SET.has(s) ? (s as Relationship) : "friend";
}

export function defaultTone(rel: string): Tone {
  return relationOf(rel) === "friend" ? "singlish" : "polite";
}

function parseTimeMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 24 || min < 0 || min > 59 || (h === 24 && min > 0)) {
    return null;
  }
  return h * 60 + min;
}

export function parseRequest(json: unknown): ParsedRequest {
  const raw: unknown = typeof json === "string" ? JSON.parse(json) : json;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Malformed request JSON: expected object");
  }
  const o = raw as Record<string, unknown>;
  if (
    typeof o.requester !== "string" ||
    typeof o.relationship !== "string" ||
    typeof o.summary !== "string" ||
    typeof o.dateISO !== "string" ||
    typeof o.startTime !== "string" ||
    typeof o.endTime !== "string" ||
    typeof o.type !== "string" ||
    typeof o.effortNote !== "string" ||
    typeof o.durationMinutes !== "number" ||
    !Number.isFinite(o.durationMinutes) ||
    typeof o.intensity !== "number" ||
    !Number.isFinite(o.intensity)
  ) {
    throw new Error("Malformed request JSON: missing or invalid fields");
  }

  return {
    requester: o.requester,
    relationship: o.relationship,
    summary: o.summary,
    dateISO: o.dateISO,
    startTime: o.startTime,
    endTime: o.endTime,
    durationMinutes: o.durationMinutes,
    type: o.type,
    intensity: clamp(o.intensity, 0.7, 1.5),
    effortNote: o.effortNote,
  };
}

export function toCalEvent(p: ParsedRequest): CalEvent | null {
  const date = p.dateISO.trim();
  const startStr = p.startTime.trim();
  if (!date || !startStr) return null;

  const start = parseTimeMinutes(startStr);
  if (start === null) return null;

  const parsedEnd = p.endTime.trim() ? parseTimeMinutes(p.endTime) : null;
  const duration = p.durationMinutes > 0 ? Math.round(p.durationMinutes) : 60;
  const end = parsedEnd !== null && parsedEnd > start ? parsedEnd : Math.min(1440, start + duration);

  return {
    id: `ask-${date}-${start}`,
    title: p.summary.trim() || "request",
    date,
    start,
    end,
    type: eventTypeOf(p.type),
    isFixed: false,
    intensity: clamp(Number.isFinite(p.intensity) ? p.intensity : 1, 0.7, 1.5),
    skippability: 1,
  };
}

export function applyClassification(
  raw: RawCalEvent[],
  ratings: EventClassification[]
): CalEvent[] {
  const byId = new Map<string, EventClassification>();
  for (const r of ratings) {
    if (r && typeof r.id === "string") {
      byId.set(r.id, r);
    }
  }

  return raw.map((item) => {
    const r = byId.get(item.id);
    if (!r) {
      return {
        id: item.id,
        title: item.title,
        date: item.date,
        start: item.start,
        end: item.end,
        type: "hangout",
        isFixed: false,
        intensity: 1,
        skippability: 1,
      };
    }

    return {
      id: item.id,
      title: item.title,
      date: item.date,
      start: item.start,
      end: item.end,
      type: eventTypeOf(r.type),
      isFixed: Boolean(r.isFixed),
      intensity: clamp(Number.isFinite(r.intensity) ? r.intensity : 1, 0.7, 1.5),
      skippability: clamp(Number.isFinite(r.skippability) ? r.skippability : 1, 0, 1),
    };
  });
}
