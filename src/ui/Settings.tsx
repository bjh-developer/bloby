import { useState } from "react";
import { connectGoogleCalendar } from "../calendar/google";
import { useStore } from "../store";

interface SettingsProps {
  onClose: () => void;
}

export default function Settings({ onClose }: SettingsProps) {
  const {
    blobyTalks,
    setBlobyTalks,
    calendarName,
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
