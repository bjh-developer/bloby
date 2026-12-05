import type { RawCalEvent } from "../engine/parse";

export interface GoogleCalendarEventItem {
  id?: string;
  summary?: string;
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{ self?: boolean; responseStatus?: string }>;
}

function getLocalParts(iso: string, timeZone: string): { date: string; minutes: number } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;

  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = fmt.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = Number(get("hour"));
  const minute = Number(get("minute"));

  if (!year || !month || !day || !Number.isFinite(hour) || !Number.isFinite(minute)) {
    return null;
  }

  return {
    date: `${year}-${month}-${day}`,
    minutes: hour * 60 + minute,
  };
}

export function mapGoogleEvents(
  items: GoogleCalendarEventItem[],
  timeZone = "Asia/Singapore"
): RawCalEvent[] {
  const out: RawCalEvent[] = [];

  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id) continue;
    if (item.status === "cancelled") continue;
    if (item.transparency === "transparent") continue;
    if (!item.start?.dateTime || !item.end?.dateTime) continue;

    if (
      Array.isArray(item.attendees) &&
      item.attendees.some((a) => a?.self === true && a?.responseStatus === "declined")
    ) {
      continue;
    }

    const startMs = Date.parse(item.start.dateTime);
    const endMs = Date.parse(item.end.dateTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      continue;
    }

    const startParts = getLocalParts(item.start.dateTime, timeZone);
    const endParts = getLocalParts(item.end.dateTime, timeZone);
    if (!startParts || !endParts) continue;

    const endMinutes = endParts.date !== startParts.date ? 1440 : endParts.minutes;
    if (endMinutes <= startParts.minutes) continue;

    const cleanTitle = (item.summary ?? "").trim().slice(0, 80) || "busy";

    out.push({
      id: item.id,
      title: cleanTitle,
      date: startParts.date,
      start: startParts.minutes,
      end: endMinutes,
    });
  }

  return out;
}

export function groupWeek<T extends { date: string }>(
  events: T[],
  startDateISO: string
): T[][] {
  const [y, m, d] = startDateISO.split("-").map(Number);
  const dates: string[] = [];

  for (let i = 0; i < 7; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
      dt.getUTCDate()
    ).padStart(2, "0")}`;
    dates.push(iso);
  }

  return dates.map((date) => events.filter((ev) => ev.date === date));
}

const SHORT_DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const FULL_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export interface WeekDayInfo {
  iso: string;
  shortDay: string;
  weekday: string;
}

export function getTodayInTimeZone(
  timeZone = "Asia/Singapore",
  now = new Date()
): { dateISO: string; weekday: string; minutes: number } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const y = Number(get("year"));
  const m = Number(get("month"));
  const d = Number(get("day"));
  const hour = Number(get("hour"));
  const minute = Number(get("minute"));
  const dateISO = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return {
    dateISO,
    weekday: FULL_DAYS[dow],
    minutes: hour * 60 + minute,
  };
}

export function addDaysISO(startDateISO: string, days: number): string {
  const [y, m, d] = startDateISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate()
  ).padStart(2, "0")}`;
}

export function weekDatesFrom(startDateISO: string): WeekDayInfo[] {
  const [y, m, d] = startDateISO.split("-").map(Number);
  const out: WeekDayInfo[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
      dt.getUTCDate()
    ).padStart(2, "0")}`;
    const dow = dt.getUTCDay();
    out.push({
      iso,
      shortDay: SHORT_DAYS[dow],
      weekday: FULL_DAYS[dow],
    });
  }
  return out;
}
