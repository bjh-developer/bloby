import type { CalEvent, EnergyBand, Multipliers } from "../types";
import { WEIGHT_PER_HOUR, clamp, isRecovery, minutes } from "./eventTypes";

const DAY_START_MINUTE = 480; // 08:00

export function endOfDay(start: number, events: CalEvent[], m: Multipliers = {}): number {
  let B = start;
  let prevEnd = DAY_START_MINUTE;
  let first = true;

  const sorted = [...events].sort((a, b) => a.start - b.start);
  for (const e of sorted) {
    const gap = Math.max(0, e.start - prevEnd);
    B = Math.min(100, B + 0.1 * Math.min(gap, 30));

    let amount =
      WEIGHT_PER_HOUR[e.type] *
      (m[e.type] ?? 1) *
      clamp(e.intensity, 0.7, 1.5) *
      (minutes(e) / 60);

    if (isRecovery(e.type)) {
      B = Math.min(100, B + amount);
    } else {
      if (!first && gap < 10) {
        amount *= 1.25;
      }
      B = Math.max(0, B - amount);
    }

    prevEnd = Math.max(prevEnd, e.end);
    first = false;
  }

  return B;
}

export function levelAt(start: number, events: CalEvent[], at: number, m: Multipliers = {}): number {
  let B = start;
  let prevEnd = DAY_START_MINUTE;
  let first = true;

  const sorted = [...events].sort((a, b) => a.start - b.start);
  for (const e of sorted) {
    if (e.start >= at) break;

    const gap = Math.max(0, e.start - prevEnd);
    B = Math.min(100, B + 0.1 * Math.min(gap, 30));

    const effectiveEnd = Math.min(e.end, at);
    const dur = Math.max(0, effectiveEnd - e.start);

    let amount =
      WEIGHT_PER_HOUR[e.type] *
      (m[e.type] ?? 1) *
      clamp(e.intensity, 0.7, 1.5) *
      (dur / 60);

    if (isRecovery(e.type)) {
      B = Math.min(100, B + amount);
    } else {
      if (!first && gap < 10) {
        amount *= 1.25;
      }
      B = Math.max(0, B - amount);
    }

    prevEnd = Math.max(prevEnd, effectiveEnd);
    first = false;
  }

  return B;
}

export function nextDayStart(previousEnd: number): number {
  return clamp(previousEnd + 45, 30, 90);
}

export function band(level: number): EnergyBand {
  if (level >= 80) return "full";
  if (level >= 60) return "good";
  if (level >= 40) return "okay";
  if (level >= 20) return "low";
  return "empty";
}

export function forecast(todayStart: number, days: CalEvent[][], m: Multipliers = {}): number[] {
  const ends: number[] = [];
  let start = todayStart;
  for (const day of days) {
    const end = endOfDay(start, day, m);
    ends.push(end);
    start = nextDayStart(end);
  }
  return ends;
}

export function startOfDay(k: number, todayStart: number, days: CalEvent[][], m: Multipliers = {}): number {
  if (k <= 0) return todayStart;
  const paddedDays = days.length >= k ? days.slice(0, k) : [...days, ...Array.from({ length: k - days.length }, () => [] as CalEvent[])];
  const ends = forecast(todayStart, paddedDays, m);
  return nextDayStart(ends[k - 1]);
}
