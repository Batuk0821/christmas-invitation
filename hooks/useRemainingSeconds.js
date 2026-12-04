'use client';

import { useSyncExternalStore } from 'react';
import { getRemainingSeconds } from '@/lib/countdown';

/**
 * One shared clock per target: every countdown on the page (the one seen
 * through the door and the invitation itself) flips on the same tick.
 *
 * Ticks just after each whole second so the display flips in step with the
 * real clock, resyncs when the tab becomes visible again (browsers throttle
 * background timers), and stops ticking once the target has passed.
 */
const clocks = new Map();

function getClock(target) {
  let clock = clocks.get(target);
  if (clock) return clock;

  const listeners = new Set();
  let timeoutId = 0;

  const schedule = () => {
    window.clearTimeout(timeoutId);
    if (getRemainingSeconds(target, Date.now()) === 0) return;
    timeoutId = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 15);
  };
  const tick = () => {
    listeners.forEach((listener) => listener());
    schedule();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') tick();
  };

  clock = {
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
    getSnapshot: () => getRemainingSeconds(target, Date.now()),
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
