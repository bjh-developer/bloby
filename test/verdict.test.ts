// test/verdict.test.ts
import { test, expect } from "vitest";
import { ev, near, mult, sat, lunch, SAT } from "./helpers";
import { decide } from "../src/engine/verdict";

test("Jun filming 2-5pm is Swap dropping dinner", () => {
  const v = decide(ev("jun", SAT, 14, 17, "helpingFriend"), 83.25, sat, mult);
  expect(v.kind).toBe("swap"); expect(v.drop?.id).toBe("dinner"); expect(near(v.projectedEnd, 44.81)).toBe(true);
  expect(near(v.fullEnd, 11.81)).toBe(true); expect(near(v.baseEnd, 47.25)).toBe(true); expect(v.alternative).toBe("counter");
  expect(v.counterEnd).toBe(15.5 * 60); expect(near(v.nextDayStart, 89.81)).toBe(true);
});
test("Jun stays Swap when Gemini rates it heavy", () => {
  const v = decide({ ...ev("jun", SAT, 14, 17, "helpingFriend"), intensity: 1.3 }, 83.25, sat, mult);
  expect(v.kind).toBe("swap"); expect(v.drop?.id).toBe("dinner");
  expect(near(v.projectedEnd, 33.27)).toBe(true); expect(near(v.fullEnd, 0.27)).toBe(true);
});
test("cousin kopi 3pm, 1 hour, is Accept", () => {
  const v = decide(ev("cousin", SAT, 15, 16, "hangout"), 83.25, sat, mult);
  expect(v.kind).toBe("accept"); expect(near(v.projectedEnd, 45.25)).toBe(true);
});
test("ten hour favour (boss 8am-6pm) declined", () => expect(decide(ev("x", SAT, 8, 18, "helpingFriend"), 83.25, sat, mult).kind).toBe("decline"));
test("clash with fixed event declines", () => {
  const v = decide(ev("jun", SAT, 14, 17, "helpingFriend"), 83.25, [...sat, ev("work", SAT, 14, 15, "oneOnOne", true)], mult);
  expect(v.kind).toBe("decline"); expect(v.clashes.map(c => c.id)).toEqual(["work"]);
});
test("never drops lunch with mum", () => {
  const v = decide(ev("a", SAT, 12, 14, "helpingFriend"), 83.25, sat, mult);
  expect(v.kind).toBe("decline"); expect(v.drop).toBeNull();
});
test("overlap with skippable drops it", () => {
  const v = decide(ev("a", SAT, 18, 20, "helpingFriend"), 83.25, sat, mult);
  expect(v.kind).toBe("swap"); expect(v.drop?.id).toBe("dinner"); expect(near(v.projectedEnd, 57.62)).toBe(true);
});
test("counter when nothing skippable", () => {
  const v = decide(ev("jun", SAT, 14, 18, "helpingFriend"), 83.25, [lunch], mult);
  expect(v.kind).toBe("counter"); expect(v.counterEnd).toBe(16 * 60); expect(near(v.projectedEnd, 57.62)).toBe(true); expect(v.alternative).toBeNull();
});
test("two clashes never swap", () => {
  const v = decide(ev("a", SAT, 14, 16, "helpingFriend"), 30, [ev("x", SAT, 14, 15, "hangout"), ev("y", SAT, 15, 16, "hangout")]);
  expect(v.kind).not.toBe("swap");
});
test("short ask has no counter", () => expect(decide(ev("s", SAT, 14, 14.75, "helpingFriend"), 30, [lunch], mult).counterEnd).toBeNull());
