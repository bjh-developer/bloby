import { useState, type ChangeEvent } from "react";
import type { CalEvent, ParsedRequest } from "../types";
import { apiRead, type MediaPart } from "../api";
import { toCalEvent } from "../engine/parse";
import { useStore, WEEK_DATES, WEEK_LABELS } from "../store";
import Blob from "./Blob";

interface ImageItem {
  id: string;
  previewUrl: string;
  part: MediaPart;
}

interface AskSheetProps {
  onClose: () => void;
  onResult: (parsed: ParsedRequest, askEvent: CalEvent) => void;
}

const MAX_IMAGES = 3;
const MAX_SIDE = 1536;

function downscaleImage(file: File): Promise<ImageItem> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("canvas unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        const base64 = dataUrl.split(",")[1] ?? "";
        URL.revokeObjectURL(objectUrl);
        resolve({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          previewUrl: dataUrl,
          part: { mimeType: "image/jpeg", data: base64 },
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("failed to load image"));
    };
    img.src = objectUrl;
  });
}

function shortDateLabel(iso: string, index: number): string {
  const dayNum = iso.slice(8);
  return `${WEEK_LABELS[index]} ${dayNum}`;
}

export default function AskSheet({ onClose, onResult }: AskSheetProps) {
  const { levelNow } = useStore();
  const [images, setImages] = useState<ImageItem[]>([]);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"input" | "reading" | "pick" | "napping">("input");
  const [parsed, setParsed] = useState<ParsedRequest | null>(null);
  const [pickedDate, setPickedDate] = useState<string>(WEEK_DATES[1]); // default Sat chip highlight
  const [pickedTime, setPickedTime] = useState<string>("14:00");

  const handleFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = MAX_IMAGES - images.length;
    const toProcess = files.slice(0, remaining);
    try {
      const processed = await Promise.all(toProcess.map(downscaleImage));
      setImages((prev) => [...prev, ...processed].slice(0, MAX_IMAGES));
    } catch {
      // Ignore unreadable image
    }
  };

  const removeImage = (id: string) => {
    setImages((prev) => prev.filter((item) => item.id !== id));
  };

  const runRead = async () => {
    if (images.length === 0 && !text.trim()) return;
    setPhase("reading");
    try {
      const result = await apiRead({
        images: images.length > 0 ? images.map((i) => i.part) : undefined,
        text: text.trim() || undefined,
      });
      const calEv = toCalEvent(result);
      if (calEv) {
        onResult(result, calEv);
        return;
      }
      setParsed(result);
      if (result.dateISO && WEEK_DATES.includes(result.dateISO as (typeof WEEK_DATES)[number])) {
        setPickedDate(result.dateISO);
      }
      if (result.startTime && /^\d{2}:\d{2}$/.test(result.startTime)) {
        setPickedTime(result.startTime);
      }
      setPhase("pick");
    } catch {
      setPhase("napping");
    }
  };

  const handleConfirmPick = () => {
    if (!parsed || !pickedDate || !pickedTime) return;
    const updated: ParsedRequest = {
      ...parsed,
      dateISO: pickedDate,
      startTime: pickedTime,
      endTime: "",
    };
    const calEv = toCalEvent(updated);
    if (calEv) {
      onResult(updated, calEv);
    }
  };

  const canSubmit = images.length > 0 || text.trim().length > 0;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="ask bloby">
        <div className="sheet-header">
          <h2 className="sheet-title">
            {phase === "pick" ? "which day ah?" : "ask bloby"}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        {phase === "reading" && (
          <div className="state-box">
            <Blob energy={levelNow()} face="thinking" size={180} />
            <p className="state-text">reading…</p>
          </div>
        )}

        {phase === "napping" && (
          <div className="state-box">
            <Blob energy={levelNow()} face="napping" size={180} />
            <p className="state-text">bloby is napping. try again?</p>
            <div className="stack-12" style={{ width: "100%" }}>
              <button type="button" className="btn-primary" onClick={runRead}>
                try again
              </button>
              <button type="button" className="btn-secondary" onClick={() => setPhase("input")}>
                back
              </button>
            </div>
          </div>
        )}

        {phase === "pick" && parsed && (
          <div className="stack-16">
            <p className="pick-summary">
              {parsed.summary || "this request"} ({parsed.durationMinutes || 60} min) had no clear day or time.
            </p>

            <div>
              <p className="field-label">day</p>
              <div className="chip-grid">
                {WEEK_DATES.map((iso, i) => (
                  <button
                    key={iso}
                    type="button"
                    className={`day-chip${pickedDate === iso ? " is-selected" : ""}`}
                    onClick={() => setPickedDate(iso)}
                  >
                    {shortDateLabel(iso, i)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="pick-time">
                start time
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
              onClick={handleConfirmPick}
            >
              check battery
            </button>
          </div>
        )}

        {phase === "input" && (
          <div className="stack-16">
            <div>
              <label className="upload-btn">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="M21 15l-5-5L5 21" />
                </svg>
                <span>
                  {images.length === 0
                    ? "add screenshots (up to 3)"
                    : `add more (${images.length}/${MAX_IMAGES})`}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={images.length >= MAX_IMAGES}
                  onChange={handleFiles}
                  hidden
                />
              </label>

              {images.length > 0 && (
                <div className="thumb-row">
                  {images.map((item) => (
                    <div key={item.id} className="thumb-item">
                      <img src={item.previewUrl} alt="uploaded screenshot" />
                      <button
                        type="button"
                        className="thumb-remove"
                        onClick={() => removeImage(item.id)}
                        aria-label="remove screenshot"
                      >
                        x
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="field-label" htmlFor="ask-text">
                or paste the message
              </label>
              <textarea
                id="ask-text"
                className="ask-textarea"
                rows={4}
                placeholder="bro u free sat? help me film my event, 2-5pm"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="btn-primary"
              disabled={!canSubmit}
              onClick={runRead}
            >
              check
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
