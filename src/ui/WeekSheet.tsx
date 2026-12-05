import { useState } from "react";
import type { BlobFace, EventType } from "../types";
import { band } from "../engine/energy";
import { label } from "../engine/eventTypes";
import { MIN_SKIPPABILITY } from "../engine/verdict";
import { useStore } from "../store";
import Blob from "./Blob";

interface WeekSheetProps {
  onClose: () => void;
}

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

export default function WeekSheet({ onClose }: WeekSheetProps) {
  const {
    calendarName,
    currentWeek,
    weekDays,
    weekForecast,
    multipliers,
    checkIn,
    lastCheckInDelta,
  } = useStore();

  const [selectedIdx, setSelectedIdx] = useState(0);

  const ends = weekForecast();
  const weekEvents = currentWeek();
  const selectedDay = weekDays[selectedIdx] ?? weekDays[0];
  const dayEvents = weekEvents[selectedIdx] ?? [];

  // Find the most notable learned multiplier (furthest from 1.0)
  let notableType: EventType | null = null;
  let notableVal = 1;
  let bestDist = 0.05;
  for (const [k, v] of Object.entries(multipliers) as [EventType, number][]) {
    const dist = Math.abs(v - 1);
    if (dist > bestDist) {
      bestDist = dist;
      notableType = k;
      notableVal = v;
    }
  }

  const handleCheckIn = (level: number) => {
    checkIn(level);
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel week-sheet-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="this week"
      >
        <div className="sheet-header">
          <h2 className="sheet-title">this week</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="close this week">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        <div className="stack-16">
          <section className="section-card week-card" aria-label="morning check-in">
            <h3 className="section-label">how's your battery after yesterday?</h3>
            <div className="checkin-row">
              {CHECKIN_OPTIONS.map((opt) => {
                const selected = lastCheckInDelta?.level === opt.level;
                return (
                  <button
                    key={opt.level}
                    type="button"
                    className={`checkin-btn${selected ? " is-selected" : ""}`}
                    onClick={() => handleCheckIn(opt.level)}
                    aria-label={`feel ${opt.label}`}
                  >
                    <Blob energy={opt.level} face={opt.face} size={46} />
                    <span className="checkin-label">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="section-card week-card" aria-label="how each day ends">
            <h3 className="section-label">how each day ends</h3>
            <div className="week-chip-row">
              {weekDays.map((day, i) => {
                const endVal = ends[i] ?? 80;
                const endBand = band(endVal);
                const isSelected = i === selectedIdx;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    className={`week-chip-btn${isSelected ? " is-selected" : ""}`}
                    onClick={() => setSelectedIdx(i)}
                    aria-pressed={isSelected}
                    aria-label={`${day.weekday.toLowerCase()}, ends ${endBand}`}
                  >
                    <span className="day-label">{day.shortDay}</span>
                    <Blob energy={endVal} face={endBand} size={36} />
                  </button>
                );
              })}
            </div>
          </section>

          <section className="section-card week-card" aria-label="day schedule">
            <h3 className="section-label">
              {selectedDay?.weekday.toLowerCase() ?? "today"} schedule
            </h3>
            {dayEvents.length > 0 ? (
              <div className="event-list">
                {dayEvents.map((ev) => (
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
              <p className="subtitle">nothing scheduled</p>
            )}
          </section>

          {notableType && (
            <p className="learned-line" style={{ marginTop: 0 }}>
              bloby noticed: <strong>{label(notableType)}</strong> tires you out{" "}
              {notableVal > 1 ? "more" : "less"} than most things
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
