import type { CalEvent } from "../types";
import { apiClassify } from "../api";
import { applyClassification } from "../engine/parse";
import {
  addDaysISO,
  getTodayInTimeZone,
  groupWeek,
  mapGoogleEvents,
  type GoogleCalendarEventItem,
} from "./map";

declare const google: any;

export const GOOGLE_CLIENT_ID =
  "982698621823-48k9kjttdsgq0rh1pu8333p893ic8kll.apps.googleusercontent.com";

const SCOPES =
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events.readonly";

const DEMO_WEEK_START = "2026-12-11";

let accessToken: string | null = null;
let cachedCalendars: CalendarOption[] = [];

interface CalendarListEntry {
  id?: string;
  summary?: string;
  primary?: boolean;
  deleted?: boolean;
}

export interface CalendarOption {
  id: string;
  summary: string;
  primary?: boolean;
}

export interface LoadedCalendar {
  week: CalEvent[][];
  name: string;
  selectedId: string;
  calendars: CalendarOption[];
  startDateISO: string;
  isLive: boolean;
}

async function fetchCalendarList(token: string): Promise<CalendarOption[]> {
  const res = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error("calendarList failed");
  }
  const data = (await res.json()) as { items?: CalendarListEntry[] };
  const list: CalendarOption[] = (data.items ?? [])
    .filter((c): c is CalendarListEntry & { id: string } => Boolean(c.id && !c.deleted))
    .map((c) => ({
      id: c.id,
      summary: (c.summary ?? "calendar").trim() || "calendar",
      primary: Boolean(c.primary),
    }));
  cachedCalendars = list;
  return list;
}

async function loadWeek(token: string, preferredId?: string): Promise<LoadedCalendar> {
  const headers = { Authorization: `Bearer ${token}` };
  const calendars =
    preferredId && cachedCalendars.length > 0
      ? cachedCalendars
      : await fetchCalendarList(token);

  let target: CalendarOption | undefined;
  if (preferredId) {
    target = calendars.find((c) => c.id === preferredId);
  }
  if (!target) {
    target =
      calendars.find((c) => c.summary.toLowerCase() === "bloby demo") ??
      calendars.find((c) => c.primary) ??
      calendars[0];
  }

  if (!target) {
    throw new Error("no calendar found");
  }

  const isDemoCal = target.summary.toLowerCase() === "bloby demo";
  const isLive = !isDemoCal;
  const nowSg = getTodayInTimeZone("Asia/Singapore");
  const startDateISO = isLive ? nowSg.dateISO : DEMO_WEEK_START;
  const endDateISO = addDaysISO(startDateISO, 7);
  const weekday = isLive ? nowSg.weekday : "Friday";

  const eventsUrl =
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(target.id)}/events` +
    `?timeMin=${startDateISO}T00:00:00%2B08:00&timeMax=${endDateISO}T00:00:00%2B08:00` +
    "&singleEvents=true&orderBy=startTime&timeZone=Asia/Singapore&maxResults=250";

  const evRes = await fetch(eventsUrl, { headers });
  if (!evRes.ok) {
    throw new Error("events fetch failed");
  }
  const evData = (await evRes.json()) as { items?: GoogleCalendarEventItem[] };
  const raw = mapGoogleEvents(evData.items ?? [], "Asia/Singapore");

  if (raw.length === 0) {
    if (isDemoCal) {
      throw new Error("empty demo calendar week");
    }
    return {
      week: [[], [], [], [], [], [], []],
      name: target.summary,
      selectedId: target.id,
      calendars,
      startDateISO,
      isLive: true,
    };
  }

  const ratings = await apiClassify(raw, { today: startDateISO, weekday });
  const classified = applyClassification(raw, ratings);
  const grouped = groupWeek(classified, startDateISO);

  return {
    week: grouped,
    name: target.summary,
    selectedId: target.id,
    calendars,
    startDateISO,
    isLive,
  };
}

export interface ConnectCallbacks {
  onLoading: () => void;
  onSuccess: (loaded: LoadedCalendar) => void;
  onError: () => void;
}

export function connectGoogleCalendar(callbacks: ConnectCallbacks): void {
  if (typeof google === "undefined" || !google?.accounts?.oauth2?.initTokenClient) {
    callbacks.onError();
    return;
  }

  try {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: (resp: { access_token?: string; error?: string }) => {
        if (!resp || resp.error || !resp.access_token) {
          callbacks.onError();
          return;
        }
        accessToken = resp.access_token;
        callbacks.onLoading();
        loadWeek(accessToken)
          .then((loaded) => callbacks.onSuccess(loaded))
          .catch(() => callbacks.onError());
      },
      error_callback: () => {
        callbacks.onError();
      },
    });
    client.requestAccessToken();
  } catch {
    callbacks.onError();
  }
}

export async function switchGoogleCalendar(calendarId: string): Promise<LoadedCalendar> {
  if (!accessToken) {
    throw new Error("not connected");
  }
  return loadWeek(accessToken, calendarId);
}

export function disconnectGoogleCalendar(): void {
  if (accessToken && typeof google !== "undefined" && google?.accounts?.oauth2?.revoke) {
    try {
      google.accounts.oauth2.revoke(accessToken, () => {});
    } catch {
      // ignore revoke errors
    }
  }
  accessToken = null;
  cachedCalendars = [];
}
