import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { BlobFace, EnergyBand } from "../types";
import { installAudioUnlock, primeAudioForAsyncPlay, speakAuto } from "../audio";
import { connectGoogleCalendar } from "../calendar/google";
import { band } from "../engine/energy";
import { useStore } from "../store";
import Blob from "./Blob";

interface HomeProps {
  onOpenSettings: () => void;
  onOpenAsk: () => void;
  onOpenWeek?: () => void;
}

const POKE_REACTIONS: Array<{ face: BlobFace; line: (energy: number) => string }> = [
  {
    face: "accept",
    line: () => "hehe! eh ticklish lah!",
  },
  {
    face: "counter",
    line: () => "yo, poke me for what? got someone asking for a favour ah?",
  },
  {
    face: "swap",
    line: () => "oi, gentle lah, i'm a soft blob!",
  },
  {
    face: "full",
    line: (energy) =>
      energy >= 60
        ? "your battery is still good, don't waste it poking me!"
        : "eh battery getting low already, let me rest lah!",
  },
  {
    face: "decline",
    line: () => "okay okay, too many pokes, sunglasses on.",
  },
];

let greetedThisLoad = false;

const MOOD_GLOW: Record<EnergyBand, string> = {
  empty: "#ffd6c4",
  low: "#ffd6c4",
  okay: "#ffe9c7",
  good: "#d7f2e6",
  full: "#d7f2e6",
};

export default function Home({ onOpenSettings, onOpenAsk, onOpenWeek }: HomeProps) {
  const {
    blobyTalks,
    calendarName,
    calendarLoading,
    calendarError,
    setCalendarLoaded,
    setCalendarLoading,
    setCalendarError,
    levelNow,
  } = useStore();

  const [blobSpeaking, setBlobSpeaking] = useState(false);
  const [pokeCount, setPokeCount] = useState(0);
  const [pokeId, setPokeId] = useState(0);
  const [pokeFace, setPokeFace] = useState<BlobFace | undefined>(undefined);
  const [speechBubble, setSpeechBubble] = useState<string | null>(null);

  const cleanupSpeechRef = useRef<(() => void) | null>(null);
  const faceTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  const nowLevel = levelNow();
  const roundedNow = Math.round(nowLevel);
  const nowBand = band(nowLevel);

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

  const handlePoke = () => {
    primeAudioForAsyncPlay();
    const idx = pokeCount % POKE_REACTIONS.length;
    const reaction = POKE_REACTIONS[idx];
    const line = reaction.line(roundedNow);

    setPokeCount((c) => c + 1);
    setPokeId((id) => id + 1);
    setPokeFace(reaction.face);
    setSpeechBubble(line);

    if (faceTimerRef.current) window.clearTimeout(faceTimerRef.current);
    faceTimerRef.current = window.setTimeout(() => setPokeFace(undefined), 1800);

    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setSpeechBubble(null), 4000);

    if (blobyTalks) {
      cleanupSpeechRef.current?.();
      cleanupSpeechRef.current = speakAuto(line, {
        onSpeakingChange: setBlobSpeaking,
        queueOnGestureIfBlocked: false,
      });
    }
  };

  useEffect(() => {
    if (!calendarError) return;
    const timer = window.setTimeout(() => setCalendarError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [calendarError, setCalendarError]);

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
        setCalendarError("couldn't reach google calendar, using the demo week");
      },
    });
  };

  const handleOpenWeek = () => {
    onOpenWeek?.();
  };

  return (
    <main
      className="home-shell"
      style={{ "--mood-glow": MOOD_GLOW[nowBand] } as CSSProperties}
    >
      {!calendarName && <span className="demo-pill">demo week</span>}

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
          <button
            type="button"
            className="toast-dismiss"
            onClick={handleRetryCalendar}
          >
            try again
          </button>
        </div>
      )}

      {calendarLoading ? (
        <div className="home-center">
          <Blob energy={nowLevel} face="thinking" responsive />
          <p className="state-text">reading your calendar…</p>
        </div>
      ) : (
        <div className="home-center">
          <div className="home-blob-stage">
            {speechBubble && (
              <p className="home-poke-bubble" role="status">
                {speechBubble}
              </p>
            )}
            <Blob
              energy={nowLevel}
              face={pokeFace}
              talking={blobSpeaking}
              pokeId={pokeId}
              onPoke={handlePoke}
              responsive
            />
          </div>

          <button
            type="button"
            className="home-score-btn"
            onClick={handleOpenWeek}
            aria-label="see this week"
          >
            <span className="energy-number">{roundedNow}</span>
            <span className="score-sub">left now · {nowBand}</span>
            <span className="score-week-cue">
              <span>this week</span>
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
        </div>
      )}

      <button type="button" className="home-ask-btn" onClick={onOpenAsk}>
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
        ask bloby
      </button>
    </main>
  );
}
