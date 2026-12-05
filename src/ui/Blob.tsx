import { useEffect, useId, useState } from "react";
import type { BlobFace, VerdictKind } from "../types";
import { band } from "../engine/energy";

interface BlobProps {
  energy: number;
  face?: BlobFace;
  reaction?: VerdictKind;
  reactionId?: number;
  talking?: boolean;
  pokeId?: number;
  onPoke?: () => void;
  size?: number;
  responsive?: boolean;
}

export default function Blob({
  energy,
  face,
  reaction,
  reactionId,
  talking = false,
  pokeId = 0,
  onPoke,
  size = 220,
  responsive = false,
}: BlobProps) {
  const clipId = useId();
  const [activeReaction, setActiveReaction] = useState<VerdictKind | null>(null);
  const [blinking, setBlinking] = useState(false);
  const [squishing, setSquishing] = useState(false);

  const clamped = Math.max(0, Math.min(100, energy));

  useEffect(() => {
    if (!pokeId) return;
    setSquishing(false);
    const raf = window.requestAnimationFrame(() => setSquishing(true));
    const timer = window.setTimeout(() => setSquishing(false), 460);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [pokeId]);

  useEffect(() => {
    if (!reaction || reactionId === undefined) return;
    setActiveReaction(reaction);
    const timer = window.setTimeout(() => setActiveReaction(null), 1500);
    return () => window.clearTimeout(timer);
  }, [reaction, reactionId]);

  useEffect(() => {
    let blinkTimeout: number | undefined;
    let openTimeout: number | undefined;

    const schedule = () => {
      const delay = 3000 + Math.random() * 2000;
      blinkTimeout = window.setTimeout(() => {
        setBlinking(true);
        openTimeout = window.setTimeout(() => {
          setBlinking(false);
          schedule();
        }, 140);
      }, delay);
    };

    schedule();
    return () => {
      if (blinkTimeout) window.clearTimeout(blinkTimeout);
      if (openTimeout) window.clearTimeout(openTimeout);
    };
  }, []);

  const currentFace: BlobFace = face ?? activeReaction ?? band(clamped);

  const scaleY = 0.45 + 0.55 * Math.pow(clamped / 100, 0.8);
  const scaleX = Math.min(1.55, 1 / scaleY);

  const rx = 56 * scaleX;
  const ry = 52 * scaleY;
  const baseY = 166;
  const cy = baseY - ry;
  const cx = 110;

  const isHopping = currentFace === "accept";
  const showSparkles = currentFace === "full" || currentFace === "accept";
  const showSweat = currentFace === "low" || currentFace === "counter";
  const showZzz = currentFace === "empty" || currentFace === "napping";
  const showQuestion = currentFace === "thinking" || currentFace === "swap";
  const showGlasses = currentFace === "decline";

  const eyesClosed =
    blinking &&
    currentFace !== "empty" &&
    currentFace !== "napping" &&
    currentFace !== "accept" &&
    currentFace !== "decline";

  const eyeY = cy - ry * 0.08;
  const eyeSpread = Math.min(24, rx * 0.36);
  const mouthY = cy + ry * 0.28;

  const bodyAnimClass = isHopping
    ? "blob-hop"
    : squishing
    ? "blob-squish"
    : talking
    ? "blob-talk"
    : "blob-breathe";

  const svgEl = (
    <svg
      className={responsive ? "blob-svg-responsive" : undefined}
      width={responsive ? undefined : size}
      height={responsive ? undefined : Math.round(size * 0.86)}
      viewBox="0 0 220 190"
      role="img"
      aria-label={`Bloby, ${currentFace}, battery ${Math.round(clamped)} percent`}
    >
      <defs>
        <clipPath id={clipId}>
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} />
        </clipPath>
      </defs>

      {/* Ground shadow */}
      <ellipse cx={cx} cy={170} rx={rx * 0.86} ry={8} fill="rgba(43, 34, 51, 0.12)" />

      <g className={bodyAnimClass}>
          {/* Little arms */}
          <path
            d={`M ${cx - rx + 4} ${cy + ry * 0.25} Q ${cx - rx - 10} ${cy + ry * 0.48} ${cx - rx + 2} ${cy + ry * 0.55}`}
            fill="var(--mascot-body)"
            stroke="var(--mascot-edge)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d={`M ${cx + rx - 4} ${cy + ry * 0.25} Q ${cx + rx + 10} ${cy + ry * 0.48} ${cx + rx - 2} ${cy + ry * 0.55}`}
            fill="var(--mascot-body)"
            stroke="var(--mascot-edge)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Main body */}
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="var(--mascot-body)" />

          {/* Shade crescent */}
          <ellipse
            cx={cx}
            cy={cy + ry * 0.24}
            rx={rx * 1.04}
            ry={ry * 0.92}
            fill="var(--mascot-shade)"
            opacity="0.45"
            clipPath={`url(#${clipId})`}
          />

          {/* Specular highlight */}
          <ellipse
            cx={cx - rx * 0.36}
            cy={cy - ry * 0.42}
            rx={Math.max(8, rx * 0.18)}
            ry={Math.max(5, ry * 0.12)}
            transform={`rotate(-22 ${cx - rx * 0.36} ${cy - ry * 0.42})`}
            fill="var(--mascot-eye-white)"
            opacity="0.45"
          />

          {/* Cheeks */}
          <ellipse
            cx={cx - eyeSpread - 10}
            cy={eyeY + 12}
            rx={7}
            ry={4.5}
            fill="var(--mascot-blush)"
            opacity="0.7"
          />
          <ellipse
            cx={cx + eyeSpread + 10}
            cy={eyeY + 12}
            rx={7}
            ry={4.5}
            fill="var(--mascot-blush)"
            opacity="0.7"
          />

          {/* Eyes */}
          {currentFace === "accept" ? (
            <g stroke="var(--mascot-ink)" strokeWidth="3.2" fill="none" strokeLinecap="round">
              <path d={`M ${cx - eyeSpread - 7} ${eyeY + 2} Q ${cx - eyeSpread} ${eyeY - 8} ${cx - eyeSpread + 7} ${eyeY + 2}`} />
              <path d={`M ${cx + eyeSpread - 7} ${eyeY + 2} Q ${cx + eyeSpread} ${eyeY - 8} ${cx + eyeSpread + 7} ${eyeY + 2}`} />
            </g>
          ) : currentFace === "empty" || currentFace === "napping" || eyesClosed ? (
            <g stroke="var(--mascot-ink)" strokeWidth="3" fill="none" strokeLinecap="round">
              <path d={`M ${cx - eyeSpread - 7} ${eyeY} Q ${cx - eyeSpread} ${eyeY + 6} ${cx - eyeSpread + 7} ${eyeY}`} />
              <path d={`M ${cx + eyeSpread - 7} ${eyeY} Q ${cx + eyeSpread} ${eyeY + 6} ${cx + eyeSpread + 7} ${eyeY}`} />
            </g>
          ) : currentFace === "counter" ? (
            <g>
              {/* Left wink */}
              <path
                d={`M ${cx - eyeSpread - 7} ${eyeY} Q ${cx - eyeSpread} ${eyeY + 5} ${cx - eyeSpread + 7} ${eyeY}`}
                stroke="var(--mascot-ink)"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
              />
              {/* Right cheeky eye */}
              <circle cx={cx + eyeSpread} cy={eyeY} r={7} fill="var(--mascot-eye-white)" />
              <circle cx={cx + eyeSpread + 2} cy={eyeY} r={4.5} fill="var(--mascot-ink)" />
              <circle cx={cx + eyeSpread + 3.5} cy={eyeY - 2} r={1.6} fill="var(--mascot-eye-white)" />
              <path
                d={`M ${cx + eyeSpread - 8} ${eyeY - 4} L ${cx + eyeSpread + 8} ${eyeY - 6}`}
                stroke="var(--mascot-edge)"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          ) : (
            <g>
              {/* Left eye */}
              <circle cx={cx - eyeSpread} cy={eyeY} r={8.5} fill="var(--mascot-eye-white)" />
              <circle
                cx={cx - eyeSpread + (currentFace === "thinking" || currentFace === "swap" ? 2.5 : 0)}
                cy={eyeY + (currentFace === "thinking" || currentFace === "swap" ? -2 : 0)}
                r={5.2}
                fill="var(--mascot-ink)"
              />
              <circle
                cx={cx - eyeSpread + (currentFace === "thinking" || currentFace === "swap" ? 4 : 2)}
                cy={eyeY - 2.5}
                r={2}
                fill="var(--mascot-eye-white)"
              />
              {/* Right eye */}
              <circle cx={cx + eyeSpread} cy={eyeY} r={8.5} fill="var(--mascot-eye-white)" />
              <circle
                cx={cx + eyeSpread + (currentFace === "thinking" || currentFace === "swap" ? 2.5 : 0)}
                cy={eyeY + (currentFace === "thinking" || currentFace === "swap" ? -2 : 0)}
                r={5.2}
                fill="var(--mascot-ink)"
              />
              <circle
                cx={cx + eyeSpread + (currentFace === "thinking" || currentFace === "swap" ? 4 : 2)}
                cy={eyeY - 2.5}
                r={2}
                fill="var(--mascot-eye-white)"
              />

              {/* Half lids for okay */}
              {currentFace === "okay" && (
                <g fill="var(--mascot-body)" stroke="var(--mascot-edge)" strokeWidth="1.5">
                  <path d={`M ${cx - eyeSpread - 9} ${eyeY - 2} L ${cx - eyeSpread + 9} ${eyeY - 2} A 9 9 0 0 0 ${cx - eyeSpread - 9} ${eyeY - 2} Z`} />
                  <path d={`M ${cx + eyeSpread - 9} ${eyeY - 2} L ${cx + eyeSpread + 9} ${eyeY - 2} A 9 9 0 0 0 ${cx + eyeSpread - 9} ${eyeY - 2} Z`} />
                </g>
              )}

              {/* Droopy lids for low */}
              {currentFace === "low" && (
                <g fill="var(--mascot-body)" stroke="var(--mascot-edge)" strokeWidth="1.5">
                  <path d={`M ${cx - eyeSpread - 9} ${eyeY + 1} L ${cx - eyeSpread + 9} ${eyeY - 4} L ${cx - eyeSpread + 9} ${eyeY - 10} L ${cx - eyeSpread - 9} ${eyeY - 10} Z`} />
                  <path d={`M ${cx + eyeSpread - 9} ${eyeY - 4} L ${cx + eyeSpread + 9} ${eyeY + 1} L ${cx + eyeSpread + 9} ${eyeY - 10} L ${cx + eyeSpread - 9} ${eyeY - 10} Z`} />
                </g>
              )}
            </g>
          )}

          {/* Brows */}
          {(currentFace === "low" || currentFace === "empty" || currentFace === "napping") && (
            <g stroke="var(--mascot-ink)" strokeWidth="2.8" strokeLinecap="round">
              <line x1={cx - eyeSpread - 8} y1={eyeY - 10} x2={cx - eyeSpread + 5} y2={eyeY - 14} />
              <line x1={cx + eyeSpread - 5} y1={eyeY - 14} x2={cx + eyeSpread + 8} y2={eyeY - 10} />
            </g>
          )}

          {(currentFace === "thinking" || currentFace === "swap") && (
            <g stroke="var(--mascot-ink)" strokeWidth="2.8" strokeLinecap="round">
              <line x1={cx - eyeSpread - 7} y1={eyeY - 13} x2={cx - eyeSpread + 7} y2={eyeY - 11} />
              <path d={`M ${cx + eyeSpread - 7} ${eyeY - 15} Q ${cx + eyeSpread} ${eyeY - 20} ${cx + eyeSpread + 7} ${eyeY - 14}`} fill="none" />
            </g>
          )}

          {showGlasses && (
            <g className="blob-glasses">
              <g stroke="var(--mascot-ink)" strokeWidth="2.8" strokeLinecap="round">
                <line x1={cx - eyeSpread - 7} y1={eyeY - 15} x2={cx - eyeSpread + 6} y2={eyeY - 13} />
                <line x1={cx + eyeSpread - 6} y1={eyeY - 13} x2={cx + eyeSpread + 7} y2={eyeY - 15} />
              </g>
              <rect x={cx - eyeSpread - 12} y={eyeY - 9} width={22} height={17} rx={4} fill="var(--mascot-glasses)" />
              <rect x={cx + eyeSpread - 10} y={eyeY - 9} width={22} height={17} rx={4} fill="var(--mascot-glasses)" />
              <line x1={cx - eyeSpread + 10} y1={eyeY - 2} x2={cx + eyeSpread - 10} y2={eyeY - 2} stroke="var(--mascot-glasses)" strokeWidth="3" />
            </g>
          )}

          {/* Mouth */}
          {talking ? (
            <ellipse
              className="blob-mouth-talk"
              cx={cx}
              cy={mouthY + 2}
              rx={6.5}
              ry={5.5}
              fill="var(--mascot-ink)"
            />
          ) : currentFace === "full" || currentFace === "accept" ? (
            <g>
              <path
                d={`M ${cx - 12} ${mouthY - 2} Q ${cx} ${mouthY + 18} ${cx + 12} ${mouthY - 2} Z`}
                fill="var(--mascot-ink)"
              />
              <ellipse cx={cx} cy={mouthY + 7} rx={6} ry={3.5} fill="var(--mascot-blush)" />
            </g>
          ) : currentFace === "low" || currentFace === "empty" || currentFace === "napping" ? (
            <path
              d={`M ${cx - 9} ${mouthY + 2} Q ${cx - 5} ${mouthY - 3} ${cx} ${mouthY + 2} Q ${cx + 5} ${mouthY - 3} ${cx + 9} ${mouthY + 2}`}
              stroke="var(--mascot-ink)"
              strokeWidth="2.8"
              fill="none"
              strokeLinecap="round"
            />
          ) : currentFace === "thinking" ? (
            <path
              d={`M ${cx - 6} ${mouthY + 2} Q ${cx - 2} ${mouthY - 2} ${cx + 2} ${mouthY + 2} Q ${cx + 6} ${mouthY + 5} ${cx + 8} ${mouthY + 1}`}
              stroke="var(--mascot-ink)"
              strokeWidth="2.8"
              fill="none"
              strokeLinecap="round"
            />
          ) : currentFace === "counter" || currentFace === "swap" ? (
            <path
              d={`M ${cx - 8} ${mouthY + 1} Q ${cx + 2} ${mouthY + 7} ${cx + 10} ${mouthY - 2}`}
              stroke="var(--mascot-ink)"
              strokeWidth="2.8"
              fill="none"
              strokeLinecap="round"
            />
          ) : (
            <path
              d={`M ${cx - 8} ${mouthY} Q ${cx} ${mouthY + 7} ${cx + 8} ${mouthY}`}
              stroke="var(--mascot-ink)"
              strokeWidth="2.8"
              fill="none"
              strokeLinecap="round"
            />
          )}

          {/* Sweat drop */}
          {showSweat && (
            <path
              d={`M ${cx + rx * 0.56} ${cy - ry * 0.65} Q ${cx + rx * 0.56 + 6} ${cy - ry * 0.65 + 11} ${cx + rx * 0.56} ${cy - ry * 0.65 + 14} Q ${cx + rx * 0.56 - 6} ${cy - ry * 0.65 + 11} ${cx + rx * 0.56} ${cy - ry * 0.65} Z`}
              fill="var(--sweat-fill)"
              stroke="var(--sweat-stroke)"
              strokeWidth="1.6"
            />
          )}
        </g>

        {/* External symbols */}
        {showSparkles && (
          <g fill="var(--accent)">
            <path d="M 42 52 L 45 45 L 48 52 L 55 55 L 48 58 L 45 65 L 42 58 L 35 55 Z" />
            <path d="M 170 38 L 172 32 L 174 38 L 180 40 L 174 42 L 172 48 L 170 42 L 164 40 Z" />
            <path d="M 184 56 L 185.5 52 L 187 56 L 191 57.5 L 187 59 L 185.5 63 L 184 59 L 180 57.5 Z" />
          </g>
        )}

        {showZzz && (
          <g fill="var(--energy-empty)" fontFamily="var(--font-rounded)" fontWeight="800">
            <text x="158" y="88" fontSize="22">z</text>
            <text x="174" y="72" fontSize="15" opacity="0.7">z</text>
          </g>
        )}

        {showQuestion && (
          <text
            x="170"
            y="62"
            fill="var(--text)"
            fontFamily="var(--font-rounded)"
            fontWeight="800"
            fontSize="28"
          >
            ?
          </text>
        )}
      </svg>
  );

  if (onPoke) {
    return (
      <button
        type="button"
        className="blob-wrap blob-poke-btn"
        onClick={onPoke}
        aria-label={`Poke Bloby, ${currentFace}, battery ${Math.round(clamped)} percent`}
      >
        {svgEl}
      </button>
    );
  }

  return <div className="blob-wrap">{svgEl}</div>;
}
