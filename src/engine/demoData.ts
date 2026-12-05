import type { CalEvent, EventType, Multipliers } from "../types";
import { endOfDay, nextDayStart } from "./energy";
import { replay, update } from "./learning";

function makeEvent(
  id: string,
  title: string,
  date: string,
  startHour: number,
  endHour: number,
  type: EventType,
  opts: { isFixed?: boolean; intensity?: number; skippability?: number } = {}
): CalEvent {
  return {
    id,
    title,
    date,
    start: Math.round(startHour * 60),
    end: Math.round(endHour * 60),
    type,
    isFixed: opts.isFixed ?? false,
    intensity: opts.intensity ?? 1,
    skippability: opts.skippability ?? 1,
  };
}

export function week(): CalEvent[][] {
  const fri: CalEvent[] = [
    makeEvent("fri-1", "deep work", "2026-12-11", 9, 12, "focus"),
    makeEvent("fri-2", "standup + lunch", "2026-12-11", 12, 13, "teamMeeting"),
    makeEvent("fri-3", "client review", "2026-12-11", 14, 16, "bigMeeting"),
    makeEvent("fri-4", "kopi w/ ah seng", "2026-12-11", 19, 21, "hangout"),
  ];

  const sat: CalEvent[] = [
    makeEvent("sat-1", "lunch w mum", "2026-12-12", 12, 13.5, "familyMeal", { skippability: 0.1 }),
    makeEvent("sat-2", "class gathering dinner", "2026-12-12", 18, 22.5, "bigSocial", { skippability: 0.7 }),
  ];

  const sun: CalEvent[] = [
    makeEvent("sun-1", "run at east coast", "2026-12-13", 9, 10, "exercise"),
    makeEvent("sun-2", "board games", "2026-12-13", 15, 17, "hangout"),
  ];

  return [fri, sat, sun, [], [], [], []];
}

export function historyDays(): CalEvent[][] {
  const days: CalEvent[][] = [];
  for (let i = 0; i < 21; i++) {
    const date = `h${i}`;
    const dow = i % 7;
    if (dow <= 4) {
      days.push([
        makeEvent(`${date}-1`, "deep work", date, 9, 12, "focus"),
        makeEvent(`${date}-2`, "team sync", date, 14, 15, "teamMeeting"),
      ]);
    } else if (dow === 5) {
      days.push([
        makeEvent(`${date}-1`, "morning run", date, 9, 10, "exercise"),
        makeEvent(`${date}-2`, "hangout", date, 15, 17, "hangout"),
      ]);
    } else {
      days.push([
        makeEvent(`${date}-1`, "help friend shift house", date, 14, 18, "helpingFriend"),
      ]);
    }
  }
  return days;
}

export function historyActualStarts(): number[] {
  const days = historyDays();
  const actuals: number[] = [];
  let start = 80;
  let m: Multipliers = {};

  for (let i = 0; i < days.length; i++) {
    const predicted = nextDayStart(endOfDay(start, days[i], m));
    const actual = i % 7 === 6 ? Math.max(0, predicted - 25) : predicted;
    m = update(m, days[i], predicted, actual);
    actuals.push(actual);
    start = actual;
  }

  return actuals;
}

export function learnedMultipliers(): Multipliers {
  return replay(historyDays(), historyActualStarts(), 80);
}
