/**
 * Door-entry motion model, ported unchanged from the approved design
 * (references/christmas-door/experience.js).
 *
 * Pure projection/timing: the controller supplies measured rectangles; neither
 * viewport queries nor animation scheduling belong here. One clock drives two
 * depth planes: the near façade (scale N) and the distant invitation (scale F).
 */
export const ENTRY_MOTION = Object.freeze({
  duration: 3520,
  handoffAt: 3340,
  reducedDuration: 180,
});

function entryFinite(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function entryDimension(value, fallback = 1) {
  const resolved = entryFinite(value, fallback);
  return Math.min(1e6, Math.max(1, resolved > 0 ? resolved : fallback));
}

function entryCoordinate(value, fallback = 0) {
  return Math.max(-1e6, Math.min(1e6, entryFinite(value, fallback)));
}

function entryProgress(time, start, end) {
  const u = Math.max(0, Math.min(1, (time - start) / (end - start)));
  // Minimum jerk: both velocity and acceleration are zero at either boundary.
  return u * u * u * (10 + u * (-15 + 6 * u));
}

/**
 * @param doorRect   the closed door leaf on screen
 * @param targetRect the destination invitation on screen (measured, not guessed)
 */
export function createEntryProjection(doorRect, targetRect, viewportWidth, viewportHeight) {
  const source = doorRect && typeof doorRect === 'object' ? doorRect : {};
  const target = targetRect && typeof targetRect === 'object' ? targetRect : {};
  const width = entryDimension(viewportWidth);
  const height = entryDimension(viewportHeight);
  const doorWidth = entryDimension(source.width, width);
  const doorHeight = entryDimension(source.height, height);
  const doorLeft = entryCoordinate(source.left, entryCoordinate(source.x));
  const doorTop = entryCoordinate(source.top, entryCoordinate(source.y));

  const portraitRatio = 941 / 1672;
  const defaultTargetHeight = Math.min(height, width / portraitRatio);
  const targetHeight = entryDimension(target.height, defaultTargetHeight);
  const targetWidth = entryDimension(target.width, targetHeight * portraitRatio);
  const targetLeft = entryCoordinate(target.left, entryCoordinate(target.x, (width - targetWidth) / 2));
  const targetTop = entryCoordinate(target.top, entryCoordinate(target.y, (height - targetHeight) / 2));

  return {
    // An already-larger-than-screen rectangle must not reverse the forward
    // camera. Normal measured doorway sizes use the exact coverage ratio.
    nearEnd: Math.max(1, 1.28 * Math.max(width / doorWidth, height / doorHeight)),
    farEnd: targetHeight / doorHeight,
    deltaX: targetLeft + targetWidth / 2 - doorLeft - doorWidth / 2,
    deltaY: targetTop + targetHeight / 2 - doorTop - doorHeight / 2,
  };
}

export function sampleEntryMotion(elapsed, projection) {
  const time = Math.max(
    0,
    Math.min(ENTRY_MOTION.duration, elapsed === Infinity ? ENTRY_MOTION.duration : entryFinite(elapsed)),
  );
  const p = projection && typeof projection === 'object' ? projection : {};
  const nearEnd = Math.min(1e6, Math.max(1, entryFinite(p.nearEnd, 1)));
  const farEnd = Math.min(1e6, Math.max(1e-6, entryFinite(p.farEnd, 1)));
  const travel = entryProgress(time, 650, 3150);
  const alignment = entryProgress(time, 350, 1800);

  // One forward trajectory, two depth planes. The child layer's counter-scale
  // cancels its parent's enlargement, retaining the much slower far projection.
  const projectedScale = (end) => (travel === 1 ? end : 1 / (1 - travel * (1 - 1 / end)));
  const nearScale = projectedScale(nearEnd);
  const farScale = projectedScale(farEnd);

  const angle = time <= 160 ? -0.6 * entryProgress(time, 0, 160) : -0.6 - 83.4 * entryProgress(time, 160, 1450);
  const adaptation = entryProgress(time, 1050, 3150);

  return {
    angle,
    nearScale,
    farScale,
    relativeScale: farScale / nearScale,
    offsetX: entryCoordinate(p.deltaX) * alignment,
    offsetY: entryCoordinate(p.deltaY) * alignment,
    uiOpacity: 1 - entryProgress(time, 0, 320),
    snowOpacity: 1 - entryProgress(time, 1000, 2550),
    lightOpacity: 0.28 * entryProgress(time, 100, 1050) * (1 - entryProgress(time, 2300, 3150)),
    shadowOpacity: 1 - entryProgress(time, 1500, 3150),
    brightness: 0.87 + 0.13 * adaptation,
    saturation: 0.82 + 0.18 * adaptation,
    seamOpacity: 0.38 * entryProgress(time, 0, 130) * (1 - entryProgress(time, 340, 1100)),
    handoffProgress: entryProgress(time, ENTRY_MOTION.handoffAt, ENTRY_MOTION.duration),
    done: time >= ENTRY_MOTION.duration,
  };
}
