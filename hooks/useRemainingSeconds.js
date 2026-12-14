'use client';

import { useSyncExternalStore } from 'react';
import { getRemainingSeconds, readPreviewSeconds } from '@/lib/countdown';

/**
 * One shared clock per target: every countdown on the page (the one seen
 * through the door and the invitation itself) flips on the same tick.
 *
 * Ticks just after each whole second so the display flips in step with the
 * real clock, resyncs when the tab becomes visible again (browsers throttle
 * background timers), and stops ticking once the target has passed.
 */
const clocks = new Map();

/*
 * Preview (`?saliut`, see lib/countdown.js): the countdown shows its last few
 * seconds, held until startCountdownPreview() (the visitor is inside), then
 * runs out in real time.
 */
let preview;
let previewStartedAt = null;

function getPreview() {
  preview ??= { seconds: readPreviewSeconds(window.location.search) };
  return preview.seconds;
}

/** The clock the countdown runs on: the real one, or the preview's. */
function now(target) {
  const seconds = getPreview();
  if (seconds === null) return Date.now();
  const elapsed = previewStartedAt === null ? 0 : Date.now() - previewStartedAt;
  return target - seconds * 1000 + elapsed;
}

/** Starts the preview countdown, if previewing. */
export function startCountdownPreview() {
  if (getPreview() === null || previewStartedAt !== null) return;
  previewStartedAt = Date.now();
  clocks.forEach((clock) => clock.resync());
}

function getClock(target) {
  let clock = clocks.get(target);
  if (clock) return clock;

  const listeners = new Set();
  let timeoutId = 0;

  const schedule = () => {
    window.clearTimeout(timeoutId);
    const time = now(target);
    if (getRemainingSeconds(target, time) === 0) return;
    timeoutId = window.setTimeout(tick, 1000 - (((time % 1000) + 1000) % 1000) + 15);
  };
  const tick = () => {
    listeners.forEach((listener) => listener());
    schedule();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') tick();
  };

  clock = {
    resync: tick,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        schedule();
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          window.clearTimeout(timeoutId);
          document.removeEventListener('visibilitychange', onVisibilityChange);
        }
      };
    },
    // A whole-second number is stable between ticks, as useSyncExternalStore requires.
    getSnapshot: () => getRemainingSeconds(target, now(target)),
  };
  clocks.set(target, clock);
  return clock;
}

const getServerSnapshot = () => null;

/**
 * Whole seconds left until `target` (epoch ms), or `null` during server
 * rendering and hydration (the server cannot know the visitor's clock).
 */
export default function useRemainingSeconds(target) {
  const clock = getClock(target);
  return useSyncExternalStore(clock.subscribe, clock.getSnapshot, getServerSnapshot);
}
