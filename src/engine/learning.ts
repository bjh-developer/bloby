import type { CalEvent, EventType, Multipliers } from "../types";
import { endOfDay, nextDayStart } from "./energy";
import { WEIGHT_PER_HOUR, clamp, isRecovery, minutes } from "./eventTypes";

export function update(
  m: Multipliers,
  yesterday: CalEvent[],
  predictedStart: number,
  actualStart: number
): Multipliers {
  const next: Multipliers = { ...m };
  if (yesterday.length === 0) return next;

  const e = predictedStart - actualStart;
  const drainByType: Partial<Record<EventType, number>> = {};
  const recByType: Partial<Record<EventType, number>> = {};
  let totalDrain = 0;
  let totalRec = 0;

  for (const ev of yesterday) {
    const amount =
      WEIGHT_PER_HOUR[ev.type] *
      (m[ev.type] ?? 1) *
      clamp(ev.intensity, 0.7, 1.5) *
      (minutes(ev) / 60);

    if (isRecovery(ev.type)) {
      recByType[ev.type] = (recByType[ev.type] ?? 0) + amount;
      totalRec += amount;
    } else {
      drainByType[ev.type] = (drainByType[ev.type] ?? 0) + amount;
      totalDrain += amount;
    }
  }

  if (totalDrain > 0) {
    for (const [type, amount] of Object.entries(drainByType) as [EventType, number][]) {
      const share = amount / totalDrain;
      next[type] = clamp((m[type] ?? 1) * (1 + 0.5 * (e / 100) * share), 0.5, 2.0);
    }
  }

  if (totalRec > 0) {
    for (const [type, amount] of Object.entries(recByType) as [EventType, number][]) {
      const share = amount / totalRec;
      next[type] = clamp((m[type] ?? 1) * (1 - 0.5 * (e / 100) * share), 0.5, 2.0);
    }
  }

  return next;
}

export function replay(days: CalEvent[][], actualStarts: number[], firstStart: number): Multipliers {
  let m: Multipliers = {};
  let start = firstStart;

  for (let i = 0; i < days.length; i++) {
    const predicted = nextDayStart(endOfDay(start, days[i], m));
    m = update(m, days[i], predicted, actualStarts[i]);
    start = actualStarts[i];
  }

  return m;
}
