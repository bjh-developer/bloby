// test/energy.test.ts
import { test, expect } from "vitest";
import { ev, near, mult, FRI, SAT } from "./helpers";
import { endOfDay, levelAt, nextDayStart, band, startOfDay } from "../src/engine/energy";

test("empty day keeps start", () => expect(endOfDay(80, [])).toBe(80));
test("single focus hour", () => expect(near(endOfDay(80, [ev("a", SAT, 9, 10, "focus")]), 79)).toBe(true)); // gap 08:00-09:00 capped at 30 min (+3), drain 4
test("back to back penalty", () => expect(near(endOfDay(80, [ev("a", SAT, 9, 10, "teamMeeting"), ev("b", SAT, 10, 11, "teamMeeting")]), 67.25)).toBe(true));
test("exercise recovers", () => expect(near(endOfDay(50, [ev("g", SAT, 8, 9, "exercise")]), 56)).toBe(true));
test("never below 0 or above 100", () => {
  expect(endOfDay(10, [ev("x", SAT, 8, 18, "helpingFriend")])).toBe(0);
  expect(endOfDay(99, [ev("g", SAT, 8, 12, "exercise")])).toBe(100);
});
test("carry over", () => { expect(nextDayStart(0)).toBe(45); expect(nextDayStart(60)).toBe(90); expect(nextDayStart(-20)).toBe(30); });
test("bands", () => {
  expect(band(80)).toBe("full"); expect(band(79.9)).toBe("good"); expect(band(40)).toBe("okay");
  expect(band(39.9)).toBe("low"); expect(band(19.9)).toBe("empty");
});
test("level mid event", () => expect(near(levelAt(80, [ev("a", SAT, 9, 10, "focus")], 9.5 * 60), 81)).toBe(true)); // +3 gap, half of 4 drained
test("intensity scales drain", () => expect(near(endOfDay(80, [{ ...ev("a", SAT, 9, 10, "focus"), intensity: 1.5 }]), 77)).toBe(true));
test("intensity is clamped by engine", () => expect(near(endOfDay(80, [{ ...ev("a", SAT, 9, 10, "focus"), intensity: 9 }]), 77)).toBe(true));
test("demo Friday with learned friend weight", () => {
  const fri = [ev("f1", FRI, 9, 12, "focus"), ev("f2", FRI, 12, 13, "teamMeeting"), ev("f3", FRI, 14, 16, "bigMeeting"), ev("f4", FRI, 19, 21, "hangout")];
  expect(near(endOfDay(80, fri, mult), 38.25)).toBe(true);
  expect(near(startOfDay(1, 80, [fri], mult), 83.25)).toBe(true);
  expect(near(levelAt(80, fri, 10 * 60, mult), 79)).toBe(true);   // Home at demo Friday 10:00
});
