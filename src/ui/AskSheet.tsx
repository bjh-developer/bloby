import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import type { CalEvent, ParsedRequest } from "../types";
import { apiRead, type MediaPart } from "../api";
import {
  reprimeAudioForLoudspeaker,
  resetAudioAfterMic,
  setAutoAudioSession,
  stopSpeaking,
} from "../audio";
import { toCalEvent } from "../engine/parse";
import { useStore } from "../store";
import Blob from "./Blob";

interface ImageItem {
  id: string;
  previewUrl: string;
  part: MediaPart;
}

interface AudioItem {
  label: string;
  part: MediaPart;
}

export type InputSource = "read" | "audio";

interface AskSheetProps {
  onClose: () => void;
  onResult: (parsed: ParsedRequest, askEvent: CalEvent, source: InputSource) => void;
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

function blobToBase64(blob: Blob): Promise<string> {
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

export default function AskSheet({ onClose, onResult }: AskSheetProps) {
  const { levelNow, weekDays } = useStore();
  const [images, setImages] = useState<ImageItem[]>([]);
  const [audio, setAudio] = useState<AudioItem | null>(null);
  const [recording, setRecording] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"input" | "reading" | "pick" | "napping">("input");
  const [parsed, setParsed] = useState<ParsedRequest | null>(null);
  const [pickedDate, setPickedDate] = useState<string>(() => weekDays[1]?.iso ?? weekDays[0]?.iso ?? "2026-12-12");
  const [pickedTime, setPickedTime] = useState<string>("12:00");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const pressingRef = useRef<boolean>(false);

  const cleanupMicStream = () => {
    if (streamRef.current) {
      const stream = streamRef.current;
      stream.getTracks().forEach((t) => {
        t.enabled = false;
        t.stop();
        stream.removeTrack(t);
      });
      streamRef.current = null;
    }
    recorderRef.current = null;
    resetAudioAfterMic();
  };

  useEffect(() => {
    return () => {
      pressingRef.current = false;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMicStream();
    };
  }, []);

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

  const handleAudioFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMicNote(null);
    try {
      const data = await blobToBase64(file);
      const mimeType = file.type || "audio/mpeg";
      setAudio({ label: file.name || "voice note", part: { mimeType, data } });
    } catch {
      setMicNote("could not read audio file");
    }
  };

  const startRecording = async (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (recording) return;
    pressingRef.current = true;
    stopSpeaking();
    setMicNote(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      pressingRef.current = false;
      setMicNote("mic recording not supported here; use voice note upload");
      return;
    }
    try {
      setAutoAudioSession();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // If the user already released while permission or stream startup was pending, release immediately
      if (!pressingRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        resetAudioAfterMic();
        return;
      }

      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || "audio/mp4";
        const recordedBlob = new window.Blob(chunksRef.current, { type: mimeType });
        cleanupMicStream();
        setRecording(false);

        if (recordedBlob.size === 0) return;
        try {
          const data = await blobToBase64(recordedBlob);
          setAudio({ label: "recorded voice note", part: { mimeType: mimeType.split(";")[0], data } });
        } catch {
          setMicNote("could not save recording");
        }
      };

      recorder.start();
      setRecording(true);
    } catch {
      pressingRef.current = false;
      cleanupMicStream();
      setMicNote("mic blocked; use voice note upload instead");
    }
  };

  const stopRecording = () => {
    pressingRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const removeImage = (id: string) => {
    setImages((prev) => prev.filter((item) => item.id !== id));
  };

  const inputSource: InputSource = audio ? "audio" : "read";

  const runRead = async () => {
    if (images.length === 0 && !audio && !text.trim()) return;
    // Create and bless a fresh <audio> element synchronously inside the "check" tap after mic teardown
    reprimeAudioForLoudspeaker();
    setPhase("reading");
    try {
      const result = await apiRead({
        images: images.length > 0 ? images.map((i) => i.part) : undefined,
        audio: audio ? audio.part : undefined,
        text: text.trim() || undefined,
        today: weekDays[0]?.iso,
        weekday: weekDays[0]?.weekday,
      });
      const calEv = toCalEvent(result);
      if (calEv) {
        onResult(result, calEv, inputSource);
        return;
      }
      setParsed(result);
      if (result.dateISO && weekDays.some((d) => d.iso === result.dateISO)) {
        setPickedDate(result.dateISO);
      }
      if (result.startTime && /^\d{2}:\d{2}$/.test(result.startTime)) {
        setPickedTime(result.startTime);
      } else {
        setPickedTime("12:00");
      }
      setPhase("pick");
    } catch {
      setPhase("napping");
    }
  };

  const handleConfirmPick = () => {
    if (!parsed || !pickedDate || !pickedTime) return;
    reprimeAudioForLoudspeaker();
    const updated: ParsedRequest = {
      ...parsed,
      dateISO: pickedDate,
      startTime: pickedTime,
      endTime: "",
    };
    const calEv = toCalEvent(updated);
    if (calEv) {
      onResult(updated, calEv, inputSource);
    }
  };

  const canSubmit = images.length > 0 || Boolean(audio) || text.trim().length > 0;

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
            <Blob energy={levelNow()} face="okay" size={180} />
            <p className="state-text">
              {audio ? "bloby is listening" : "bloby is thinking"}
              <span className="loading-dots" aria-hidden="true">
                <span>.</span>
                <span>.</span>
                <span>.</span>
              </span>
            </p>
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
              {!parsed.summary.trim() || /^unclear/i.test(parsed.summary.trim())
                ? "couldn't tell when this is. pick a day and time?"
                : `${parsed.summary.trim().toLowerCase()} has no day or time yet. pick one?`}
            </p>

            <div>
              <p className="field-label">day</p>
              <div className="chip-grid">
                {weekDays.map((day) => (
                  <button
                    key={day.iso}
                    type="button"
                    className={`day-chip${pickedDate === day.iso ? " is-selected" : ""}`}
                    onClick={() => setPickedDate(day.iso)}
                  >
                    {day.shortDay} {day.iso.slice(8)}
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
              check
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
              <div className="audio-row">
                <label className="audio-btn">
                  <svg
                    width="18"
                    height="18"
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
                  <span>voice note</span>
                  <input type="file" accept="audio/*" onChange={handleAudioFile} hidden />
                </label>

                <button
                  type="button"
                  className={`audio-btn${recording ? " is-recording" : ""}`}
                  onPointerDown={startRecording}
                  onPointerUp={stopRecording}
                  onPointerCancel={stopRecording}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="9" y="2" width="6" height="12" rx="3" />
                    <path d="M5 10a7 7 0 0 0 14 0" />
                    <line x1="12" y1="17" x2="12" y2="22" />
                  </svg>
                  <span>{recording ? "recording…" : "hold to record"}</span>
                </button>
              </div>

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

              {micNote && <p className="inline-note">{micNote}</p>}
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
              disabled={!canSubmit || recording}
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
