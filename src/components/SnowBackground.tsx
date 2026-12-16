"use client";

import type { CSSProperties } from "react";

interface SnowFlakeSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  fallDurSec: number;
  fallDelaySec: number;
  swayDurSec: number;
  swayDelaySec: number;
  swayClass: "jk-sway-sm" | "jk-sway-md" | "jk-sway-lg";
  opacity: number;
  variant: "white" | "ice" | "crystal";
}

// Deterministic pseudo-random generator (SSR & CSR match 100% with zero hydration mismatch)
function seeded(index: number, salt: number): number {
  const x = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const FLAKE_COUNT = 46;

const FLAKES: SnowFlakeSpec[] = Array.from({ length: FLAKE_COUNT }, (_, i) => {
  const layerRoll = seeded(i, 1);
  const layer = layerRoll > 0.82 ? 2 : layerRoll > 0.4 ? 1 : 0;
  const isCrystal = layer === 2 && seeded(i, 2) < 0.55;

  const sizePx =
    layer === 0
      ? +(3.2 + seeded(i, 3) * 2.4).toFixed(1)
      : layer === 1
        ? +(5.5 + seeded(i, 3) * 3.4).toFixed(1)
        : isCrystal
          ? +(13 + seeded(i, 3) * 6).toFixed(1)
          : +(8.5 + seeded(i, 3) * 4.5).toFixed(1);

  const fallDurSec =
    layer === 0
      ? +(16 + seeded(i, 4) * 8).toFixed(2)
      : layer === 1
        ? +(11.5 + seeded(i, 4) * 5.5).toFixed(2)
        : +(8.5 + seeded(i, 4) * 4.5).toFixed(2);

  // Negative animation-delay distributes flakes across the entire screen from frame 0
  const fallDelaySec = +(-seeded(i, 5) * fallDurSec).toFixed(2);
  const swayDurSec = +(3.4 + seeded(i, 6) * 3.6).toFixed(2);
  const swayDelaySec = +(-seeded(i, 7) * swayDurSec).toFixed(2);
  const swayClass: SnowFlakeSpec["swayClass"] =
    layer === 0 ? "jk-sway-sm" : layer === 1 ? "jk-sway-md" : "jk-sway-lg";
  const opacity =
    layer === 0
      ? +(0.34 + seeded(i, 11) * 0.24).toFixed(2)
      : layer === 1
        ? +(0.52 + seeded(i, 11) * 0.28).toFixed(2)
        : +(0.6 + seeded(i, 11) * 0.3).toFixed(2);

  const variant: SnowFlakeSpec["variant"] = isCrystal
    ? "crystal"
    : seeded(i, 12) < 0.38
      ? "ice"
      : "white";

  return {
    id: i,
    leftPct: +(seeded(i, 13) * 100).toFixed(2),
    sizePx,
    fallDurSec,
    fallDelaySec,
    swayDurSec,
    swayDelaySec,
    swayClass,
    opacity,
    variant,
  };
});

export function SnowBackground() {
  return (
    <div className="jk-snow-layer" aria-hidden="true">
      {FLAKES.map((f) => {
        const wrapStyle: CSSProperties = {
          left: `${f.leftPct}%`,
          animationDuration: `${f.fallDurSec}s`,
          animationDelay: `${f.fallDelaySec}s`,
          WebkitAnimationDuration: `${f.fallDurSec}s`,
          WebkitAnimationDelay: `${f.fallDelaySec}s`,
        };

        const flakeStyle: CSSProperties = {
          width: `${f.sizePx}px`,
          height: `${f.sizePx}px`,
          opacity: f.opacity,
          animationDuration: `${f.swayDurSec}s`,
          animationDelay: `${f.swayDelaySec}s`,
          WebkitAnimationDuration: `${f.swayDurSec}s`,
          WebkitAnimationDelay: `${f.swayDelaySec}s`,
        };

        return (
          <span key={f.id} className="jk-snow-wrap" style={wrapStyle}>
            {f.variant === "crystal" ? (
              <span
                className={`jk-snow-flake jk-snow-crystal ${f.swayClass}`}
                style={flakeStyle}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="100%"
                  height="100%"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                >
                  <line x1="12" y1="2" x2="12" y2="22" />
                  <line x1="3.34" y1="7" x2="20.66" y2="17" />
                  <line x1="20.66" y1="7" x2="3.34" y2="17" />
                  <polyline points="9.5,4.5 12,7 14.5,4.5" />
                  <polyline points="9.5,19.5 12,17 14.5,19.5" />
                </svg>
              </span>
            ) : (
              <span
                className={`jk-snow-flake ${f.swayClass} ${
                  f.variant === "ice" ? "jk-snow-dot-ice" : "jk-snow-dot-white"
                }`}
                style={flakeStyle}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
