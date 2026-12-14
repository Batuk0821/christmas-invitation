/** Celebration start in Ulaanbaatar (UTC+08:00). */
export const EVENT_DATE_ISO = '2026-12-20T18:00:00+08:00';
export const EVENT_TIMESTAMP = Date.parse(EVENT_DATE_ISO);

/**
 * Preview: `?saliut` plays the countdown's last 10 seconds (`?saliut=30`: the
 * last 30), so the moment it reaches zero, with the greeting and the
 * fireworks, can be seen before the day. The countdown starts once the
 * visitor is through the door (hooks/useRemainingSeconds.js).
 */
export const PREVIEW_PARAM = 'saliut';
export const PREVIEW_SECONDS = 10;
const PREVIEW_MAX_SECONDS = 3600;

/** Seconds the preview counts down from, or null when not previewing. Mirrored in the pre-paint script. */
export function readPreviewSeconds(search) {
  const params = new URLSearchParams(search);
  if (!params.has(PREVIEW_PARAM)) return null;
  const seconds = Number.parseInt(params.get(PREVIEW_PARAM), 10);
  return seconds > 0 ? Math.min(seconds, PREVIEW_MAX_SECONDS) : PREVIEW_SECONDS;
}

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
 * Mirrors readPreviewSeconds/getRemainingSeconds/splitSeconds/formatUnit above.
 */
export function getCountdownPrepaintScript(target) {
  return `(function(){var p=new URLSearchParams(location.search),s=parseInt(p.get('${PREVIEW_PARAM}'),10),r=p.has('${PREVIEW_PARAM}')?(s>0?Math.min(s,${PREVIEW_MAX_SECONDS}):${PREVIEW_SECONDS}):Math.max(0,Math.ceil((${Number(target)}-Date.now())/1e3)),v={days:Math.floor(r/86400),hours:Math.floor(r/3600)%24,minutes:Math.floor(r/60)%60,seconds:r%60};document.querySelectorAll('[data-countdown-unit]').forEach(function(e){e.textContent=String(v[e.getAttribute('data-countdown-unit')]).padStart(2,'0')})})();`;
}
