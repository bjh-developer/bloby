import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent,
} from "react";
import type {
  BlobFace,
  CalEvent,
  EnergyBand,
  ParsedRequest,
  ReplyPack,
  Tone,
  Verdict,
  VerdictKind,
} from "../types";
import { apiExplain, apiRead, type MediaPart } from "../api";
import {
  cleanForSpeech,
  installAudioUnlock,
  primeAudioForAsyncPlay,
  replayWavBlob,
  reprimeAudioForLoudspeaker,
  resetAudioAfterMic,
  setAutoAudioSession,
  speakAuto,
  stopSpeaking,
} from "../audio";
import { connectGoogleCalendar } from "../calendar/google";
import { band } from "../engine/energy";
import { label } from "../engine/eventTypes";
import { defaultTone, toCalEvent } from "../engine/parse";
import { decide, MIN_SKIPPABILITY } from "../engine/verdict";
import { useStore } from "../store";
import AttachSheet, { blobToBase64 } from "./AttachSheet";
import Blob from "./Blob";
import ClarifySheet from "./ClarifySheet";

interface HomeProps {
  onOpenSettings: () => void;
  onOpenWeek: () => void;
}

type StageMode = "idle" | "compose" | "thinking" | "napping" | "verdict";
type InputSource = "read" | "audio";

interface PendingPayload {
  images?: MediaPart[];
  audio?: MediaPart;
  text?: string;
  source: InputSource;
}

const MOOD_GLOW: Record<EnergyBand, string> = {
  empty: "#ffd6c4",
  low: "#ffd6c4",
  okay: "#ffe9c7",
  good: "#d7f2e6",
  full: "#d7f2e6",
};

const POKE_REACTIONS: Array<{ face: BlobFace; line: (energy: number) => string }> = [
  { face: "accept", line: () => "Hehe! Eh ticklish lah!" },
  { face: "counter", line: () => "Yo, poke me for what? Got someone asking for a favour ah?" },
  { face: "swap", line: () => "Oi, gentle lah, I'm a soft blob!" },
  {
    face: "full",
    line: (energy) =>
      energy >= 60
        ? "Your battery is still good, don't waste it poking me!"
        : "Eh battery getting low already, let me rest lah!",
  },
  { face: "decline", line: () => "Okay okay, too many pokes, sunglasses on." },
];

const VERDICT_META: Record<VerdictKind, { label: string; color: string }> = {
  accept: { label: "Yes", color: "var(--verdict-accept)" },
  counter: { label: "Counter", color: "var(--verdict-counter)" },
  swap: { label: "Swap", color: "var(--verdict-swap)" },
  decline: { label: "No", color: "var(--verdict-decline)" },
};

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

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
  if (GENERIC_REQUESTERS.has(clean.toLowerCase())) return "Your reply";
  return `Reply to ${cap(clean)}`;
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
  if (s.period === e.period) return `${s.text} to ${e.text}${e.period}`;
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
  return { shortLabel: `${dayShort} ${d} ${monthShort}`, dayShort, nextDayShort };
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

let greetedThisLoad = false;

export default function Home({ onOpenSettings, onOpenWeek }: HomeProps) {
  const {
    blobyTalks,
    calendarName,
    calendarLoading,
    calendarError,
    setCalendarLoaded,
    setCalendarLoading,
    setCalendarError,
    currentWeek,
    dayIndexForDate,
    dayStart,
    weekDays,
    levelNow,
    multipliers,
  } = useStore();

  // Main stage state
  const [mode, setMode] = useState<StageMode>("idle");
  const [textInput, setTextInput] = useState("");
  const [attachOpen, setAttachOpen] = useState(false);
  const [clarifyParsed, setClarifyParsed] = useState<{
    parsed: ParsedRequest;
    source: InputSource;
  } | null>(null);
  const [lastPayload, setLastPayload] = useState<PendingPayload | null>(null);
  const [thinkingAudio, setThinkingAudio] = useState(false);

  // Mic hold-to-record state
  const [recording, setRecording] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const pressingRef = useRef(false);

  // Poke & speech state
  const [blobSpeaking, setBlobSpeaking] = useState(false);
  const [pokeCount, setPokeCount] = useState(0);
  const [pokeId, setPokeId] = useState(0);
  const [pokeFace, setPokeFace] = useState<BlobFace | undefined>(undefined);
  const [pokeBubble, setPokeBubble] = useState<string | null>(null);
  const cleanupSpeechRef = useRef<(() => void) | null>(null);
  const faceTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  // Verdict state (displayed right on this main stage!)
  const [activeResult, setActiveResult] = useState<{
    parsed: ParsedRequest;
    askEvent: CalEvent;
    source: InputSource;
    reactionId: number;
  } | null>(null);
  const [tone, setTone] = useState<Tone>("polite");
  const [pack, setPack] = useState<ReplyPack | null>(null);
  const [replyError, setReplyError] = useState(false);
  const [retryExplainCount, setRetryExplainCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [showMaths, setShowMaths] = useState(false);
  const [verdictWav, setVerdictWav] = useState<Blob | null>(null);
  const [verdictAudioLoading, setVerdictAudioLoading] = useState(false);

  const nowLevel = levelNow();
  const roundedNow = Math.round(nowLevel);
  const nowBand = band(nowLevel);

  // Welcome greeting once per session load
  useEffect(() => {
    installAudioUnlock();
    if (greetedThisLoad || !blobyTalks) return;
    greetedThisLoad = true;

    const greeting =
      roundedNow >= 60
        ? `eh hello! bloby here. your battery is at ${roundedNow} percent today, looking pretty good lah. tell me if anyone asks for your time!`
        : `hello! bloby here. your battery is at ${roundedNow} percent right now, take it easy today ah.`;

    cleanupSpeechRef.current = speakAuto(greeting, {
      onSpeakingChange: setBlobSpeaking,
      queueOnGestureIfBlocked: true,
    });

    return () => {
      cleanupSpeechRef.current?.();
      cleanupSpeechRef.current = null;
      if (faceTimerRef.current) window.clearTimeout(faceTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, [blobyTalks, roundedNow]);

  // Auto-dismiss calendar toast after 6s
  useEffect(() => {
    if (!calendarError) return;
    const timer = window.setTimeout(() => setCalendarError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [calendarError, setCalendarError]);

  // Cleanup mic on unmount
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

  // Compute verdict whenever activeResult changes
  const dayEvents = useMemo(() => {
    if (!activeResult) return [];
    const idx = dayIndexForDate(activeResult.askEvent.date);
    return currentWeek()[idx] ?? [];
  }, [activeResult, currentWeek, dayIndexForDate]);

  const verdict = useMemo(() => {
    if (!activeResult) return null;
    const start = dayStart(activeResult.askEvent.date);
    return decide(activeResult.askEvent, start, dayEvents, multipliers);
  }, [activeResult, dayEvents, dayStart, multipliers]);

  const unskippableEvent = useMemo(
    () => dayEvents.find((e) => e.skippability < MIN_SKIPPABILITY || e.isFixed) ?? null,
    [dayEvents]
  );

  const counterSlot24 =
    activeResult && verdict && verdict.counterEnd !== null
      ? `${fmtTime24(activeResult.askEvent.start)}-${fmtTime24(verdict.counterEnd)}`
      : undefined;
  const counterRange =
    activeResult && verdict && verdict.counterEnd !== null
      ? fmtRange(activeResult.askEvent.start, verdict.counterEnd)
      : undefined;

  // Fetch /api/explain when verdict is ready
  useEffect(() => {
    if (mode !== "verdict" || !activeResult || !verdict) return;
    let cancelled = false;
    setPack(null);
    setReplyError(false);

    apiExplain({
      kind: verdict.kind,
      baseEnd: verdict.baseEnd,
      fullEnd: verdict.fullEnd,
      projectedEnd: verdict.projectedEnd,
      nextDayStart: verdict.nextDayStart,
      requester: activeResult.parsed.requester || "them",
      relationship: activeResult.parsed.relationship || "friend",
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
  }, [mode, activeResult, verdict, counterSlot24, retryExplainCount]);

  // Speak verdict automatically when verdict lands
  const naturalSpeech = useMemo(() => {
    if (!activeResult || !verdict) return "";
    return buildNaturalVerdictSpeech(verdict, activeResult.parsed, activeResult.askEvent);
  }, [activeResult, verdict]);

  useEffect(() => {
    if (mode !== "verdict" || !naturalSpeech || !blobyTalks) return;
    setVerdictWav(null);
    const cancel = speakAuto(naturalSpeech, {
      onLoadingChange: setVerdictAudioLoading,
      onSpeakingChange: setBlobSpeaking,
      onReadyBlob: setVerdictWav,
      queueOnGestureIfBlocked: false,
    });
    cleanupSpeechRef.current = cancel;
    return () => {
      cancel();
    };
  }, [mode, naturalSpeech, blobyTalks]);

  const showResult = (parsed: ParsedRequest, askEvent: CalEvent, source: InputSource) => {
    window.scrollTo(0, 0);
    setClarifyParsed(null);
    setTone(defaultTone(parsed.relationship));
    setCopied(false);
    setShowMaths(false);
    setActiveResult({ parsed, askEvent, source, reactionId: Date.now() });
    setMode("verdict");
  };

  const submitAsk = async (payload: PendingPayload) => {
    setMicNote(null);
    setPokeBubble(null);
    setPokeFace(undefined);
    setLastPayload(payload);
    setThinkingAudio(payload.source === "audio");
    setMode("thinking");
    setAttachOpen(false);
    stopSpeaking();
    setBlobSpeaking(false);

    try {
      const result = await apiRead({
        images: payload.images,
        audio: payload.audio,
        text: payload.text,
        today: weekDays[0]?.iso,
        weekday: weekDays[0]?.weekday,
      });
      const calEv = toCalEvent(result);
      if (calEv) {
        showResult(result, calEv, payload.source);
        return;
      }
      setClarifyParsed({ parsed: result, source: payload.source });
      setMode("compose");
    } catch {
      setMode("napping");
    }
  };

  const handleTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = textInput.trim();
    if (!clean) return;
    reprimeAudioForLoudspeaker();
    setTextInput("");
    submitAsk({ text: clean, source: "read" });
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
    setBlobSpeaking(false);
    setMicNote(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      pressingRef.current = false;
      setMicNote("Mic not supported here; tap + to upload a voice note");
      return;
    }

    try {
      setAutoAudioSession();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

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
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || "audio/mp4";
        const recordedBlob = new window.Blob(chunksRef.current, { type: mimeType });
        cleanupMicStream();
        setRecording(false);

        if (recordedBlob.size < 400) {
          setMicNote("Hold a little longer to record");
          return;
        }
        try {
          const data = await blobToBase64(recordedBlob);
          reprimeAudioForLoudspeaker();
          submitAsk({
            audio: { mimeType: mimeType.split(";")[0], data },
            source: "audio",
          });
        } catch {
          setMicNote("Couldn't save recording");
        }
      };

      recorder.start();
      setRecording(true);
    } catch {
      pressingRef.current = false;
      cleanupMicStream();
      setMicNote("Mic blocked; tap + to upload a voice note");
    }
  };

  const stopRecording = () => {
    pressingRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const handlePoke = () => {
    if (mode !== "idle" && mode !== "compose") return;
    primeAudioForAsyncPlay();
    const idx = pokeCount % POKE_REACTIONS.length;
    const reaction = POKE_REACTIONS[idx];
    const line = reaction.line(roundedNow);

    setPokeCount((c) => c + 1);
    setPokeId((id) => id + 1);
    setPokeFace(reaction.face);
    setPokeBubble(line);

    if (faceTimerRef.current) window.clearTimeout(faceTimerRef.current);
    faceTimerRef.current = window.setTimeout(() => setPokeFace(undefined), 1800);

    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setPokeBubble(null), 4000);

    if (blobyTalks) {
      cleanupSpeechRef.current?.();
      cleanupSpeechRef.current = speakAuto(line, {
        onSpeakingChange: setBlobSpeaking,
        queueOnGestureIfBlocked: false,
      });
    }
  };

  const handleRetryCalendar = () => {
    setCalendarError(null);
    connectGoogleCalendar({
      onLoading: () => setCalendarLoading(true),
      onSuccess: (loaded) => {
        setCalendarLoaded(loaded);
        setCalendarLoading(false);
      },
      onError: () => {
        setCalendarLoading(false);
        setCalendarError("Couldn't reach Google Calendar, using the demo week");
      },
    });
  };

  const handleHearVerdict = () => {
    primeAudioForAsyncPlay();
    if (verdictWav) {
      replayWavBlob(verdictWav, setBlobSpeaking);
      return;
    }
    if (!verdictAudioLoading && naturalSpeech) {
      cleanupSpeechRef.current = speakAuto(naturalSpeech, {
        onLoadingChange: setVerdictAudioLoading,
        onSpeakingChange: setBlobSpeaking,
        onReadyBlob: setVerdictWav,
        queueOnGestureIfBlocked: false,
      });
    }
  };

  const handleCopy = async () => {
    const activeReply = pack ? pack[tone] : "";
    if (!activeReply) return;
    try {
      await navigator.clipboard.writeText(activeReply);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const returnHome = (openCompose = false) => {
    stopSpeaking();
    setBlobSpeaking(false);
    setActiveResult(null);
    setPack(null);
    setVerdictWav(null);
    setTextInput("");
    setMicNote(null);
    setShowMaths(false);
    window.scrollTo(0, 0);
    setMode(openCompose ? "compose" : "idle");
  };

  // Visual energy & face for our ONE living Bloby
  const isVerdict = mode === "verdict" && Boolean(activeResult && verdict);
  const displayEnergy = isVerdict && verdict ? verdict.projectedEnd : nowLevel;
  const displayBand = band(displayEnergy);

  let blobFace: BlobFace | undefined = pokeFace;
  if (calendarLoading || mode === "thinking") blobFace = "okay";
  else if (mode === "napping") blobFace = "napping";
  else if (recording) blobFace = "thinking";
  else if (isVerdict) blobFace = undefined;

  // Verdict derived strings
  const verdictMeta = verdict ? VERDICT_META[verdict.kind] : null;
  const bannerLabel = verdictMeta?.label ?? "";

  const dateMeta = activeResult ? parseDateMeta(activeResult.askEvent.date) : null;
  const topDateLine =
    activeResult && dateMeta
      ? `${dateMeta.shortLabel}, ${fmtRange(activeResult.askEvent.start, activeResult.askEvent.end)}`
      : "";

  const barLevel = verdict
    ? Math.max(0, Math.min(100, verdict.kind === "decline" ? verdict.fullEnd : verdict.projectedEnd))
    : 0;
  const barBand = band(barLevel);

  let plainLine = "You'll still have energy left";
  if (verdict) {
    if (verdict.kind === "swap" && verdict.drop) {
      plainLine = `You'll be ok if you skip ${verdict.drop.title}`;
    } else if (verdict.kind === "counter" && counterRange) {
      plainLine = `A shorter slot keeps you ok: ${counterRange}`;
    } else if (verdict.kind === "decline") {
      plainLine =
        verdict.clashes.length > 0
          ? `Clashes with ${verdict.clashes[0].title}`
          : "This would drain you flat";
    }
  }

  const weightPhrase = activeResult
    ? activeResult.askEvent.intensity > 1.04
      ? `${activeResult.askEvent.intensity.toFixed(1)}x heavier`
      : activeResult.askEvent.intensity < 0.96
      ? `${activeResult.askEvent.intensity.toFixed(1)}x lighter`
      : "normal weight"
    : "normal weight";

  const cleanEffort = activeResult?.parsed.effortNote
    ? activeResult.parsed.effortNote.trim().toLowerCase()
    : "";

  return (
    <main
      className={isVerdict ? "home-shell is-verdict" : "home-shell"}
      style={{ "--mood-glow": MOOD_GLOW[displayBand] } as CSSProperties}
    >
      {!calendarName && <span className="demo-pill">Demo week</span>}
      <button
        type="button"
        className="icon-btn home-gear"
        onClick={onOpenSettings}
        aria-label="open settings"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      {calendarError && (
        <div className="home-toast" role="status">
          <span>{calendarError}</span>
          <button type="button" className="toast-dismiss" onClick={handleRetryCalendar}>
            Try again
          </button>
        </div>
      )}

      <div className={isVerdict ? "home-center is-verdict" : "home-center"}>
        <div className={isVerdict ? "home-blob-stage is-compact" : "home-blob-stage"}>
          {!isVerdict && pokeBubble && mode !== "thinking" && mode !== "napping" && (
            <p className="home-poke-bubble" role="status">
              {pokeBubble}
            </p>
          )}
          <Blob
            energy={displayEnergy}
            face={blobFace}
            reaction={isVerdict && verdict ? verdict.kind : undefined}
            reactionId={activeResult?.reactionId}
            talking={blobSpeaking}
            pokeId={pokeId}
            onPoke={mode === "idle" || mode === "compose" ? handlePoke : undefined}
            responsive
          />
        </div>

        {/* Calendar loading */}
        {calendarLoading && (
          <p className="state-text" style={{ marginTop: 12 }}>
            Reading your calendar…
          </p>
        )}

        {/* Thinking / listening right under the main Bloby */}
        {!calendarLoading && mode === "thinking" && (
          <div className="verdict-bubble" aria-live="polite" style={{ marginTop: 12 }}>
            <p className="verdict-bubble-text" style={{ paddingTop: 0 }}>
              {thinkingAudio ? "Bloby is listening" : "Bloby is thinking"}
              <span className="loading-dots" aria-hidden="true">
                <span>.</span>
                <span>.</span>
                <span>.</span>
              </span>
            </p>
          </div>
        )}

        {/* Napping right under the main Bloby */}
        {!calendarLoading && mode === "napping" && (
          <div className="stack-12" style={{ width: "100%", marginTop: 12 }}>
            <div className="verdict-bubble" aria-live="polite">
              <p className="verdict-bubble-text" style={{ paddingTop: 0 }}>
                Bloby is napping. Try again?
              </p>
            </div>
            <div className="napping-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => lastPayload && submitAsk(lastPayload)}
              >
                Try again
              </button>
              <button type="button" className="btn-secondary" onClick={() => setMode("compose")}>
                Back
              </button>
            </div>
          </div>
        )}

        {/* Idle & compose battery bar button */}
        {!calendarLoading && (mode === "idle" || mode === "compose") && (
          <button
            type="button"
            className="home-score-btn"
            onClick={onOpenWeek}
            aria-label={`Energy ${roundedNow} percent, ${nowBand}, tap to see this week`}
          >
            <div className="home-battery-row" aria-hidden="true">
              <div className="home-battery-track">
                <div
                  className="home-battery-fill"
                  style={{ width: `${roundedNow}%`, background: barColorForBand(nowBand) }}
                />
                <span className="home-battery-num">{roundedNow}</span>
              </div>
              <span className="home-battery-cap" />
            </div>
            <span className="score-sub">Energy left now · {cap(nowBand)}</span>
            <span className="score-week-cue">
              <span>This week</span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </span>
          </button>
        )}

        {/* Inline Verdict right on the main page! */}
        {isVerdict && activeResult && verdict && verdictMeta && dateMeta && (
          <div className="inline-verdict-stack">
            <div className="verdict-bubble" aria-live="polite">
              <p className="verdict-bubble-text">
                {pack ? cap(pack.reason) : replyError ? "Bloby is napping" : "Thinking of what to say…"}
              </p>
              <button
                type="button"
                className={`bubble-speak-btn${blobSpeaking ? " is-speaking" : ""}`}
                onClick={handleHearVerdict}
                aria-label="hear bloby"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              </button>
            </div>

            <div className="inline-verdict-badge-row">
              <div className="verdict-pill" style={{ background: verdictMeta.color, marginTop: 0 }}>
                <VerdictIcon kind={verdict.kind} />
                <span className="verdict-pill-text">{bannerLabel}</span>
              </div>
              <span className="event-time">{topDateLine}</span>
            </div>

            <section className="hero-card" style={{ width: "100%", padding: "16px" }}>
              <div className="verdict-bar-wrap" style={{ marginTop: 0 }} aria-label={`projected battery ${barBand}`}>
                <span className="verdict-bar-caption">
                  {verdict.kind === "swap"
                    ? `Remaining energy for ${dateMeta.dayShort} after swapping`
                    : verdict.kind === "counter"
                    ? `Remaining energy for ${dateMeta.dayShort} with shorter slot`
                    : verdict.kind === "decline"
                    ? `Remaining energy for ${dateMeta.dayShort} if you said yes`
                    : `Remaining energy for ${dateMeta.dayShort} after this`}
                </span>
                <div className="verdict-bar-track">
                  <div
                    className="verdict-bar-fill"
                    style={{ width: `${barLevel}%`, background: barColorForBand(barBand) }}
                  />
                </div>
                <p className="verdict-plain-line">{plainLine}</p>
              </div>

              <p className="verdict-thinks">
                Bloby thinks: <strong>{cap(label(activeResult.askEvent.type))}</strong>
                {cleanEffort ? `, ${cleanEffort}` : ""}
              </p>

              <button
                type="button"
                className="maths-toggle"
                onClick={() => setShowMaths((v) => !v)}
                aria-expanded={showMaths}
              >
                {showMaths ? "Hide the maths" : "See the maths"}
              </button>

              {showMaths && (
                <div className="maths-panel stack-8">
                  <p className="gemini-note">
                    {dateMeta.dayShort} if you say no: <strong>{Math.round(verdict.baseEnd)}%</strong>
                  </p>
                  <p className="gemini-note">
                    Yes + keep everything: <strong>{Math.round(verdict.fullEnd)}%</strong>
                  </p>
                  <p className="gemini-note">
                    With this plan: <strong>{Math.round(verdict.projectedEnd)}%</strong>
                  </p>
                  <p className="gemini-note">
                    {dateMeta.nextDayShort} starts at: <strong>{Math.round(verdict.nextDayStart)}%</strong>
                  </p>
                  <p className="gemini-note">
                    {activeResult.source === "audio" ? "Gemini heard it as:" : "Gemini read it as:"}{" "}
                    <strong>{label(activeResult.askEvent.type)}</strong>, {weightPhrase}
                    {activeResult.parsed.effortNote ? ` (${activeResult.parsed.effortNote})` : ""}
                  </p>
                  {unskippableEvent && (
                    <p className="gemini-note">
                      Staying put: <strong>{unskippableEvent.title}</strong>
                    </p>
                  )}
                  {verdict.clashes.length > 0 && (
                    <p className="gemini-note">
                      Clashes with: <strong>{verdict.clashes.map((c) => c.title).join(", ")}</strong>
                    </p>
                  )}
                  {verdict.alternative === "counter" && counterRange && (
                    <p className="gemini-note">Or offer a shorter slot: {counterRange}</p>
                  )}
                  {verdict.alternative === "swap" && verdict.drop && (
                    <p className="gemini-note">Or skip {verdict.drop.title} instead</p>
                  )}
                </div>
              )}
            </section>

            <section className="section-card" style={{ width: "100%", marginTop: 0 }}>
              <h2 className="section-label">
                {getReplyHeading(activeResult.parsed.requester || "")}
              </h2>

              {!pack && !replyError && (
                <div className="skeleton-stack" aria-label="writing replies">
                  <div className="skeleton-bar" style={{ width: "92%" }} />
                  <div className="skeleton-bar" style={{ width: "76%" }} />
                  <div className="skeleton-bar" style={{ width: "58%" }} />
                </div>
              )}

              {replyError && (
                <div className="stack-12">
                  <p className="reply-placeholder">Bloby is napping, couldn't write replies</p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setRetryExplainCount((c) => c + 1)}
                  >
                    Try again
                  </button>
                </div>
              )}

              {pack && (
                <div className="reply-fade stack-12">
                  <div className="tone-tabs" role="tablist" aria-label="Reply tone">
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
                        {cap(t)}
                      </button>
                    ))}
                  </div>

                  <div className="reply-box">{pack[tone]}</div>

                  <button type="button" className="btn-primary copy-btn" onClick={handleCopy}>
                    {copied ? (
                      <>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="9" y="9" width="13" height="13" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                        <span>Copy reply</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>

            <div className="verdict-footer-row">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => returnHome(false)}
              >
                Done
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => returnHome(true)}
              >
                Ask another
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom morphing dock: idle "ask bloby" button morphs into text box + hold-to-record + "+" more */}
      {mode === "idle" && (
        <button
          type="button"
          className="home-ask-btn"
          onClick={() => {
            primeAudioForAsyncPlay();
            setMode("compose");
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          Ask Bloby
        </button>
      )}

      {mode === "compose" && (
        <div className="morph-dock" role="region" aria-label="Ask Bloby composer">
          {micNote && <p className="dock-note">{micNote}</p>}

          <form className="dock-input-row" onSubmit={handleTextSubmit}>
            <input
              type="text"
              className="dock-text-input"
              placeholder="Or type what they asked..."
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              aria-label="Type what they asked"
            />
            {textInput.trim().length > 0 && (
              <button type="submit" className="dock-send-btn" aria-label="Check">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            )}
          </form>

          <div className="dock-action-row">
            <button
              type="button"
              className="dock-circle-btn"
              onClick={() => setAttachOpen(true)}
              aria-label="Upload screenshot or voice note"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>

            <button
              type="button"
              className={`dock-mic-btn${recording ? " is-recording" : ""}`}
              onPointerDown={startRecording}
              onPointerUp={stopRecording}
              onPointerCancel={stopRecording}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0" />
                <line x1="12" y1="17" x2="12" y2="22" />
              </svg>
              <span>{recording ? "Recording... release to send" : "Hold to record"}</span>
            </button>

            <button
              type="button"
              className="dock-circle-btn"
              onClick={() => {
                setTextInput("");
                setMicNote(null);
                setMode("idle");
              }}
              aria-label="close composer"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {attachOpen && (
        <AttachSheet
          onClose={() => setAttachOpen(false)}
          onSubmit={({ images, audio }) => {
            submitAsk({
              images,
              audio,
              source: audio ? "audio" : "read",
            });
          }}
        />
      )}

      {clarifyParsed && (
        <ClarifySheet
          parsed={clarifyParsed.parsed}
          onClose={() => setClarifyParsed(null)}
          onConfirm={(updated, ev) => showResult(updated, ev, clarifyParsed.source)}
        />
      )}
    </main>
  );
}
