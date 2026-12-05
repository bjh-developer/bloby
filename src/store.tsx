import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { CalEvent, Multipliers } from "./types";
import { historyDays, learnedMultipliers, week } from "./engine/demoData";
import { forecast, levelAt, startOfDay } from "./engine/energy";
import { update } from "./engine/learning";

export const DEMO_TODAY_DATE = "2026-12-11";
export const DEMO_NOW_MINUTES = 600; // Friday 10:00
export const DEMO_TODAY_START = 80;

export const WEEK_DATES = [
  "2026-12-11",
  "2026-12-12",
  "2026-12-13",
  "2026-12-14",
  "2026-12-15",
  "2026-12-16",
  "2026-12-17",
] as const;

export const WEEK_LABELS = ["fri", "sat", "sun", "mon", "tue", "wed", "thu"] as const;

interface StoreValue {
  multipliers: Multipliers;
  addedEvents: CalEvent[];
  checkIns: Record<string, number>;
  calendarWeek: CalEvent[][] | null;
  calendarName: string | null;
  blobyTalks: boolean;
  setBlobyTalks: (v: boolean) => void;
  setCalendar: (calWeek: CalEvent[][] | null, name: string | null) => void;
  addEvent: (ev: CalEvent) => void;
  currentWeek: () => CalEvent[][];
  resetDemo: () => void;
  dayStart: (date: string) => number;
  levelNow: () => number;
  weekForecast: () => number[];
  checkIn: (level: number) => { before: Multipliers; after: Multipliers };
}

const StoreContext = createContext<StoreValue | null>(null);

export function dayIndexForDate(date: string): number {
  const idx = WEEK_DATES.indexOf(date as (typeof WEEK_DATES)[number]);
  return idx >= 0 ? idx : 0;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [multipliers, setMultipliers] = useState<Multipliers>(() => learnedMultipliers());
  const [addedEvents, setAddedEvents] = useState<CalEvent[]>([]);
  const [checkIns, setCheckIns] = useState<Record<string, number>>({});
  const [calendarWeek, setCalendarWeek] = useState<CalEvent[][] | null>(null);
  const [calendarName, setCalendarName] = useState<string | null>(null);
  const [blobyTalks, setBlobyTalks] = useState<boolean>(true);

  const currentWeek = useCallback((): CalEvent[][] => {
    const base = calendarWeek ?? week();
    if (addedEvents.length === 0) return base;
    return base.map((day, idx) => {
      const date = WEEK_DATES[idx];
      const extras = addedEvents.filter((e) => e.date === date);
      return extras.length > 0 ? [...day, ...extras] : day;
    });
  }, [calendarWeek, addedEvents]);

  const setCalendar = useCallback((calWeek: CalEvent[][] | null, name: string | null) => {
    setCalendarWeek(calWeek);
    setCalendarName(name);
  }, []);

  const addEvent = useCallback((ev: CalEvent) => {
    setAddedEvents((prev) => [...prev, ev]);
  }, []);

  const resetDemo = useCallback(() => {
    setMultipliers(learnedMultipliers());
    setAddedEvents([]);
    setCheckIns({});
    setCalendarWeek(null);
    setCalendarName(null);
  }, []);

  const dayStart = useCallback(
    (date: string) => {
      const idx = dayIndexForDate(date);
      return startOfDay(idx, DEMO_TODAY_START, currentWeek(), multipliers);
    },
    [currentWeek, multipliers]
  );

  const levelNow = useCallback(() => {
    return levelAt(DEMO_TODAY_START, currentWeek()[0] ?? [], DEMO_NOW_MINUTES, multipliers);
  }, [currentWeek, multipliers]);

  const weekForecast = useCallback(() => {
    return forecast(DEMO_TODAY_START, currentWeek(), multipliers);
  }, [currentWeek, multipliers]);

  const checkIn = useCallback(
    (level: number) => {
      const before = multipliers;
      const thursday = historyDays()[20];
      const after = update(before, thursday, 90, level);
      setMultipliers(after);
      setCheckIns((prev) => ({ ...prev, [DEMO_TODAY_DATE]: level }));
      return { before, after };
    },
    [multipliers]
  );

  const value = useMemo<StoreValue>(
    () => ({
      multipliers,
      addedEvents,
      checkIns,
      calendarWeek,
      calendarName,
      blobyTalks,
      setBlobyTalks,
      setCalendar,
      addEvent,
      currentWeek,
      resetDemo,
      dayStart,
      levelNow,
      weekForecast,
      checkIn,
    }),
    [
      multipliers,
      addedEvents,
      checkIns,
      calendarWeek,
      calendarName,
      blobyTalks,
      setCalendar,
      addEvent,
      currentWeek,
      resetDemo,
      dayStart,
      levelNow,
      weekForecast,
      checkIn,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error("useStore must be used inside StoreProvider");
  }
  return ctx;
}
