import type { CalEvent, EventType, Multipliers } from "../src/types";
export const FRI = "2026-12-11", SAT = "2026-12-12";
export function ev(id: string, date: string, s: number, e: number, type: EventType, fixed = false): CalEvent {
  return { id, title: id, date, start: Math.round(s * 60), end: Math.round(e * 60), type, isFixed: fixed, intensity: 1, skippability: 1 };
}
export const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) < tol;
export const mult: Multipliers = { helpingFriend: 1.4238 };
export const lunch: CalEvent = { ...ev("lunch", SAT, 12, 13.5, "familyMeal"), skippability: 0.1 };   // lunch w mum, never skippable
export const dinner: CalEvent = { ...ev("dinner", SAT, 18, 22.5, "bigSocial"), skippability: 0.7 };  // class gathering dinner
export const sat = [lunch, dinner];
