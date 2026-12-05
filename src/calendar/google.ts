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

interface CalendarListEntry {
  id: string;
  summary?: string;
  primary?: boolean;
}

export interface LoadedCalendar {
  week: CalEvent[][];
  name: string;
  startDateISO: string;
  isLive: boolean;
}

async function loadWeek(token: string): Promise<LoadedCalendar> {
  const headers = { Authorization: `Bearer ${token}` };

  const listRes = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList", {
    headers,
  });
  if (!listRes.ok) {
    throw new Error("calendarList failed");
  }
  const listData = (await listRes.json()) as { items?: CalendarListEntry[] };
  const calendars = listData.items ?? [];

  const demoCal = calendars.find(
    (c) => (c.summary ?? "").trim().toLowerCase() === "bloby demo"
  );
  const target = demoCal ?? calendars.find((c) => c.primary) ?? calendars[0];

  if (!target?.id) {
    throw new Error("no calendar found");
  }

  const isLive = !demoCal;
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

  const name = (target.summary ?? "primary").trim() || "primary";

  if (raw.length === 0) {
    if (!isLive) {
      throw new Error("empty demo calendar week");
    }
    return {
      week: [[], [], [], [], [], [], []],
      name,
      startDateISO,
      isLive: true,
    };
  }

  const ratings = await apiClassify(raw, { today: startDateISO, weekday });
  const classified = applyClassification(raw, ratings);
  const grouped = groupWeek(classified, startDateISO);

  return {
    week: grouped,
    name,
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

export function disconnectGoogleCalendar(): void {
  if (accessToken && typeof google !== "undefined" && google?.accounts?.oauth2?.revoke) {
    try {
      google.accounts.oauth2.revoke(accessToken, () => {});
    } catch {
      // ignore revoke errors
    }
  }
  accessToken = null;
}
