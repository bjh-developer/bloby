// test/learning.test.ts
import { test, expect } from "vitest";
import { ev, near, SAT } from "./helpers";
import { update } from "../src/engine/learning";
import { learnedMultipliers, historyDays, week } from "../src/engine/demoData";

test("drained more than predicted raises shares", () => { // e = 30
  const m = update({}, [ev("a", SAT, 14, 18, "helpingFriend"), ev("b", SAT, 19, 21, "hangout")], 70, 40);
  expect(near(m.helpingFriend!, 1.1174, 1e-4)).toBe(true); expect(near(m.hangout!, 1.0326, 1e-4)).toBe(true);
});
test("felt better lowers drain, raises recovery", () => { // e = -20
  const m = update({}, [ev("g", SAT, 9, 10, "exercise"), ev("p", SAT, 14, 16, "bigSocial")], 60, 80);
  expect(near(m.bigSocial!, 0.9, 1e-4)).toBe(true); expect(near(m.exercise!, 1.1, 1e-4)).toBe(true);
});
test("clamped", () => expect(update({ helpingFriend: 1.95 }, [ev("a", SAT, 14, 18, "helpingFriend")], 80, 40).helpingFriend).toBe(2));
test("no events no change", () => expect(update({ focus: 1.2 }, [], 80, 20)).toEqual({ focus: 1.2 }));
test("demo history learns filming is heavy", () => {
  const m = learnedMultipliers();
  expect(near(m.helpingFriend!, 1.4238, 1e-3)).toBe(true); expect(near(m.focus ?? 1, 1)).toBe(true);
});
test("Friday check-in after Thursday filming (face 1)", () => {
  const thursday = historyDays()[20];
  expect(thursday[0].type).toBe("helpingFriend");
  expect(near(update(learnedMultipliers(), thursday, 90, 40).helpingFriend!, 1.7798, 1e-3)).toBe(true);
});
test("demo Saturday is typed", () => {
  const w = week();
  expect(w[1].map(e => e.type)).toEqual(["familyMeal", "bigSocial"]); expect(w[1][0].skippability).toBeLessThan(0.3);
});
