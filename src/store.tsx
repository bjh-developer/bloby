import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { CalEvent, Multipliers } from "./types";
import { historyDays, learnedMultipliers, week } from "./engine/demoData";
import { forecast, levelAt, startOfDay } from "./engine/energy";
import { update } from "./engine/learning";
import { disconnectGoogleCalendar, type LoadedCalendar } from "./calendar/google";
import { getTodayInTimeZone, weekDatesFrom, type WeekDayInfo } from "./calendar/map";

export const DEMO_TODAY_DATE = "2026-12-11";
export const DEMO_NOW_MINUTES = 600; // Friday 10:00
export const DEMO_TODAY_START = 80;

interface StoreValue {
  multipliers: Multipliers;
  addedEvents: CalEvent[];
  checkIns: Record<string, number>;
  calendarWeek: CalEvent[][] | null;
  calendarName: string | null;
  calendarLoading: boolean;
  calendarError: string | null;
  isLiveCalendar: boolean;
  weekDays: WeekDayInfo[];
  blobyTalks: boolean;
  setBlobyTalks: (v: boolean) => void;
  setCalendarLoaded: (loaded: LoadedCalendar) => void;
  setCalendarLoading: (v: boolean) => void;
  setCalendarError: (msg: string | null) => void;
  useDemoWeek: () => void;
  addEvent: (ev: CalEvent) => void;
  currentWeek: () => CalEvent[][];
  resetDemo: () => void;
  dayIndexForDate: (date: string) => number;
  dayStart: (date: string) => number;
  levelNow: () => number;
  weekForecast: () => number[];
  checkIn: (level: number) => { before: Multipliers; after: Multipliers };
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [multipliers, setMultipliers] = useState<Multipliers>(() => learnedMultipliers());
  const [addedEvents, setAddedEvents] = useState<CalEvent[]>([]);
  const [checkIns, setCheckIns] = useState<Record<string, number>>({});
  const [calendarWeek, setCalendarWeek] = useState<CalEvent[][] | null>(null);
  const [calendarName, setCalendarName] = useState<string | null>(null);
  const [weekStartDate, setWeekStartDate] = useState<string>(DEMO_TODAY_DATE);
  const [isLiveCalendar, setIsLiveCalendar] = useState<boolean>(false);
  const [calendarLoading, setCalendarLoading] = useState<boolean>(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [blobyTalks, setBlobyTalks] = useState<boolean>(true);

  const weekDays = useMemo(() => weekDatesFrom(weekStartDate), [weekStartDate]);

  const dayIndexForDate = useCallback(
    (date: string) => {
      const idx = weekDays.findIndex((d) => d.iso === date);
      return idx >= 0 ? idx : 0;
    },
    [weekDays]
  );

  const currentWeek = useCallback((): CalEvent[][] => {
    const base = calendarWeek ?? week();
    if (addedEvents.length === 0) return base;
    return base.map((day, idx) => {
      const date = weekDays[idx]?.iso;
      const extras = addedEvents.filter((e) => e.date === date);
      return extras.length > 0 ? [...day, ...extras] : day;
    });
  }, [calendarWeek, addedEvents, weekDays]);

  const setCalendarLoaded = useCallback((loaded: LoadedCalendar) => {
    setCalendarWeek(loaded.week);
    setCalendarName(loaded.name);
    setWeekStartDate(loaded.startDateISO);
    setIsLiveCalendar(loaded.isLive);
    setCalendarError(null);
  }, []);

  const useDemoWeek = useCallback(() => {
    disconnectGoogleCalendar();
    setCalendarWeek(null);
    setCalendarName(null);
    setWeekStartDate(DEMO_TODAY_DATE);
    setIsLiveCalendar(false);
    setCalendarError(null);
  }, []);

  const addEvent = useCallback((ev: CalEvent) => {
    setAddedEvents((prev) => [...prev, ev]);
  }, []);

  const resetDemo = useCallback(() => {
    disconnectGoogleCalendar();
    setMultipliers(learnedMultipliers());
    setAddedEvents([]);
    setCheckIns({});
    setCalendarWeek(null);
    setCalendarName(null);
    setWeekStartDate(DEMO_TODAY_DATE);
    setIsLiveCalendar(false);
    setCalendarLoading(false);
    setCalendarError(null);
  }, []);

  const dayStart = useCallback(
    (date: string) => {
      const idx = dayIndexForDate(date);
      return startOfDay(idx, DEMO_TODAY_START, currentWeek(), multipliers);
    },
    [currentWeek, dayIndexForDate, multipliers]
  );

  const levelNow = useCallback(() => {
    const nowMinutes = isLiveCalendar
      ? getTodayInTimeZone("Asia/Singapore").minutes
      : DEMO_NOW_MINUTES;
    return levelAt(DEMO_TODAY_START, currentWeek()[0] ?? [], nowMinutes, multipliers);
  }, [currentWeek, isLiveCalendar, multipliers]);

  const weekForecast = useCallback(() => {
    return forecast(DEMO_TODAY_START, currentWeek(), multipliers);
  }, [currentWeek, multipliers]);

  const checkIn = useCallback(
    (level: number) => {
      const before = multipliers;
      const thursday = historyDays()[20];
      const after = update(before, thursday, 90, level);
      setMultipliers(after);
      setCheckIns((prev) => ({ ...prev, [weekStartDate]: level }));
      return { before, after };
    },
    [multipliers, weekStartDate]
  );

  const value = useMemo<StoreValue>(
    () => ({
      multipliers,
      addedEvents,
      checkIns,
      calendarWeek,
      calendarName,
      calendarLoading,
      calendarError,
      isLiveCalendar,
      weekDays,
      blobyTalks,
      setBlobyTalks,
      setCalendarLoaded,
      setCalendarLoading,
      setCalendarError,
      useDemoWeek,
      addEvent,
      currentWeek,
      resetDemo,
      dayIndexForDate,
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
      calendarLoading,
      calendarError,
      isLiveCalendar,
      weekDays,
      blobyTalks,
      setCalendarLoaded,
      useDemoWeek,
      addEvent,
      currentWeek,
      resetDemo,
      dayIndexForDate,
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
