/** Celebration start in Ulaanbaatar (UTC+08:00). */
export const EVENT_DATE_ISO = '2026-12-20T18:00:00+08:00';
export const EVENT_TIMESTAMP = Date.parse(EVENT_DATE_ISO);

export const COUNTDOWN_UNITS = [
  { key: 'days', label: 'Өдөр' },
  { key: 'hours', label: 'Цаг' },
  { key: 'minutes', label: 'Минут' },
  { key: 'seconds', label: 'Секунд' },
];

/**
 * Whole seconds left until `target`, clamped at zero. Rounds up so the display
 * reaches 00:00:00:00 exactly at the target instant, not a second early.
 */
export function getRemainingSeconds(target, now) {
  return Math.max(0, Math.ceil((target - now) / 1000));
}

export function splitSeconds(totalSeconds) {
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor(totalSeconds / 3600) % 24,
    minutes: Math.floor(totalSeconds / 60) % 60,
    seconds: totalSeconds % 60,
  };
}

export function formatUnit(value) {
  return String(value).padStart(2, '0');
}

/**
 * Tiny inline script that writes the real digits into the server-rendered
 * countdown before first paint, so visitors never see placeholder digits while
 * JavaScript loads. The Countdown client component takes over after hydration
 * (its digit nodes use suppressHydrationWarning for exactly this hand-off).
 * Mirrors getRemainingSeconds/splitSeconds/formatUnit above.
 */
export function getCountdownPrepaintScript(target) {
  return `(function(){var r=Math.max(0,Math.ceil((${Number(target)}-Date.now())/1e3)),v={days:Math.floor(r/86400),hours:Math.floor(r/3600)%24,minutes:Math.floor(r/60)%60,seconds:r%60};document.querySelectorAll('[data-countdown-unit]').forEach(function(e){e.textContent=String(v[e.getAttribute('data-countdown-unit')]).padStart(2,'0')})})();`;
}
