import type { CalEvent, EventType } from "../types.js";

export const WEIGHT_PER_HOUR: Record<EventType, number> = {
  focus: 4,
  oneOnOne: 5,
  teamMeeting: 7,
  bigMeeting: 10,
  bigSocial: 8,
  hangout: 5,
  helpingFriend: 9,
  familyMeal: 4,
  admin: 3,
  travel: 3,
  exercise: 6,
  rest: 4,
};

const LABELS: Record<EventType, string> = {
  focus: "deep work",
  oneOnOne: "1-on-1",
  teamMeeting: "team meeting",
  bigMeeting: "big meeting",
  bigSocial: "big social",
  hangout: "hangout",
  helpingFriend: "helping a friend",
  familyMeal: "family meal",
  admin: "admin",
  travel: "travel",
  exercise: "exercise",
  rest: "rest",
};

export function isRecovery(t: EventType): boolean {
  return t === "exercise" || t === "rest";
}

export function label(t: EventType): string {
  return LABELS[t];
}

export function minutes(e: Pick<CalEvent, "start" | "end">): number {
  return e.end - e.start;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
