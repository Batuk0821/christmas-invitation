'use client';

import { useEffect, useRef } from 'react';
import { useInvitationShowing } from '@/lib/entranceContext';
import { createSnowflakeSprite } from '@/lib/snowflakeSprite';
import styles from './Snowfall.module.css';

/**
 * Snowfall tuning. Radii are CSS px, speeds px/s; `area` is viewport px² per
 * flake. Depth is randomised per flake: distant flakes are small, slow and
 * faint, near ones larger, faster and brighter.
 */
const CONFIG = {
  area: 6500,
  min: 60,
  max: 280,
  radius: [0.5, 2.4],
  speed: [16, 70],
  alpha: [0.35, 0.92],
  sway: [5, 20],
};

const MAX_DPR = 2;
const MAX_FRAME_SECONDS = 0.05;

const lerp = (a, b, t) => a + (b - a) * t;

function createFlake(preset, width, height, anywhere) {
  // Skew depth toward the distance: many small far flakes, few near ones.
  const z = Math.pow(Math.random(), 1.6);
  return {
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -10 - Math.random() * height * 0.2,
    r: lerp(preset.radius[0], preset.radius[1], z),
    vy: lerp(preset.speed[0], preset.speed[1], z) * lerp(0.85, 1.15, Math.random()),
    alpha: lerp(preset.alpha[0], preset.alpha[1], z) * lerp(0.75, 1, Math.random()),
    sway: lerp(preset.sway[0], preset.sway[1], z),
    swayFreq: lerp(0.5, 1.5, Math.random()),
    phase: Math.random() * Math.PI * 2,
    drift: lerp(0.35, 1, z),
  };
}

function targetCount(preset, width, height) {
  const lowPower = (navigator.hardwareConcurrency || 8) <= 4 ? 0.7 : 1;
  const count = Math.round(((width * height) / preset.area) * lowPower);
  return Math.max(preset.min, Math.min(preset.max, count));
}

/** Slow, layered gusts so the whole snowfall breathes rather than moving uniformly. */
function windAt(t) {
  return 7 + 9 * Math.sin(t * 0.07) + 4 * Math.sin(t * 0.23 + 1.3);
}

/**
 * Continuous, non-interactive snowfall over the whole viewport. Starts (and
 * fades in) once the invitation is showing, so it costs nothing behind the door.
 */
export default function Snowfall() {
  const canvasRef = useRef(null);
  const showing = useInvitationShowing();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = showing ? canvas?.getContext('2d') : null;
    if (!ctx) return undefined;

    const sprite = createSnowflakeSprite();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    let width = 0;
    let height = 0;
    let flakes = [];
    let frameId = 0;
    let lastTime = 0;
    let elapsed = 0;

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        ctx.globalAlpha = f.alpha;
        ctx.drawImage(sprite, f.x - f.r * 2, f.y - f.r * 2, f.r * 4, f.r * 4);
      }
      ctx.globalAlpha = 1;
    };

    const resize = () => {
      const nextWidth = window.innerWidth;
      const nextHeight = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

      const pixelWidth = Math.round(nextWidth * dpr);
      const pixelHeight = Math.round(nextHeight * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Keep existing flakes in proportion, then top up or trim to the new density.
      if (width && height) {
        for (const f of flakes) {
          f.x *= nextWidth / width;
          f.y *= nextHeight / height;
        }
      }
      width = nextWidth;
      height = nextHeight;

      const count = targetCount(CONFIG, width, height);
      while (flakes.length < count) flakes.push(createFlake(CONFIG, width, height, true));
      flakes.length = count;

      if (reducedMotion.matches) draw();
    };

    const step = (dt) => {
      elapsed += dt;
      const wind = windAt(elapsed);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += (wind * f.drift + Math.sin(elapsed * f.swayFreq + f.phase) * f.sway) * dt;

        const margin = f.r * 2;
        if (f.y > height + margin) {
          Object.assign(f, createFlake(CONFIG, width, height, false));
        } else if (f.x > width + margin) {
          f.x = -margin;
        } else if (f.x < -margin) {
          f.x = width + margin;
        }
      }
    };

    const frame = (time) => {
      const dt = lastTime ? Math.min((time - lastTime) / 1000, MAX_FRAME_SECONDS) : 0;
      lastTime = time;
      step(dt);
      draw();
      frameId = window.requestAnimationFrame(frame);
    };

    const start = () => {
      window.cancelAnimationFrame(frameId);
      lastTime = 0;
      if (reducedMotion.matches) {
        draw(); // a still, gently snowy frame — no motion
      } else {
        frameId = window.requestAnimationFrame(frame);
      }
    };

    let resizeFrame = 0;
    const onResize = () => {
      window.cancelAnimationFrame(resizeFrame);
      resizeFrame = window.requestAnimationFrame(resize);
    };

    resize();
    start();
    window.addEventListener('resize', onResize);
    reducedMotion.addEventListener('change', start);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.cancelAnimationFrame(resizeFrame);
      window.removeEventListener('resize', onResize);
      reducedMotion.removeEventListener('change', start);
    };
  }, [showing]);

  return (
    <canvas
      ref={canvasRef}
      className={styles.snowfall}
      data-showing={showing ? '' : undefined}
      aria-hidden="true"
    />
  );
}
