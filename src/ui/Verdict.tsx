import { useEffect, useMemo, useRef, useState } from "react";
import type { CalEvent, ParsedRequest, ReplyPack, Tone, VerdictKind } from "../types";
import { apiExplain, apiSpeak } from "../api";
import { label } from "../engine/eventTypes";
import { defaultTone } from "../engine/parse";
import { decide, MIN_SKIPPABILITY } from "../engine/verdict";
import { useStore } from "../store";
import type { InputSource } from "./AskSheet";
import Blob from "./Blob";

interface VerdictScreenProps {
  parsed: ParsedRequest;
  askEvent: CalEvent;
  source: InputSource;
  onBack: () => void;
  onAskAnother: () => void;
}

const VERDICT_META: Record<VerdictKind, { label: string; color: string; speechLead: string }> = {
  accept: { label: "accept", color: "var(--verdict-accept)", speechLead: "can lah. " },
  counter: { label: "counter-offer", color: "var(--verdict-counter)", speechLead: "half can lah. " },
  swap: { label: "yes, if you skip", color: "var(--verdict-swap)", speechLead: "swap lah. " },
  decline: { label: "decline", color: "var(--verdict-decline)", speechLead: "better skip lah. " },
};

function fmtTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function VerdictIcon({ kind }: { kind: VerdictKind }) {
  if (kind === "accept") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    );
  }
  if (kind === "counter") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 7l-5 5 5 5" />
        <path d="M16 7l5 5-5 5" />
        <line x1="3" y1="12" x2="21" y2="12" />
      </svg>
    );
  }
  if (kind === "swap") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="17 2 21 6 17 10" />
        <path d="M3 6h18" />
        <polyline points="7 22 3 18 7 14" />
        <path d="M21 18H3" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 11V6a2 2 0 0 0-4 0v4" />
      <path d="M14 10V4a2 2 0 0 0-4 0v6" />
      <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.8-5.9-2.2L3.3 17a2 2 0 0 1 2.8-2.8L8 16" />
    </svg>
  );
}

export default function VerdictScreen({
  parsed,
  askEvent,
  source,
  onBack,
  onAskAnother,
}: VerdictScreenProps) {
  const { blobyTalks, currentWeek, dayIndexForDate, dayStart, multipliers } = useStore();

  const dayEvents = useMemo(() => {
    const idx = dayIndexForDate(askEvent.date);
    return currentWeek()[idx] ?? [];
  }, [askEvent.date, currentWeek, dayIndexForDate]);

  const verdict = useMemo(() => {
    const start = dayStart(askEvent.date);
    return decide(askEvent, start, dayEvents, multipliers);
  }, [askEvent, dayEvents, dayStart, multipliers]);

  const unskippableEvent = useMemo(
    () => dayEvents.find((e) => e.skippability < MIN_SKIPPABILITY || e.isFixed) ?? null,
    [dayEvents]
  );

  const [tone, setTone] = useState<Tone>(() => defaultTone(parsed.relationship));
  const [pack, setPack] = useState<ReplyPack | null>(null);
  const [replyError, setReplyError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [reactionId] = useState(() => Date.now());
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const counterSlot =
    verdict.counterEnd !== null ? `${fmtTime(askEvent.start)}-${fmtTime(verdict.counterEnd)}` : undefined;

  useEffect(() => {
    let cancelled = false;
    setPack(null);
    setReplyError(false);

    apiExplain({
      kind: verdict.kind,
      baseEnd: verdict.baseEnd,
      fullEnd: verdict.fullEnd,
      projectedEnd: verdict.projectedEnd,
      nextDayStart: verdict.nextDayStart,
      requester: parsed.requester || "them",
      relationship: parsed.relationship || "friend",
      dropTitle: verdict.kind === "swap" && verdict.drop ? verdict.drop.title : undefined,
      counter: verdict.kind === "counter" ? counterSlot : undefined,
    })
      .then((res) => {
        if (!cancelled) setPack(res);
      })
      .catch(() => {
        if (!cancelled) setReplyError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [
    verdict.kind,
    verdict.baseEnd,
    verdict.fullEnd,
    verdict.projectedEnd,
    verdict.nextDayStart,
    verdict.drop,
    parsed.requester,
    parsed.relationship,
    counterSlot,
    retryCount,
  ]);

  // Fetch and play Bloby's TTS voice when reply pack arrives
  useEffect(() => {
    if (!pack || !blobyTalks) return;
    let cancelled = false;
    let createdUrl: string | null = null;

    const spokenText = VERDICT_META[verdict.kind].speechLead + pack.reason;
    setAudioLoading(true);

    apiSpeak(spokenText)
      .then((wavBlob) => {
        if (cancelled) return;
        setAudioLoading(false);
        createdUrl = URL.createObjectURL(wavBlob);
        setAudioUrl(createdUrl);

        const el = new Audio(createdUrl);
        audioElRef.current = el;
        el.onplay = () => setSpeaking(true);
        el.onended = () => setSpeaking(false);
        el.onerror = () => setSpeaking(false);
        el.play().catch(() => {
          setSpeaking(false);
        });
      })
      .catch(() => {
        if (!cancelled) setAudioLoading(false);
        // Stay silent if TTS fails; text stays on screen
      });

    return () => {
      cancelled = true;
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
      setAudioUrl(null);
      setAudioLoading(false);
      setSpeaking(false);
    };
  }, [pack, blobyTalks, verdict.kind]);

  const replayVoice = () => {
    if (!audioUrl) return;
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    const el = new Audio(audioUrl);
    audioElRef.current = el;
    el.onplay = () => setSpeaking(true);
    el.onended = () => setSpeaking(false);
    el.onerror = () => setSpeaking(false);
    el.play().catch(() => setSpeaking(false));
  };

  const activeReply = pack ? pack[tone] : "";

  const handleCopy = async () => {
    if (!activeReply) return;
    try {
      await navigator.clipboard.writeText(activeReply);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const meta = VERDICT_META[verdict.kind];
  const bannerLabel =
    verdict.kind === "swap" && verdict.drop ? `yes, if you skip ${verdict.drop.title}` : meta.label;

  const weightPhrase =
    askEvent.intensity > 1.04
      ? `${askEvent.intensity.toFixed(1)}x heavier`
      : askEvent.intensity < 0.96
      ? `${askEvent.intensity.toFixed(1)}x lighter`
      : "normal weight";

  return (
    <main className="app-shell">
      <header className="top-bar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="back to today">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <div style={{ textAlign: "right" }}>
          <div className="subtitle">{askEvent.date}</div>
          <div className="event-time">
            {fmtTime(askEvent.start)}-{fmtTime(askEvent.end)}
          </div>
        </div>
      </header>

      <section className="hero-card">
        <Blob
          energy={verdict.projectedEnd}
          reaction={verdict.kind}
          reactionId={reactionId}
          size={190}
        />

        <div className="verdict-pill" style={{ background: meta.color }}>
          <VerdictIcon kind={verdict.kind} />
          <span>{bannerLabel}</span>
        </div>

        <div className="verdict-stats">
          <div className="stat-item">
            <span className="stat-label">now</span>
            <span className="stat-val">{Math.round(verdict.baseEnd)}%</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">yes to all</span>
            <span className="stat-val">{Math.round(verdict.fullEnd)}%</span>
          </div>
          {verdict.kind === "swap" && verdict.drop && (
            <div className="stat-item is-highlight">
              <span className="stat-label">skip {verdict.drop.title}</span>
              <span className="stat-val">{Math.round(verdict.projectedEnd)}%</span>
            </div>
          )}
          {verdict.kind === "counter" && counterSlot && (
            <div className="stat-item is-highlight">
              <span className="stat-label">only {counterSlot}</span>
              <span className="stat-val">{Math.round(verdict.projectedEnd)}%</span>
            </div>
          )}
          {verdict.kind === "accept" && (
            <div className="stat-item is-highlight">
              <span className="stat-label">with this</span>
              <span className="stat-val">{Math.round(verdict.projectedEnd)}%</span>
            </div>
          )}
        </div>

        <p className="subtitle" style={{ marginTop: 12 }}>
          next day starts at {Math.round(verdict.nextDayStart)}%
        </p>
      </section>

      <section className="section-card stack-8">
        <p className="gemini-note">
          {source === "audio" ? "gemini heard it as:" : "gemini read it as:"}{" "}
          <strong>{label(askEvent.type)}</strong>, {weightPhrase}
          {parsed.effortNote ? ` (${parsed.effortNote})` : ""}
        </p>

        {verdict.kind === "swap" && unskippableEvent && (
          <p className="gemini-note">
            won't touch: <strong>{unskippableEvent.title}</strong> (not skippable)
          </p>
        )}

        {verdict.clashes.length > 0 && (
          <p className="gemini-note">
            clashes with: <strong>{verdict.clashes.map((c) => c.title).join(", ")}</strong>
          </p>
        )}

        {verdict.alternative === "counter" && counterSlot && (
          <div className="alt-chip">
            alternative: counter {counterSlot}
          </div>
        )}
        {verdict.alternative === "swap" && verdict.drop && (
          <div className="alt-chip">
            alternative: skip {verdict.drop.title}
          </div>
        )}
      </section>

      <section className="section-card">
        <div className="reason-header">
          <h2 className="section-label" style={{ marginBottom: 0 }}>
            reply to {parsed.requester || "them"}
          </h2>
          {(audioLoading || audioUrl) && (
            <button
              type="button"
              className="speak-btn"
              disabled={!audioUrl}
              onClick={replayVoice}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
              <span>
                {audioLoading ? "warming voice…" : speaking ? "speaking…" : "hear bloby"}
              </span>
            </button>
          )}
        </div>

        {!pack && !replyError && (
          <p className="reply-placeholder">writing replies…</p>
        )}

        {replyError && (
          <div className="stack-12" style={{ marginTop: 12 }}>
            <p className="reply-placeholder">bloby is napping. couldn't write replies.</p>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setRetryCount((c) => c + 1)}
            >
              try again
            </button>
          </div>
        )}

        {pack && (
          <div className="reply-fade stack-12" style={{ marginTop: 12 }}>
            <p className="bloby-reason">{pack.reason}</p>

            <div className="tone-tabs" role="tablist" aria-label="reply tone">
              {(["polite", "firm", "singlish"] as Tone[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tone === t}
                  className={`tone-tab${tone === t ? " is-active" : ""}`}
                  onClick={() => {
                    setTone(t);
                    setCopied(false);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="reply-box">{activeReply}</div>

            <button type="button" className="btn-primary copy-btn" onClick={handleCopy}>
              {copied ? (
                <>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>copied</span>
                </>
              ) : (
                <>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="13" height="13" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <span>copy reply</span>
                </>
              )}
            </button>
          </div>
        )}
      </section>

      <div style={{ marginTop: 16 }}>
        <button type="button" className="btn-secondary" onClick={onAskAnother}>
          ask another
        </button>
      </div>
    </main>
  );
}
