export type EventType = "focus" | "oneOnOne" | "teamMeeting" | "bigMeeting" | "bigSocial" | "hangout"
  | "helpingFriend" | "familyMeal" | "admin" | "travel" | "exercise" | "rest";
export interface CalEvent {
  id: string; title: string; date: string;      // yyyy-mm-dd
  start: number; end: number;                   // minutes from local midnight
  type: EventType; isFixed: boolean;
  intensity: number;     // Gemini's "how heavy is this one", default 1, engine clamps 0.7..1.5
  skippability: number;  // 0 = never drop, 1 = easy to drop, default 1, engine clamps 0..1
}
export type Multipliers = Partial<Record<EventType, number>>;
export type EnergyBand = "full" | "good" | "okay" | "low" | "empty";
export type VerdictKind = "accept" | "counter" | "swap" | "decline";
export interface Verdict {
  kind: VerdictKind; baseEnd: number; fullEnd: number; projectedEnd: number; nextDayStart: number;
  drop: CalEvent | null; counterEnd: number | null; alternative: VerdictKind | null; clashes: CalEvent[];
}
export type Relationship = "friend" | "family" | "boss" | "colleague" | "stranger";
export type Tone = "polite" | "firm" | "singlish";
export interface ParsedRequest { requester: string; relationship: string; summary: string; dateISO: string;
  startTime: string; endTime: string; durationMinutes: number; type: string; intensity: number; effortNote: string; }
export interface ReplyPack { reason: string; polite: string; firm: string; singlish: string; }
export type BlobFace = "full" | "good" | "okay" | "low" | "empty" | "accept" | "counter" | "swap" | "decline" | "thinking" | "napping";
