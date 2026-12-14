'use client';

import { useEffect, useRef } from 'react';
import useRemainingSeconds from '@/hooks/useRemainingSeconds';
import { useInvitationEntered } from '@/lib/entranceContext';
import { startFireworks } from '@/lib/fireworks';
import styles from './Fireworks.module.css';

/** A moment for the invitation to settle after the walk through the door. */
const START_DELAY = 0.3;

/**
 * Fireworks in the painted sky once the countdown reaches zero: a ~20 s
 * opening show, then a shell every few seconds. They start the moment the
 * countdown runs out, or as soon as a later visitor has come through the door.
 * To preview them, `?saliut` plays the countdown's last seconds (lib/countdown.js).
 * Sits between the artwork and the invitation panel, so falling stars pass
 * behind the panel. Off with "reduce motion".
 */
export default function Fireworks({ target }) {
  const canvasRef = useRef(null);
  const remaining = useRemainingSeconds(target);
  const entered = useInvitationEntered();
  const active = entered && remaining === 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!active || !canvas) return undefined;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stop = null;
    const sync = () => {
      if (reducedMotion.matches) {
        stop?.();
        stop = null;
      } else if (!stop) {
        stop = startFireworks(canvas, {
          horizon: canvas.parentElement?.querySelector('[data-fireworks-horizon]'),
          delay: START_DELAY,
        });
      }
    };

    sync();
    reducedMotion.addEventListener('change', sync);
    return () => {
      reducedMotion.removeEventListener('change', sync);
      stop?.();
    };
  }, [active]);

  return <canvas ref={canvasRef} className={styles.fireworks} aria-hidden="true" />;
}
