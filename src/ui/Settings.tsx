import { useState, type ChangeEvent } from "react";
import { connectGoogleCalendar, switchGoogleCalendar } from "../calendar/google";
import { useStore } from "../store";

interface SettingsProps {
  onClose: () => void;
}

export default function Settings({ onClose }: SettingsProps) {
  const {
    blobyTalks,
    setBlobyTalks,
    calendarName,
    calendarId,
    availableCalendars,
    setCalendarLoaded,
    setCalendarLoading,
    setCalendarError,
    useDemoWeek,
    resetDemo,
  } = useStore();
  const [notice, setNotice] = useState<string | null>(null);

  const handleConnectCalendar = () => {
    setNotice(null);
    setCalendarError(null);
    connectGoogleCalendar({
      onLoading: () => {
        setCalendarLoading(true);
        onClose();
      },
      onSuccess: (loaded) => {
        setCalendarLoaded(loaded);
        setCalendarLoading(false);
      },
      onError: () => {
        setCalendarLoading(false);
        setCalendarError("couldn't reach google calendar, using the demo week");
        onClose();
      },
    });
  };

  const handleSwitchCalendar = async (e: ChangeEvent<HTMLSelectElement>) => {
    const nextId = e.target.value;
    if (!nextId || nextId === calendarId) return;
    setNotice(null);
    setCalendarError(null);
    setCalendarLoading(true);
    onClose();
    try {
      const loaded = await switchGoogleCalendar(nextId);
      setCalendarLoaded(loaded);
    } catch {
      setCalendarError("couldn't reach google calendar, using the demo week");
    } finally {
      setCalendarLoading(false);
    }
  };

  const handleDisconnect = () => {
    useDemoWeek();
    setNotice("disconnected, using demo week");
  };

  const handleReset = () => {
    if (!window.confirm("reset the demo week and what bloby learned?")) return;
    resetDemo();
    setNotice("demo state restored");
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="settings">
        <div className="sheet-header">
          <h2 className="sheet-title">settings</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="close settings">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        <div className="stack-12">
          {calendarName ? (
            <div className="stack-8">
              <div className="setting-row">
                <span className="cal-connected-label">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--verdict-accept)"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>calendar connected</span>
                </span>
                <button type="button" className="disconnect-btn" onClick={handleDisconnect}>
                  disconnect
                </button>
              </div>

              {availableCalendars.length > 0 && (
                <div className="cal-picker-wrap">
                  <label className="field-label" htmlFor="calendar-select">
                    reading from
                  </label>
                  <select
                    id="calendar-select"
                    className="cal-select"
                    value={calendarId ?? ""}
                    onChange={handleSwitchCalendar}
                  >
                    {availableCalendars.map((cal) => (
                      <option key={cal.id} value={cal.id}>
                        {cal.summary}
                        {cal.primary ? " (primary)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div>
              <button type="button" className="btn-primary" onClick={handleConnectCalendar}>
                connect google calendar
              </button>
              <p className="cal-honesty-note">
                read-only. event titles and times go to gemini to rate them. nothing is stored.
              </p>
            </div>
          )}

          <label className="setting-row">
            <span className="setting-label">bloby talks</span>
            <input
              type="checkbox"
              className="setting-check"
              checked={blobyTalks}
              onChange={(e) => setBlobyTalks(e.target.checked)}
            />
          </label>

          <button type="button" className="btn-secondary" onClick={handleReset}>
            reset demo
          </button>
        </div>

        {notice && <p className="inline-note">{notice}</p>}
      </div>
    </div>
  );
}
