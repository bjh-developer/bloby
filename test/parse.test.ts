// test/parse.test.ts
import { test, expect } from "vitest";
import {
  applyClassification,
  defaultTone,
  eventTypeOf,
  parseRequest,
  toCalEvent,
} from "../src/engine/parse";
import { CLASSIFY, READ_REQUEST, REPLY } from "../server/prompts";

const junJson = {
  requester: "jun",
  relationship: "friend",
  summary: "film his event",
  dateISO: "2026-12-12",
  startTime: "14:00",
  endTime: "",
  durationMinutes: 180,
  type: "helpingFriend",
  intensity: 1.2,
  effortNote: "camera gear for 3 hours",
};

test("parses Jun sample into 14:00-17:00 helpingFriend CalEvent and singlish tone", () => {
  const req = parseRequest(junJson);
  const ev = toCalEvent(req);
  expect(ev).not.toBeNull();
  expect(ev!.date).toBe("2026-12-12");
  expect(ev!.start).toBe(840);
  expect(ev!.end).toBe(1020);
  expect(ev!.type).toBe("helpingFriend");
  expect(ev!.intensity).toBe(1.2);
  expect(ev!.isFixed).toBe(false);
  expect(ev!.skippability).toBe(1);
  expect(defaultTone(req.relationship)).toBe("singlish");
});

test("boss relationship defaults to polite tone", () => {
  expect(defaultTone("boss")).toBe("polite");
});

test("unknown event type maps to hangout", () => {
  expect(eventTypeOf("mystery")).toBe("hangout");
  expect(eventTypeOf("party")).toBe("hangout");
});

test("intensity above 1.5 clamps to 1.5", () => {
  const req = parseRequest({ ...junJson, intensity: 4.0 });
  expect(req.intensity).toBe(1.5);
  const ev = toCalEvent({ ...junJson, intensity: 4.0 });
  expect(ev!.intensity).toBe(1.5);
});

test("empty dateISO or startTime returns null", () => {
  expect(toCalEvent({ ...junJson, dateISO: "" })).toBeNull();
  expect(toCalEvent({ ...junJson, startTime: "" })).toBeNull();
});

test("malformed JSON throws", () => {
  expect(() => parseRequest("{not json")).toThrow();
  expect(() => parseRequest(null)).toThrow();
  expect(() => parseRequest({ requester: "jun" })).toThrow();
});

test("prompts are non-empty and REPLY contains {requester}", () => {
  expect(READ_REQUEST.length).toBeGreaterThan(0);
  expect(REPLY.length).toBeGreaterThan(0);
  expect(CLASSIFY.length).toBeGreaterThan(0);
  expect(REPLY).toContain("{requester}");
});

test("applyClassification clamps ratings and defaults missing or unknown types", () => {
  const raw = [
    { id: "d", title: "class gathering dinner", date: "2026-12-12", start: 1080, end: 1350 },
    { id: "m", title: "mystery event", date: "2026-12-12", start: 600, end: 660 },
    { id: "p", title: "friday party", date: "2026-12-11", start: 1140, end: 1260 },
  ];
  const ratings = [
    { id: "d", type: "bigSocial", intensity: 3, skippability: 0.7, isFixed: false },
    { id: "p", type: "party", intensity: 1, skippability: 0.9, isFixed: false },
  ];
  const out = applyClassification(raw, ratings);

  expect(out[0]).toMatchObject({
    id: "d",
    type: "bigSocial",
    intensity: 1.5,
    skippability: 0.7,
    isFixed: false,
  });
  expect(out[1]).toMatchObject({
    id: "m",
    type: "hangout",
    intensity: 1,
    skippability: 1,
    isFixed: false,
  });
  expect(out[2]).toMatchObject({
    id: "p",
    type: "hangout",
  });
});
