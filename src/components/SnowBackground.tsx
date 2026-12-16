"use client";

import { useEffect, useRef } from "react";

interface Flake {
  layer: number;
  isCrystal: boolean;
  sprite: HTMLCanvasElement;
  x: number;
  y: number;
  r: number;
  vy: number;
  vxBase: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alphaBase: number;
  twinkleFreq: number;
  rot: number;
  rotSpeed: number;
}

function createSoftFlakeSprite(size: number, tintRgb: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${tintRgb}, 1)`);
  grad.addColorStop(0.4, `rgba(${tintRgb}, 0.72)`);
  grad.addColorStop(0.76, `rgba(${tintRgb}, 0.22)`);
  grad.addColorStop(1, `rgba(${tintRgb}, 0)`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(half, half, half, 0, Math.PI * 2);
  g.fill();
  return c;
}

function createCrystalSprite(size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const half = size / 2;
  const arm = half * 0.78;

  const halo = g.createRadialGradient(half, half, 0, half, half, half);
  halo.addColorStop(0, "rgba(224, 244, 255, 0.5)");
  halo.addColorStop(0.6, "rgba(186, 230, 253, 0.16)");
  halo.addColorStop(1, "rgba(186, 230, 253, 0)");
  g.fillStyle = halo;
  g.beginPath();
  g.arc(half, half, half, 0, Math.PI * 2);
  g.fill();

  g.save();
  g.translate(half, half);
  g.strokeStyle = "rgba(244, 251, 255, 0.94)";
  g.lineWidth = Math.max(1.3, size * 0.045);
  g.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -arm);
    const b1 = -arm * 0.56;
    const bLen = arm * 0.28;
    g.moveTo(0, b1);
    g.lineTo(-bLen * 0.7, b1 - bLen * 0.65);
    g.moveTo(0, b1);
    g.lineTo(bLen * 0.7, b1 - bLen * 0.65);
    g.stroke();
    g.rotate(Math.PI / 3);
  }
  g.restore();
  return c;
}

export function SnowBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const spriteWhite = createSoftFlakeSprite(32, "255, 255, 255");
    const spriteIce = createSoftFlakeSprite(32, "204, 238, 255");
    const spriteCrystal = createCrystalSprite(36);

    const getViewportSize = () => ({
      w: Math.max(
        window.innerWidth || 0,
        document.documentElement?.clientWidth || 0,
        320
      ),
      h: Math.max(
        window.innerHeight || 0,
        document.documentElement?.clientHeight || 0,
        480
      ),
    });

    let { w: width, h: height } = getViewportSize();
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const flakes: Flake[] = [];
    let rafId: number | null = null;
    let lastTs = 0;
    let elapsedSec = 0;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const targetFlakeCount = () => {
      const base = Math.round((width * height) / 21000);
      return Math.max(32, Math.min(68, base));
    };

    const spawnFlake = (randomY: boolean): Flake => {
      const roll = Math.random();
      let layer = 0;
      if (roll > 0.84) layer = 2;
      else if (roll > 0.42) layer = 1;

      const isCrystal = layer === 2 && Math.random() < 0.55;
      const radius =
        layer === 0
          ? 1.4 + Math.random() * 1.2
          : layer === 1
            ? 2.4 + Math.random() * 1.7
            : isCrystal
              ? 4.6 + Math.random() * 3.0
              : 3.6 + Math.random() * 2.4;

      const speedY =
        layer === 0
          ? 12 + Math.random() * 9
          : layer === 1
            ? 18 + Math.random() * 12
            : 24 + Math.random() * 14;

      return {
        layer,
        isCrystal,
        sprite: isCrystal
          ? spriteCrystal
          : Math.random() < 0.35
            ? spriteIce
            : spriteWhite,
        x: Math.random() * (width + 40) - 20,
        y: randomY ? Math.random() * height : -radius * 3 - Math.random() * 40,
        r: radius,
        vy: speedY,
        vxBase: (Math.random() - 0.45) * (layer === 0 ? 6 : 10),
        swayAmp:
          (layer === 0 ? 8 : layer === 1 ? 14 : 20) *
          (0.6 + Math.random() * 0.7),
        swayFreq: 0.35 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        alphaBase:
          layer === 0
            ? 0.32 + Math.random() * 0.25
            : layer === 1
              ? 0.45 + Math.random() * 0.28
              : 0.42 + Math.random() * 0.3,
        twinkleFreq: 0.5 + Math.random() * 1.1,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.45,
      };
    };

    const resize = () => {
      const vp = getViewportSize();
      width = vp.w;
      height = vp.h;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const desired = targetFlakeCount();
      while (flakes.length < desired) flakes.push(spawnFlake(true));
      if (flakes.length > desired) flakes.length = desired;
    };

    const drawFrame = (dt: number) => {
      elapsedSec += dt;
      ctx.clearRect(0, 0, width, height);

      const globalWind = Math.sin(elapsedSec * 0.16) * 7;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const sway = Math.sin(elapsedSec * f.swayFreq + f.phase) * f.swayAmp;
        f.y += f.vy * dt;
        f.x +=
          (f.vxBase + globalWind * (0.4 + f.layer * 0.3) + sway * 0.32) * dt;
        if (f.isCrystal) f.rot += f.rotSpeed * dt;

        if (f.y > height + f.r * 3) {
          flakes[i] = spawnFlake(false);
          continue;
        }
        if (f.x < -30) f.x = width + 24;
        else if (f.x > width + 30) f.x = -24;

        const twinkle =
          0.84 + 0.16 * Math.sin(elapsedSec * f.twinkleFreq + f.phase);
        const alpha = f.alphaBase * twinkle;
        const size = f.r * 2.5;

        ctx.globalAlpha = alpha;
        if (f.isCrystal) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(f.sprite, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          ctx.drawImage(f.sprite, f.x - size / 2, f.y - size / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
    };

    const loop = (ts: number) => {
      rafId = null;
      if (document.visibilityState === "hidden") return;
      const dt =
        lastTs > 0
          ? Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000))
          : 0.016;
      lastTs = ts;
      drawFrame(dt);
      rafId = requestAnimationFrame(loop);
    };

    const start = () => {
      if (rafId !== null) return;
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    };

    const stop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 120);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") stop();
      else start();
    };

    resize();
    start();

    window.addEventListener("resize", onResize, { passive: true });
    window.visualViewport?.addEventListener("resize", onResize, {
      passive: true,
    });
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stop();
      if (resizeTimer) clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ transform: "translate3d(0, 0, 0)" }}
      className="pointer-events-none fixed inset-0 z-[15] h-full w-full select-none"
    />
  );
}
