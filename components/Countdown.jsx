'use client';

import { useEffect, useRef } from 'react';
import useRemainingSeconds, { startCountdownPreview } from '@/hooks/useRemainingSeconds';
import { useInvitationEntered } from '@/lib/entranceContext';
import { COUNTDOWN_UNITS, formatUnit, splitSeconds } from '@/lib/countdown';
import styles from './Countdown.module.css';

const PLACEHOLDER = '--';
const TICK_KEYFRAMES = [
  { opacity: 0.7 },
  { opacity: 1 },
];

/** One countdown value, with a short fade on subsequent ticks. */
function Digit({ value, unit }) {
  const ref = useRef(null);
  const previous = useRef(value);

  useEffect(() => {
    const changed = previous.current !== null && previous.current !== value;
    previous.current = value;
    if (!changed || !ref.current?.animate) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ref.current.animate(TICK_KEYFRAMES, { duration: 220, easing: 'ease-out' });
  }, [value]);

  return (
    <span
      ref={ref}
      className={styles.digit}
      data-countdown-unit={unit}
      suppressHydrationWarning
    >
      {value ?? PLACEHOLDER}
    </span>
  );
}

function describe(parts) {
  if (!parts) return 'Баяр хүртэл үлдсэн хугацаа';
  const units = COUNTDOWN_UNITS.map(
    ({ key, label }) => `${parts[key]} ${label.toLocaleLowerCase('mn')}`,
  ).join(', ');
  return `Баяр хүртэл ${units} үлдлээ.`;
}

/**
 * Live countdown over the invitation artwork. The visual layer is hidden
 * from assistive technology and a text timer carries the same
 * information, unless the whole countdown is `decorative`.
 */
export default function Countdown({ target, decorative = false }) {
  const remaining = useRemainingSeconds(target);
  const parts = remaining === null ? null : splitSeconds(remaining);
  const entered = useInvitationEntered();

  // A preview (?saliut) counts down from the moment the visitor is inside.
  useEffect(() => {
    if (entered && !decorative) startCountdownPreview();
  }, [entered, decorative]);

  return (
    <>
      <div className={styles.countdown} aria-hidden="true">
        {COUNTDOWN_UNITS.map(({ key, label }) => (
          <div className={styles.tile} key={key}>
            <Digit unit={key} value={parts ? formatUnit(parts[key]) : null} />
            <span className={styles.label}>{label}</span>
          </div>
        ))}
      </div>
      {!decorative && (
        <p className="sr-only" role="timer">
          {describe(parts)}
        </p>
      )}
    </>
  );
}
