import { useState, type ChangeEvent } from "react";
import type { MediaPart } from "../api";
import { reprimeAudioForLoudspeaker } from "../audio";

interface ImageItem {
  id: string;
  previewUrl: string;
  part: MediaPart;
}

interface AudioItem {
  label: string;
  part: MediaPart;
}

interface AttachSheetProps {
  onClose: () => void;
  onSubmit: (payload: { images?: MediaPart[]; audio?: MediaPart }) => void;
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

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.split(",")[1] ?? "");
    };
    reader.onerror = () => reject(new Error("failed to read audio"));
    reader.readAsDataURL(blob);
  });
}

export default function AttachSheet({ onClose, onSubmit }: AttachSheetProps) {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [audio, setAudio] = useState<AudioItem | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const handleFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = MAX_IMAGES - images.length;
    try {
      const processed = await Promise.all(files.slice(0, remaining).map(downscaleImage));
      setImages((prev) => [...prev, ...processed].slice(0, MAX_IMAGES));
    } catch {
      setNote("couldn't read that image");
    }
  };

  const handleAudioFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setNote(null);
    try {
      const data = await blobToBase64(file);
      const mimeType = file.type || "audio/mpeg";
      setAudio({ label: file.name || "voice note", part: { mimeType, data } });
    } catch {
      setNote("couldn't read that voice note");
    }
  };

  const canSubmit = images.length > 0 || Boolean(audio);

  const handleSend = () => {
    if (!canSubmit) return;
    reprimeAudioForLoudspeaker();
    onSubmit({
      images: images.length > 0 ? images.map((i) => i.part) : undefined,
      audio: audio ? audio.part : undefined,
    });
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="upload screenshot or voice note">
        <div className="sheet-header">
          <h2 className="sheet-title">upload</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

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
                  ? "upload screenshots (up to 3)"
                  : `add more screenshots (${images.length}/${MAX_IMAGES})`}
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
                      onClick={() => setImages((prev) => prev.filter((x) => x.id !== item.id))}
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
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
              <span>{audio ? `voice note: ${audio.label}` : "upload pre-recorded voice note"}</span>
              <input type="file" accept="audio/*" onChange={handleAudioFile} hidden />
            </label>

            {audio && (
              <div className="audio-pill">
                <span>{audio.label}</span>
                <button
                  type="button"
                  className="audio-remove"
                  onClick={() => setAudio(null)}
                  aria-label="remove voice note"
                >
                  remove
                </button>
              </div>
            )}
          </div>

          {note && <p className="inline-note">{note}</p>}

          <button type="button" className="btn-primary" disabled={!canSubmit} onClick={handleSend}>
            check
          </button>
        </div>
      </div>
    </div>
  );
}
