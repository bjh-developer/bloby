import { useEffect, useMemo, useState } from "react";
import type { CalEvent, EnergyBand, ParsedRequest, ReplyPack, Tone, Verdict, VerdictKind } from "../types";
import { apiExplain } from "../api";
import { cleanForSpeech, primeAudioForAsyncPlay, replayWavBlob, speakAuto } from "../audio";
import { band } from "../engine/energy";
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

const VERDICT_META: Record<VerdictKind, { label: string; color: string }> = {
  accept: { label: "accept", color: "var(--verdict-accept)" },
  counter: { label: "counter-offer", color: "var(--verdict-counter)" },
  swap: { label: "yes, if you skip", color: "var(--verdict-swap)" },
  decline: { label: "decline", color: "var(--verdict-decline)" },
};

const SHORT_DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const SHORT_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

const GENERIC_REQUESTERS = new Set([
  "",
  "unknown",
  "bro",
  "friend",
  "someone",
  "them",
  "user",
  "person",
  "sender",
]);

function getReplyHeading(requester: string): string {
  const clean = requester.trim();
  if (GENERIC_REQUESTERS.has(clean.toLowerCase())) {
    return "your reply";
  }
  return `reply to ${clean}`;
}

function fmtTime24(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function fmt12Parts(mins: number): { text: string; period: "am" | "pm" } {
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const period: "am" | "pm" = h24 >= 12 ? "pm" : "am";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const text = m === 0 ? `${h12}` : `${h12}:${String(m).padStart(2, "0")}`;
  return { text, period };
}

function fmtRange(startMin: number, endMin: number): string {
  const s = fmt12Parts(startMin);
  const e = fmt12Parts(endMin);
  if (s.period === e.period) {
    return `${s.text} to ${e.text}${e.period}`;
  }
  return `${s.text}${s.period} to ${e.text}${e.period}`;
}

function fmtSpokenTime(mins: number): string {
  const p = fmt12Parts(mins);
  return `${p.text} ${p.period}`;
}

function parseDateMeta(iso: string): { shortLabel: string; dayShort: string; nextDayShort: string } {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) {
    return { shortLabel: iso, dayShort: "that day", nextDayShort: "next day" };
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  const nextDt = new Date(Date.UTC(y, m - 1, d + 1));
  const dayShort = SHORT_DAYS[dt.getUTCDay()];
  const nextDayShort = SHORT_DAYS[nextDt.getUTCDay()];
  const monthShort = SHORT_MONTHS[dt.getUTCMonth()];
  return {
    shortLabel: `${dayShort} ${d} ${monthShort}`,
    dayShort,
    nextDayShort,
  };
}

function barColorForBand(b: EnergyBand): string {
  if (b === "full" || b === "good") return "var(--energy-good)";
  if (b === "okay") return "var(--energy-okay)";
  return "var(--energy-low)";
}

function buildNaturalVerdictSpeech(
  verdict: Verdict,
  parsed: ParsedRequest,
  askEvent: CalEvent
): string {
  const who = cleanForSpeech(parsed.requester || "");
  const toWho = who && who.toLowerCase() !== "unknown" ? ` to ${who}` : "";
  const proj = Math.round(verdict.projectedEnd);
  const full = Math.round(verdict.fullEnd);

  if (verdict.kind === "accept") {
    return `steady lah, you can say yes${toWho}! your battery still ends the day comfy at ${proj} percent.`;
  }
  if (verdict.kind === "swap" && verdict.drop) {
    const dropTitle = cleanForSpeech(verdict.drop.title);
    return `hmm, say yes${toWho}, just quietly skip ${dropTitle} lah. doing both drops you to ${full} percent, swapping keeps you at ${proj} percent.`;
  }
  if (verdict.kind === "counter" && verdict.counterEnd !== null) {
    const slot = `${fmtSpokenTime(askEvent.start)} to ${fmtSpokenTime(verdict.counterEnd)}`;
    return `wah the full ask is quite heavy lah. counter${toWho} with ${slot} instead, so your battery stays at ${proj} percent.`;
  }
  if (verdict.clashes.length > 0) {
    const clashName = cleanForSpeech(verdict.clashes[0].title);
    return `better say no${toWho} lah, this one clashes with ${clashName}.`;
  }
  return `wah better say no${toWho} this time lah, taking this on wipes your battery down to ${full} percent.`;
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
  const [showMaths, setShowMaths] = useState(false);
  const [reactionId] = useState(() => Date.now());
  const [wavBlob, setWavBlob] = useState<Blob | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const counterSlot24 =
    verdict.counterEnd !== null ? `${fmtTime24(askEvent.start)}-${fmtTime24(verdict.counterEnd)}` : undefined;
  const counterRange =
    verdict.counterEnd !== null ? fmtRange(askEvent.start, verdict.counterEnd) : undefined;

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
      counter: verdict.kind === "counter" ? counterSlot24 : undefined,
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
    counterSlot24,
    retryCount,
  ]);

  const naturalSpeech = useMemo(
    () => buildNaturalVerdictSpeech(verdict, parsed, askEvent),
    [verdict, parsed, askEvent]
  );

  useEffect(() => {
    if (!blobyTalks) return;
    setWavBlob(null);
    return speakAuto(naturalSpeech, {
      onLoadingChange: setAudioLoading,
      onSpeakingChange: setSpeaking,
      onReadyBlob: setWavBlob,
      queueOnGestureIfBlocked: false,
    });
  }, [blobyTalks, naturalSpeech]);

  const handleHearBloby = () => {
    primeAudioForAsyncPlay();
    if (wavBlob) {
      replayWavBlob(wavBlob, setSpeaking);
      return;
    }
    if (!audioLoading) {
      speakAuto(naturalSpeech, {
        onLoadingChange: setAudioLoading,
        onSpeakingChange: setSpeaking,
        onReadyBlob: setWavBlob,
        queueOnGestureIfBlocked: false,
      });
    }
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

  const dateMeta = parseDateMeta(askEvent.date);
  const topDateLine = `${dateMeta.shortLabel}, ${fmtRange(askEvent.start, askEvent.end)}`;

  const barLevel = Math.max(
    0,
    Math.min(100, verdict.kind === "decline" ? verdict.fullEnd : verdict.projectedEnd)
  );
  const barBand = band(barLevel);

  let plainLine = "you'll still have energy left";
  if (verdict.kind === "swap" && verdict.drop) {
    plainLine = `you'll be ok if you skip ${verdict.drop.title}`;
  } else if (verdict.kind === "counter" && counterRange) {
    plainLine = `a shorter slot keeps you ok: ${counterRange}`;
  } else if (verdict.kind === "decline") {
    plainLine =
      verdict.clashes.length > 0
        ? `clashes with ${verdict.clashes[0].title}`
        : "this would drain you flat";
  }

  const weightPhrase =
    askEvent.intensity > 1.04
      ? `${askEvent.intensity.toFixed(1)}x heavier`
      : askEvent.intensity < 0.96
      ? `${askEvent.intensity.toFixed(1)}x lighter`
      : "normal weight";

  const cleanEffort = parsed.effortNote ? parsed.effortNote.trim().toLowerCase() : "";
  const replyHeading = getReplyHeading(parsed.requester || "");

  return (
    <main className="app-shell">
      <header className="top-bar" style={{ alignItems: "center" }}>
        <button type="button" className="icon-btn" onClick={onBack} aria-label="back to today">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <span className="event-time">{topDateLine}</span>
      </header>

      <div className="verdict-mascot-top">
        <Blob
          energy={verdict.projectedEnd}
          reaction={verdict.kind}
          reactionId={reactionId}
          talking={speaking}
          size={180}
        />

        <div className="verdict-bubble" aria-live="polite">
          <p className="verdict-bubble-text">
            {pack ? pack.reason : replyError ? "bloby is napping" : "thinking of what to say…"}
          </p>
          <button
            type="button"
            className={`bubble-speak-btn${speaking ? " is-speaking" : ""}`}
            onClick={handleHearBloby}
            aria-label="hear bloby"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </button>
        </div>
      </div>

      <section className="hero-card" style={{ marginTop: 16 }}>
        <div className="verdict-pill" style={{ background: meta.color, marginTop: 0 }}>
          <VerdictIcon kind={verdict.kind} />
          <span className="verdict-pill-text">{bannerLabel}</span>
        </div>

        <div className="verdict-bar-wrap" aria-label={`projected battery ${barBand}`}>
          <div className="verdict-bar-track">
            <div
              className="verdict-bar-fill"
              style={{ width: `${barLevel}%`, background: barColorForBand(barBand) }}
            />
          </div>
          <p className="verdict-plain-line">{plainLine}</p>
        </div>

        <p className="verdict-thinks">
          bloby thinks: <strong>{label(askEvent.type)}</strong>
          {cleanEffort ? `, ${cleanEffort}` : ""}
        </p>

        <button
          type="button"
          className="maths-toggle"
          onClick={() => setShowMaths((v) => !v)}
          aria-expanded={showMaths}
        >
          {showMaths ? "hide the maths" : "see the maths"}
        </button>

        {showMaths && (
          <div className="maths-panel stack-8">
            <p className="gemini-note">
              {dateMeta.dayShort} if you say no: <strong>{Math.round(verdict.baseEnd)}%</strong>
            </p>
            <p className="gemini-note">
              yes + keep everything: <strong>{Math.round(verdict.fullEnd)}%</strong>
            </p>
            <p className="gemini-note">
              with this plan: <strong>{Math.round(verdict.projectedEnd)}%</strong>
            </p>
            <p className="gemini-note">
              {dateMeta.nextDayShort} starts at: <strong>{Math.round(verdict.nextDayStart)}%</strong>
            </p>
            <p className="gemini-note">
              {source === "audio" ? "gemini heard it as:" : "gemini read it as:"}{" "}
              <strong>{label(askEvent.type)}</strong>, {weightPhrase}
              {parsed.effortNote ? ` (${parsed.effortNote})` : ""}
            </p>
            {unskippableEvent && (
              <p className="gemini-note">
                staying put: <strong>{unskippableEvent.title}</strong>
              </p>
            )}
            {verdict.clashes.length > 0 && (
              <p className="gemini-note">
                clashes with: <strong>{verdict.clashes.map((c) => c.title).join(", ")}</strong>
              </p>
            )}
            {verdict.alternative === "counter" && counterRange && (
              <p className="gemini-note">or offer a shorter slot: {counterRange}</p>
            )}
            {verdict.alternative === "swap" && verdict.drop && (
              <p className="gemini-note">or skip {verdict.drop.title} instead</p>
            )}
          </div>
        )}
      </section>

      <section className="section-card">
        <h2 className="section-label">{replyHeading}</h2>

        {!pack && !replyError && (
          <div className="skeleton-stack" aria-label="writing replies">
            <div className="skeleton-bar" style={{ width: "92%" }} />
            <div className="skeleton-bar" style={{ width: "76%" }} />
            <div className="skeleton-bar" style={{ width: "58%" }} />
          </div>
        )}

        {replyError && (
          <div className="stack-12">
            <p className="reply-placeholder">bloby is napping, couldn't write replies</p>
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
          <div className="reply-fade stack-12">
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
