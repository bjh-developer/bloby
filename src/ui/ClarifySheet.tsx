import { useState } from "react";
import type { CalEvent, ParsedRequest } from "../types";
import { reprimeAudioForLoudspeaker } from "../audio";
import { toCalEvent } from "../engine/parse";
import { useStore } from "../store";

interface ClarifySheetProps {
  parsed: ParsedRequest;
  onClose: () => void;
  onConfirm: (updated: ParsedRequest, askEvent: CalEvent) => void;
}

export default function ClarifySheet({ parsed, onClose, onConfirm }: ClarifySheetProps) {
  const { weekDays } = useStore();

  const initialDate =
    parsed.dateISO && weekDays.some((d) => d.iso === parsed.dateISO)
      ? parsed.dateISO
      : weekDays[1]?.iso ?? weekDays[0]?.iso ?? "2026-12-12";

  const initialTime =
    parsed.startTime && /^\d{2}:\d{2}$/.test(parsed.startTime) ? parsed.startTime : "12:00";

  const [pickedDate, setPickedDate] = useState(initialDate);
  const [pickedTime, setPickedTime] = useState(initialTime);

  const handleConfirm = () => {
    if (!pickedDate || !pickedTime) return;
    reprimeAudioForLoudspeaker();
    const updated: ParsedRequest = {
      ...parsed,
      dateISO: pickedDate,
      startTime: pickedTime,
      endTime: "",
    };
    const ev = toCalEvent(updated);
    if (ev) {
      onConfirm(updated, ev);
    }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="which day ah">
        <div className="sheet-header">
          <h2 className="sheet-title">Which day ah?</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        <div className="stack-16">
          <p className="pick-summary">
            {!parsed.summary.trim() || /^unclear/i.test(parsed.summary.trim())
              ? "Couldn't tell when this is. Pick a day and time?"
              : `${parsed.summary.trim().charAt(0).toUpperCase() + parsed.summary.trim().slice(1)} has no day or time yet. Pick one?`}
          </p>

          <div>
            <p className="field-label">Day</p>
            <div className="chip-grid">
              {weekDays.map((day) => (
                <button
                  key={day.iso}
                  type="button"
                  className={`day-chip${pickedDate === day.iso ? " is-selected" : ""}`}
                  onClick={() => setPickedDate(day.iso)}
                >
                  {day.shortDay.charAt(0).toUpperCase() + day.shortDay.slice(1)} {day.iso.slice(8)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="pick-time">
              Start time
            </label>
            <input
              id="pick-time"
              type="time"
              className="time-input"
              value={pickedTime}
              onChange={(e) => setPickedTime(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="btn-primary"
            disabled={!pickedDate || !pickedTime}
            onClick={handleConfirm}
          >
            Check
          </button>
        </div>
      </div>
    </div>
  );
}
