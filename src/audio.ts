import { apiSpeak } from "./api";

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: "auto" | "playback" | "transient" | "transient-solo" | "ambient" | "play-and-record";
  };
}

// Short silent WAV used once inside a synchronous click/touchend handler to permanently bless sharedAudioEl on iOS Safari
const SILENT_WAV =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

let sharedAudioEl: HTMLAudioElement | null = null;
let audioBlessed = false;
let currentUrl: string | null = null;
let activeToken = 0;
let pendingGesturePlay: (() => void) | null = null;
let listenersInstalled = false;

export function setPlaybackAudioSession(): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as NavigatorWithAudioSession;
  if (nav.audioSession) {
    try {
      // Toggle auto -> playback so iOS WebKit re-applies AVAudioSessionCategoryPlayback (loudspeaker)
      nav.audioSession.type = "auto";
      nav.audioSession.type = "playback";
    } catch {
      // ignore if unsupported
    }
  }
}

export function setAutoAudioSession(): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as NavigatorWithAudioSession;
  if (nav.audioSession) {
    try {
      nav.audioSession.type = "auto";
    } catch {
      // ignore if unsupported
    }
  }
}

export function resetAudioAfterMic(): void {
  setPlaybackAudioSession();
  if (typeof window !== "undefined") {
    window.setTimeout(setPlaybackAudioSession, 120);
    window.setTimeout(setPlaybackAudioSession, 350);
  }
}

function getSharedAudioEl(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = "auto";
    sharedAudioEl.setAttribute("playsinline", "true");
  }
  return sharedAudioEl;
}

/**
 * Call synchronously inside a click or touchend event (e.g. tapping "check").
 * Permanently clears iOS Safari's gesture restriction on sharedAudioEl without using Web Audio
 * (Web Audio / AudioContext triggers iOS WebKit's earpiece call-mode bug after getUserMedia).
 */
export function reprimeAudioForLoudspeaker(): void {
  stopSpeaking();
  sharedAudioEl = null;
  audioBlessed = false;
  primeAudioForAsyncPlay();
}

export function primeAudioForAsyncPlay(): void {
  setPlaybackAudioSession();
  const el = getSharedAudioEl();
  if (!el) return;

  if (pendingGesturePlay) {
    const fn = pendingGesturePlay;
    pendingGesturePlay = null;
    fn();
    return;
  }

  // Do not interrupt if real speech is currently playing
  if (!el.paused && currentUrl) return;

  if (!audioBlessed) {
    audioBlessed = true;
    el.src = SILENT_WAV;
    el.volume = 0.01;
    const p = el.play();
    if (p) {
      p.then(() => {
        if (!currentUrl) {
          el.pause();
        }
        el.volume = 1;
      }).catch(() => {
        audioBlessed = false;
        el.volume = 1;
      });
    }
  }
}

export function installAudioUnlock(): void {
  if (listenersInstalled || typeof window === "undefined") return;
  listenersInstalled = true;

  // Note: iOS Safari only grants media playback blessing on touchend / click / keydown (NOT touchstart/pointerdown)
  window.addEventListener("touchend", primeAudioForAsyncPlay, { passive: true });
  window.addEventListener("click", primeAudioForAsyncPlay, { passive: true });
  window.addEventListener("keydown", primeAudioForAsyncPlay, { passive: true });
}

export function stopSpeaking(): void {
  pendingGesturePlay = null;
  if (sharedAudioEl) {
    sharedAudioEl.onplay = null;
    sharedAudioEl.onended = null;
    sharedAudioEl.onerror = null;
    sharedAudioEl.pause();
  }
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = null;
  }
}

async function playBuffer(
  wavBlob: Blob,
  token: number,
  callbacks: { onStart?: () => void; onEnd?: () => void; queueOnGestureIfBlocked?: boolean }
): Promise<void> {
  if (token !== activeToken) return;
  stopSpeaking();
  setPlaybackAudioSession();

  const el = getSharedAudioEl();
  if (!el) return;

  const url = URL.createObjectURL(wavBlob);
  currentUrl = url;
  el.volume = 1;
  el.src = url;
  el.load();

  el.onplay = () => callbacks.onStart?.();
  el.onended = () => callbacks.onEnd?.();
  el.onerror = () => callbacks.onEnd?.();

  try {
    await el.play();
    audioBlessed = true;
  } catch {
    callbacks.onEnd?.();
    if (callbacks.queueOnGestureIfBlocked && token === activeToken) {
      pendingGesturePlay = () => {
        if (token !== activeToken) return;
        playBuffer(wavBlob, token, {
          onStart: callbacks.onStart,
          onEnd: callbacks.onEnd,
          queueOnGestureIfBlocked: false,
        }).catch(() => {});
      };
    }
  }
}

export interface SpeakCallbacks {
  onLoadingChange?: (loading: boolean) => void;
  onSpeakingChange?: (speaking: boolean) => void;
  onReadyBlob?: (blob: Blob) => void;
  queueOnGestureIfBlocked?: boolean;
}

export function speakAuto(text: string, callbacks: SpeakCallbacks = {}): () => void {
  installAudioUnlock();
  stopSpeaking();

  const token = ++activeToken;
  callbacks.onLoadingChange?.(true);

  apiSpeak(text)
    .then((wavBlob) => {
      if (token !== activeToken) return;
      callbacks.onLoadingChange?.(false);
      callbacks.onReadyBlob?.(wavBlob);
      return playBuffer(wavBlob, token, {
        onStart: () => callbacks.onSpeakingChange?.(true),
        onEnd: () => callbacks.onSpeakingChange?.(false),
        queueOnGestureIfBlocked: callbacks.queueOnGestureIfBlocked,
      });
    })
    .catch(() => {
      if (token !== activeToken) return;
      callbacks.onLoadingChange?.(false);
      callbacks.onSpeakingChange?.(false);
    });

  return () => {
    if (token === activeToken) {
      activeToken++;
      stopSpeaking();
      callbacks.onLoadingChange?.(false);
      callbacks.onSpeakingChange?.(false);
    }
  };
}

export function replayWavBlob(
  wavBlob: Blob,
  onSpeakingChange?: (speaking: boolean) => void
): void {
  installAudioUnlock();
  const token = ++activeToken;
  playBuffer(wavBlob, token, {
    onStart: () => onSpeakingChange?.(true),
    onEnd: () => onSpeakingChange?.(false),
    queueOnGestureIfBlocked: false,
  }).catch(() => {
    onSpeakingChange?.(false);
  });
}

export function cleanForSpeech(raw: string): string {
  return raw
    .replace(/\bw\//gi, "with ")
    .replace(/%/g, " percent")
    .replace(/&/g, " and ")
    .replace(/\s+/g, " ")
    .trim();
}
