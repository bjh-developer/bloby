import { useEffect, useRef, useState } from "react";
import type { BlobFace, EnergyBand, EventType } from "../types";
import { installAudioUnlock, primeAudioForAsyncPlay, speakAuto } from "../audio";
import { band } from "../engine/energy";
import { label } from "../engine/eventTypes";
import { MIN_SKIPPABILITY } from "../engine/verdict";
import { useStore } from "../store";
import Blob from "./Blob";

interface HomeProps {
  onOpenSettings: () => void;
  onOpenAsk: () => void;
}

const BAND_COLOR: Record<EnergyBand, string> = {
  full: "var(--energy-full)",
  good: "var(--energy-good)",
  okay: "var(--energy-okay)",
  low: "var(--energy-low)",
  empty: "var(--energy-empty)",
};

const BAND_SEGMENTS: Record<EnergyBand, number> = {
  full: 5,
  good: 4,
  okay: 3,
  low: 2,
  empty: 1,
};

const CHECKIN_OPTIONS: Array<{ level: number; face: BlobFace; label: string }> = [
  { level: 20, face: "empty", label: "empty" },
  { level: 40, face: "low", label: "low" },
  { level: 60, face: "okay", label: "okay" },
  { level: 80, face: "good", label: "good" },
  { level: 100, face: "full", label: "full" },
];

function formatTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const POKE_REACTIONS: Array<{ face: BlobFace; line: (energy: number) => string }> = [
  {
    face: "accept",
    line: () => "hehe! eh ticklish lah!",
  },
  {
    face: "counter",
    line: () => "yo, poke me for what? got someone asking for a favour ah?",
  },
  {
    face: "swap",
    line: () => "oi, gentle lah, i'm a soft blob!",
  },
  {
    face: "full",
    line: (energy) =>
      energy >= 60
        ? "your battery is still good, don't waste it poking me!"
        : "eh battery getting low already, let me rest lah!",
  },
  {
    face: "decline",
    line: () => "okay okay, too many pokes, sunglasses on.",
  },
];

let greetedThisLoad = false;

export default function Home({ onOpenSettings, onOpenAsk }: HomeProps) {
  const {
    blobyTalks,
    calendarName,
    calendarLoading,
    calendarError,
    setCalendarError,
    currentWeek,
    weekDays,
    levelNow,
    multipliers,
    weekForecast,
    checkIn,
    lastCheckInDelta,
  } = useStore();

  const [blobSpeaking, setBlobSpeaking] = useState(false);
  const [pokeCount, setPokeCount] = useState(0);
  const [pokeId, setPokeId] = useState(0);
  const [pokeFace, setPokeFace] = useState<BlobFace | undefined>(undefined);
  const [speechBubble, setSpeechBubble] = useState<string | null>(null);
  const cleanupSpeechRef = useRef<(() => void) | null>(null);
  const faceTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  const nowLevel = levelNow();
  const roundedNow = Math.round(nowLevel);
  const nowBand = band(nowLevel);

  useEffect(() => {
    installAudioUnlock();
    if (greetedThisLoad || !blobyTalks) return;
    greetedThisLoad = true;

    const greeting =
      roundedNow >= 60
        ? `eh hello! bloby here. your battery is at ${roundedNow} percent today, looking pretty good lah. tell me if anyone asks for your time!`
        : `hello! bloby here. your battery is at ${roundedNow} percent right now, take it easy today ah.`;

    cleanupSpeechRef.current = speakAuto(greeting, {
      onSpeakingChange: setBlobSpeaking,
      queueOnGestureIfBlocked: true,
    });

    return () => {
      cleanupSpeechRef.current?.();
      cleanupSpeechRef.current = null;
      if (faceTimerRef.current) window.clearTimeout(faceTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, [blobyTalks, roundedNow]);

  const handlePoke = () => {
    primeAudioForAsyncPlay();
    const idx = pokeCount % POKE_REACTIONS.length;
    const reaction = POKE_REACTIONS[idx];
    const line = reaction.line(roundedNow);

    setPokeCount((c) => c + 1);
    setPokeId((id) => id + 1);
    setPokeFace(reaction.face);
    setSpeechBubble(line);

    if (faceTimerRef.current) window.clearTimeout(faceTimerRef.current);
    faceTimerRef.current = window.setTimeout(() => setPokeFace(undefined), 1800);

    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setSpeechBubble(null), 4000);

    if (blobyTalks) {
      cleanupSpeechRef.current?.();
      cleanupSpeechRef.current = speakAuto(line, {
        onSpeakingChange: setBlobSpeaking,
        queueOnGestureIfBlocked: false,
      });
    }
  };
  const segCount = BAND_SEGMENTS[nowBand];
  const ends = weekForecast();
  const todayEvents = currentWeek()[0] ?? [];

  let topType: EventType = "helpingFriend";
  let topVal = multipliers.helpingFriend ?? 1;
  for (const [k, v] of Object.entries(multipliers) as [EventType, number][]) {
    if (v > topVal) {
      topType = k;
      topVal = v;
    }
  }

  return (
    <main className="app-shell">
      <header className="top-bar">
        <div>
          <h1 className="page-title">today</h1>
          <p className="subtitle">
            {calendarName ? `google calendar: ${calendarName}` : "demo week"}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenSettings}
          aria-label="open settings"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </header>

      {calendarError && (
        <div className="toast-line" role="status">
          <span>{calendarError}</span>
          <button
            type="button"
            className="toast-dismiss"
            onClick={() => setCalendarError(null)}
            aria-label="dismiss notice"
          >
            ok
          </button>
        </div>
      )}

      <section className="hero-card" aria-label={`Energy ${roundedNow}, ${nowBand}`}>
        {calendarLoading ? (
          <div className="state-box">
            <Blob energy={nowLevel} face="thinking" size={200} />
            <p className="state-text">reading your calendar…</p>
          </div>
        ) : (
          <>
            {speechBubble && (
              <p className="blob-bubble" role="status">
                {speechBubble}
              </p>
            )}

            <Blob
              energy={nowLevel}
              face={pokeFace}
              talking={blobSpeaking}
              pokeId={pokeId}
              onPoke={handlePoke}
              size={220}
            />

            {pokeCount === 0 && <p className="poke-hint">tap bloby to poke</p>}

            <div className="energy-readout">
              <span className="energy-number">{roundedNow}</span>
              <span className="energy-band-pill">
                <span className="energy-segments" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span
                      key={idx}
                      className="energy-seg"
                      style={idx < segCount ? { background: BAND_COLOR[nowBand] } : undefined}
                    />
                  ))}
                </span>
                <span>{nowBand}</span>
              </span>
            </div>
          </>
        )}
      </section>

      <section className="section-card" aria-label="7-day forecast">
        <h2 className="section-label">this week (end of day)</h2>
        <div className="week-strip">
          {weekDays.map((day, i) => {
            const val = Math.round(ends[i] ?? 80);
            const b = band(ends[i] ?? 80);
            return (
              <div
                key={day.iso}
                className={`day-capsule${i === 0 ? " is-today" : ""}`}
                aria-label={`${day.shortDay} ${val} percent, ${b}`}
              >
                <span className="day-label">{day.shortDay}</span>
                <span className="day-bar" style={{ background: BAND_COLOR[b] }} />
                <span className="day-val">{val}</span>
              </div>
            );
          })}
        </div>
      </section>

      <p className="learned-line">
        learned: <strong>{label(topType)}</strong> drains you <strong>{topVal.toFixed(1)}x</strong>
      </p>

      <section className="section-card" aria-label="morning check-in">
        <h2 className="section-label">how's your battery after yesterday?</h2>
        <div className="checkin-row">
          {CHECKIN_OPTIONS.map((opt) => {
            const selected = lastCheckInDelta?.level === opt.level;
            return (
              <button
                key={opt.level}
                type="button"
                className={`checkin-btn${selected ? " is-selected" : ""}`}
                onClick={() => checkIn(opt.level)}
                aria-label={`feel ${opt.label}, ${opt.level} percent`}
              >
                <Blob energy={opt.level} face={opt.face} size={46} />
                <span className="checkin-label">{opt.label}</span>
              </button>
            );
          })}
        </div>
        {lastCheckInDelta && (
          <p className="checkin-delta">
            learned update: <strong>{label(lastCheckInDelta.type)}</strong>{" "}
            {lastCheckInDelta.before.toFixed(2)}x -&gt;{" "}
            <strong>{lastCheckInDelta.after.toFixed(2)}x</strong>
          </p>
        )}
      </section>

      <section className="section-card" aria-label="today schedule">
        <h2 className="section-label">
          {weekDays[0]?.weekday.toLowerCase() ?? "today"} schedule
        </h2>
        {todayEvents.length > 0 ? (
          <div className="event-list">
            {todayEvents.map((ev) => (
              <div key={ev.id} className="event-row">
                <div>
                  <div className="event-title">{ev.title}</div>
                  <div className="event-meta">
                    {calendarName
                      ? `gemini: ${label(ev.type)}, ${
                          ev.isFixed
                            ? "fixed"
                            : ev.skippability >= MIN_SKIPPABILITY
                            ? "skippable"
                            : "not skippable"
                        }`
                      : label(ev.type)}
                  </div>
                </div>
                <span className="event-time">
                  {formatTime(ev.start)}-{formatTime(ev.end)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="subtitle">no events today</p>
        )}
      </section>

      <button type="button" className="fab-ask" onClick={onOpenAsk}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        ask
      </button>
    </main>
  );
}
