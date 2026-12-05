// test/calendar.test.ts
import { test, expect } from "vitest";
import { groupWeek, mapGoogleEvents } from "../src/calendar/map";

test("maps standard Asia/Singapore timed event to minutes from midnight", () => {
  const out = mapGoogleEvents(
    [
      {
        id: "a",
        summary: "deep work",
        start: { dateTime: "2026-12-11T09:00:00+08:00" },
        end: { dateTime: "2026-12-11T12:00:00+08:00" },
      },
    ],
    "Asia/Singapore"
  );
  expect(out).toEqual([
    { id: "a", title: "deep work", date: "2026-12-11", start: 540, end: 720 },
  ]);
});

test("converts UTC timestamps to Asia/Singapore local date and minutes", () => {
  const out = mapGoogleEvents(
    [
      {
        id: "u",
        summary: "lunch w mum",
        start: { dateTime: "2026-12-12T04:00:00Z" },
        end: { dateTime: "2026-12-12T05:30:00Z" },
      },
    ],
    "Asia/Singapore"
  );
  expect(out).toEqual([
    { id: "u", title: "lunch w mum", date: "2026-12-12", start: 720, end: 810 },
  ]);
});

test("skips all-day, cancelled, transparent, and declined events", () => {
  const out = mapGoogleEvents(
    [
      { id: "allday", summary: "holiday", start: { date: "2026-12-11" }, end: { date: "2026-12-12" } },
      {
        id: "canc",
        summary: "cancelled sync",
        status: "cancelled",
        start: { dateTime: "2026-12-11T10:00:00+08:00" },
        end: { dateTime: "2026-12-11T11:00:00+08:00" },
      },
      {
        id: "free",
        summary: "free block",
        transparency: "transparent",
        start: { dateTime: "2026-12-11T10:00:00+08:00" },
        end: { dateTime: "2026-12-11T11:00:00+08:00" },
      },
      {
        id: "decl",
        summary: "skipped meeting",
        start: { dateTime: "2026-12-11T10:00:00+08:00" },
        end: { dateTime: "2026-12-11T11:00:00+08:00" },
        attendees: [{ self: true, responseStatus: "declined" }],
      },
    ],
    "Asia/Singapore"
  );
  expect(out).toEqual([]);
});

test("clips event crossing midnight to 24:00 (1440)", () => {
  const out = mapGoogleEvents(
    [
      {
        id: "late",
        summary: "supper",
        start: { dateTime: "2026-12-11T22:00:00+08:00" },
        end: { dateTime: "2026-12-12T01:00:00+08:00" },
      },
    ],
    "Asia/Singapore"
  );
  expect(out).toEqual([
    { id: "late", title: "supper", date: "2026-12-11", start: 1320, end: 1440 },
  ]);
});

test("groupWeek returns 7 day arrays starting Friday 2026-12-11", () => {
  const grouped = groupWeek(
    [
      { id: "1", date: "2026-12-11" },
      { id: "2", date: "2026-12-12" },
      { id: "3", date: "2026-12-13" },
    ],
    "2026-12-11"
  );
  expect(grouped).toHaveLength(7);
  expect(grouped[0].map((e) => e.id)).toEqual(["1"]);
  expect(grouped[1].map((e) => e.id)).toEqual(["2"]);
  expect(grouped[2].map((e) => e.id)).toEqual(["3"]);
  expect(grouped[3]).toEqual([]);
  expect(grouped[6]).toEqual([]);
});

import { weekDatesFrom } from "../src/calendar/map";

test("weekDatesFrom builds 7 consecutive days starting from any live date", () => {
  const days = weekDatesFrom("2026-12-05");
  expect(days).toHaveLength(7);
  expect(days[0]).toEqual({ iso: "2026-12-05", shortDay: "sat", weekday: "Saturday" });
  expect(days[1]).toEqual({ iso: "2026-12-06", shortDay: "sun", weekday: "Sunday" });
  expect(days[6]).toEqual({ iso: "2026-12-11", shortDay: "fri", weekday: "Friday" });
});
