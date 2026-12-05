import type { CalEvent, Multipliers, Verdict } from "../types";
import { endOfDay, nextDayStart } from "./energy";
import { clamp, isRecovery, minutes } from "./eventTypes";

export const FLOOR_LEVEL = 25;
export const COMFORTABLE = 40;
export const MIN_SKIPPABILITY = 0.3;

function overlaps(a: CalEvent, b: CalEvent): boolean {
  return a.date === b.date && a.start < b.end && b.start < a.end;
}

export function decide(
  ask: CalEvent,
  dayStart: number,
  dayEvents: CalEvent[],
  m: Multipliers = {}
): Verdict {
  const clashes = dayEvents.filter((e) => overlaps(e, ask));
  const baseEnd = endOfDay(dayStart, dayEvents, m);
  const fullEnd = endOfDay(dayStart, [...dayEvents, ask], m);

  if (clashes.some((c) => c.isFixed)) {
    return {
      kind: "decline",
      baseEnd,
      fullEnd,
      projectedEnd: fullEnd,
      nextDayStart: nextDayStart(baseEnd),
      drop: null,
      counterEnd: null,
      alternative: null,
      clashes,
    };
  }

  if (clashes.length === 0 && fullEnd >= COMFORTABLE) {
    return {
      kind: "accept",
      baseEnd,
      fullEnd,
      projectedEnd: fullEnd,
      nextDayStart: nextDayStart(fullEnd),
      drop: null,
      counterEnd: null,
      alternative: null,
      clashes: [],
    };
  }

  // Counter candidate
  let counterValid: { endMin: number; projected: number } | null = null;
  const askMins = minutes(ask);
  if (askMins >= 60) {
    const counterDur = Math.max(30, Math.floor(askMins / 2 / 30) * 30);
    const counterEndMin = ask.start + counterDur;
    const counterAsk: CalEvent = { ...ask, end: counterEndMin };
    const counterClashes = dayEvents.some((e) => overlaps(e, counterAsk));
    if (!counterClashes) {
      const projected = endOfDay(dayStart, [...dayEvents, counterAsk], m);
      if (projected >= FLOOR_LEVEL) {
        counterValid = { endMin: counterEndMin, projected };
      }
    }
  }

  // Swap candidate
  let swapPool: CalEvent[] = [];
  if (clashes.length === 0) {
    swapPool = dayEvents.filter((e) => !e.isFixed && !isRecovery(e.type));
  } else if (clashes.length === 1) {
    swapPool = [clashes[0]];
  } else {
    swapPool = [];
  }

  swapPool = swapPool.filter((e) => clamp(e.skippability, 0, 1) >= MIN_SKIPPABILITY);

  let swapValid: { drop: CalEvent; projected: number } | null = null;
  for (const cand of swapPool) {
    const remaining = dayEvents.filter((e) => e.id !== cand.id);
    const projected = endOfDay(dayStart, [...remaining, ask], m);
    if (projected >= FLOOR_LEVEL && (!swapValid || projected > swapValid.projected)) {
      swapValid = { drop: cand, projected };
    }
  }

  if (swapValid && counterValid) {
    if (swapValid.projected > counterValid.projected) {
      return {
        kind: "swap",
        baseEnd,
        fullEnd,
        projectedEnd: swapValid.projected,
        nextDayStart: nextDayStart(swapValid.projected),
        drop: swapValid.drop,
        counterEnd: counterValid.endMin,
        alternative: "counter",
        clashes,
      };
    }
    return {
      kind: "counter",
      baseEnd,
      fullEnd,
      projectedEnd: counterValid.projected,
      nextDayStart: nextDayStart(counterValid.projected),
      drop: swapValid.drop,
      counterEnd: counterValid.endMin,
      alternative: "swap",
      clashes,
    };
  }

  if (swapValid) {
    return {
      kind: "swap",
      baseEnd,
      fullEnd,
      projectedEnd: swapValid.projected,
      nextDayStart: nextDayStart(swapValid.projected),
      drop: swapValid.drop,
      counterEnd: null,
      alternative: null,
      clashes,
    };
  }

  if (counterValid) {
    return {
      kind: "counter",
      baseEnd,
      fullEnd,
      projectedEnd: counterValid.projected,
      nextDayStart: nextDayStart(counterValid.projected),
      drop: null,
      counterEnd: counterValid.endMin,
      alternative: null,
      clashes,
    };
  }

  return {
    kind: "decline",
    baseEnd,
    fullEnd,
    projectedEnd: fullEnd,
    nextDayStart: nextDayStart(baseEnd),
    drop: null,
    counterEnd: null,
    alternative: null,
    clashes,
  };
}
