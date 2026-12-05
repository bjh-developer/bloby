import { useState } from "react";
import type { BlobFace, EnergyBand, EventType } from "../types";
import { band } from "../engine/energy";
import { label } from "../engine/eventTypes";
import { MIN_SKIPPABILITY } from "../engine/verdict";
import { useStore } from "../store";
import Blob from "./Blob";

interface WeekSheetProps {
  onClose: () => void;
}

const CHECKIN_OPTIONS: Array<{ level: number; face: BlobFace; label: string }> = [
  { level: 20, face: "empty", label: "Empty" },
  { level: 40, face: "low", label: "Low" },
  { level: 60, face: "okay", label: "Okay" },
  { level: 80, face: "good", label: "Good" },
  { level: 100, face: "full", label: "Full" },
];

function formatTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function barColorForBand(b: EnergyBand): string {
  if (b === "full" || b === "good") return "var(--energy-good)";
  if (b === "okay") return "var(--energy-okay)";
  return "var(--energy-low)";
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
        aria-label="This week"
      >
        <div className="sheet-header">
          <h2 className="sheet-title">This week</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close this week">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        <div className="stack-16">
          <section className="section-card week-card" aria-label="Morning check-in">
            <div className="week-section-head">
              <h3 className="section-label" style={{ marginBottom: 0 }}>
                How's your battery after yesterday?
              </h3>
              <span className="tap-cue">Tap one</span>
            </div>
            <div className="checkin-row">
              {CHECKIN_OPTIONS.map((opt) => {
                const selected = lastCheckInDelta?.level === opt.level;
                return (
                  <button
                    key={opt.level}
                    type="button"
                    className={`checkin-btn${selected ? " is-selected" : ""}`}
                    onClick={() => handleCheckIn(opt.level)}
                    aria-label={`Feel ${opt.label}`}
                  >
                    <Blob energy={opt.level} face={opt.face} size={46} />
                    <span className="checkin-label">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="section-card week-card" aria-label="How each day ends">
            <div className="week-section-head">
              <h3 className="section-label" style={{ marginBottom: 0 }}>
                How each day ends
              </h3>
              <span className="tap-cue">Tap a day</span>
            </div>
            <div className="week-chip-row">
              {weekDays.map((day, i) => {
                const endVal = Math.max(0, Math.min(100, ends[i] ?? 80));
                const endBand = band(endVal);
                const isSelected = i === selectedIdx;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    className={`week-chip-btn${isSelected ? " is-selected" : ""}`}
                    onClick={() => setSelectedIdx(i)}
                    aria-pressed={isSelected}
                    aria-label={`${day.weekday}, ends ${endBand}`}
                  >
                    <span className="day-label">{cap(day.shortDay)}</span>
                    <span className="mini-batt" aria-hidden="true">
                      <span className="mini-batt-cap" />
                      <span className="mini-batt-track">
                        <span
                          className="mini-batt-fill"
                          style={{ height: `${endVal}%`, background: barColorForBand(endBand) }}
                        />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="section-card week-card" aria-label="Day schedule">
            <h3 className="section-label">
              {selectedDay?.weekday ?? "Today"} schedule
            </h3>
            {dayEvents.length > 0 ? (
              <div className="event-list">
                {dayEvents.map((ev) => (
                  <div key={ev.id} className="event-row">
                    <div>
                      <div className="event-title">{cap(ev.title)}</div>
                      <div className="event-meta">
                        {calendarName
                          ? `Gemini: ${cap(label(ev.type))}, ${
                              ev.isFixed
                                ? "fixed"
                                : ev.skippability >= MIN_SKIPPABILITY
                                ? "skippable"
                                : "not skippable"
                            }`
                          : cap(label(ev.type))}
                      </div>
                    </div>
                    <span className="event-time">
                      {formatTime(ev.start)}-{formatTime(ev.end)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="subtitle">Nothing scheduled</p>
            )}
          </section>

          {notableType && (
            <p className="learned-line" style={{ marginTop: 0 }}>
              Bloby noticed: <strong>{label(notableType)}</strong> tires you out{" "}
              {notableVal > 1 ? "more" : "less"} than most things
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
