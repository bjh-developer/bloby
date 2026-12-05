import { useState } from "react";
import { useStore } from "../store";

interface SettingsProps {
  onClose: () => void;
}

export default function Settings({ onClose }: SettingsProps) {
  const { blobyTalks, setBlobyTalks, resetDemo } = useStore();
  const [notice, setNotice] = useState<string | null>(null);

  const handleReset = () => {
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
