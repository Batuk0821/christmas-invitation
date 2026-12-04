'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import { ENTRY_MOTION, createEntryProjection, sampleEntryMotion } from '@/lib/entryMotion';
import {
  clearDoorTextures,
  doorTexturesIntact,
  getLoadedImage,
  loadImage,
  paintDoorTextures,
} from '@/lib/doorTextures';
import { EntranceContext } from '@/lib/entranceContext';
import { createSnowflakeSprite } from '@/lib/snowflakeSprite';
import frameStyles from './InvitationArtwork.module.css';
import styles from './DoorEntrance.module.css';

/** The entrance photograph (references/christmas-door/assets/architecture.png, re-encoded as WebP). */
const DOOR_PHOTO = '/images/door-architecture.webp';
const DESTINATION_ID = 'invitation-destination';
const DOOR_THEME_COLOR = '#101414';
const INVITATION_THEME_COLOR = '#071628';
/*
 * The way back is the entry played in reverse, a little quicker (3.52 s / 1.25
 * ≈ 2.8 s): the camera steps back out of the room through the doorway, the
 * façade comes into view around it and the door swings shut behind. It needs
 * the scene drawn as canvas textures (lib/doorTextures.js): zooming ordinary
 * DOM paint out from ~6× is more than browsers can repaint in time. Without
 * textures the way back is a short dissolve instead.
 */
const RETURN_SPEED = 1.25;
/** Texture resolution cap (device pixels per css pixel). */
const TEXTURE_SCALE_MAX = 2;

/*
 * The door entrance, ported from the approved design (references/christmas-door/
 * experience.js). A small state machine, closed → opening → revealing → entered,
 * driven by one requestAnimationFrame clock that moves the near doorway, the
 * distant invitation, the light and the hand-off together. From the invitation,
 * "Буцах" plays it backwards (returning → closed), see RETURN_SPEED.
 *
 * The destination page is rendered underneath from the start (opaque, inert,
 * hidden from assistive technology). Its real on-screen rectangle is measured
 * before the camera moves, so the view through the door lands exactly on it.
 */

/** Imperative controller for the gate. Returns { cleanup, returnToDoor }. */
function runEntrance({
  gate,
  camera,
  innerView,
  door,
  enter,
  canvas,
  status,
  destination,
  onReveal,
  onEnter,
  onClosed,
}) {
  const body = document.body;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = [door, enter].filter(Boolean);

  let state = 'closed';
  let direction = 1; // 1: entering, -1: returning
  let returnStarted = false;
  let texturesReady = false;
  let texturesStale = false;
  let paintedLayout = '';
  let textureTimer = 0;
  let restoreTimer = 0;
  let retryTimer = 0;
  let retries = 0;
  let finishTimer = 0;
  let travelFrame = 0;
  let travelStarted = 0;
  let travelPausedAt = 0;
  let projection = null;
  let measuredViewport = null;
  let currentPose = null;
  let frame = 0;
  let lastFrame = 0;
  let width = 0;
  let height = 0;
  let particles = [];
  let context = null;
  let snowflake = null;
  let scrollLock = null;

  // A missing/blocked canvas must never prevent the invitation from opening.
  try {
    context = canvas ? canvas.getContext('2d', { alpha: true }) : null;
    if (context) snowflake = createSnowflakeSprite();
  } catch {
    context = null;
  }

  function setState(next) {
    state = next;
    gate.dataset.state = next;
  }

  function clearEntranceTimers() {
    window.clearTimeout(finishTimer);
    window.cancelAnimationFrame(travelFrame);
    finishTimer = travelFrame = 0;
    travelPausedAt = 0;
  }

  function lockScrolling() {
    if (scrollLock) return;
    const root = document.documentElement;
    const properties = ['position', 'top', 'left', 'right', 'width', 'overflow-y'];
    scrollLock = {
      body: properties.map((name) => ({
        name,
        value: body.style.getPropertyValue(name),
        priority: body.style.getPropertyPriority(name),
      })),
      rootOverflow: root.style.getPropertyValue('overflow-y'),
      rootPriority: root.style.getPropertyPriority('overflow-y'),
    };

    // Keep the current scrolled composition while the camera moves. A fixed body
    // also locks touch scrolling on mobile; a fixed pixel width stops a desktop
    // scrollbar disappearing from shifting the photograph.
    const visibleWidth = root.clientWidth;
    body.style.position = 'fixed';
    body.style.top = `${-window.scrollY}px`;
    body.style.left = `${-window.scrollX}px`;
    body.style.right = 'auto';
    body.style.width = `${visibleWidth}px`;
    body.style.overflowY = 'hidden';
    root.style.overflowY = 'hidden';
  }

  function unlockScrolling() {
    if (!scrollLock) return;
    const root = document.documentElement;
    scrollLock.body.forEach(({ name, value, priority }) => {
      if (value) body.style.setProperty(name, value, priority);
      else body.style.removeProperty(name);
    });
    if (scrollLock.rootOverflow) {
      root.style.setProperty('overflow-y', scrollLock.rootOverflow, scrollLock.rootPriority);
    } else {
      root.style.removeProperty('overflow-y');
    }
    scrollLock = null;
    // The invitation starts at its top rather than inheriting a tall entrance's offset.
    window.scrollTo(0, 0);
  }

  /** The room beyond the door is the invitation page's own backdrop, screen-sized. */
  function updateFieldSize() {
    const stage = destination.querySelector('[data-entrance-stage]');
    const stageBox = stage ? stage.getBoundingClientRect() : null;
    gate.style.setProperty('--field-width', `${stageBox ? stageBox.width : window.innerWidth}px`);
    gate.style.setProperty('--field-height', `${stageBox ? stageBox.height : window.innerHeight}px`);
  }

  function measureEntrance() {
    const target = destination.querySelector('[data-entrance-target]');
    if (!target) return null;

    updateFieldSize();
    const leaf = door.getBoundingClientRect();
    const scene = camera.getBoundingClientRect();
    // The destination is laid out (fixed, transparent) underneath the gate, so
    // its real rectangle can be measured instead of guessed from the viewport.
    const targetBox = target.getBoundingClientRect();

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    measuredViewport = { width: viewportWidth, height: viewportHeight };
    const centerX = leaf.left + leaf.width / 2;
    const centerY = leaf.top + leaf.height / 2;
    const measuredProjection = createEntryProjection(leaf, targetBox, viewportWidth, viewportHeight);
    const properties = {
      '--focus-x': `${centerX - scene.left}px`,
      '--focus-y': `${centerY - scene.top}px`,
      // Lay out at the destination size, then fit that layout into the aperture.
      '--portal-fit': 1 / measuredProjection.farEnd,
    };
    Object.entries(properties).forEach(([name, value]) => gate.style.setProperty(name, value));
    return measuredProjection;
  }

  /** `showDestination`: put the opaque invitation under the gate (during the hand-off). */
  function paintEntryPose(pose, showDestination) {
    currentPose = pose;
    const properties = {
      '--door-angle': `${pose.angle.toFixed(5)}deg`,
      '--near-scale': pose.nearScale.toFixed(7),
      '--far-relative-scale': pose.relativeScale.toFixed(7),
      '--field-scale': (1 / pose.nearScale).toFixed(7),
      '--camera-x': `${pose.offsetX.toFixed(5)}px`,
      '--camera-y': `${pose.offsetY.toFixed(5)}px`,
      '--ui-opacity': pose.uiOpacity.toFixed(5),
      '--snow-opacity': pose.snowOpacity.toFixed(5),
      '--leaf-shadow': (Math.min(1, Math.abs(pose.angle) / 84) * 0.76).toFixed(5),
      '--light-opacity': pose.lightOpacity.toFixed(5),
      '--room-shadow': pose.shadowOpacity.toFixed(5),
      '--room-brightness': pose.brightness.toFixed(6),
      '--room-saturation': pose.saturation.toFixed(6),
      '--seam-opacity': pose.seamOpacity.toFixed(5),
      '--handoff-progress': pose.handoffProgress.toFixed(6),
    };
    Object.entries(properties).forEach(([name, value]) => gate.style.setProperty(name, value));
    // An opaque, geometrically matched destination goes UNDER the outgoing room.
    // Fading both layers would cause a luminance dip halfway through.
    destination.style.opacity = showDestination ? '1' : '0';
  }

  const isMoving = () => state === 'opening' || state === 'revealing' || state === 'returning';
  const complete = () => (direction > 0 ? finish() : finishReturn());

  function scheduleTravelFallback() {
    window.clearTimeout(finishTimer);
    const elapsed = Math.max(0, performance.now() - travelStarted);
    const total = direction > 0 ? ENTRY_MOTION.duration : ENTRY_MOTION.duration / RETURN_SPEED;
    // Only a guard for a suspended frame source; the normal hand-off is driven
    // by the same frame time as every visible layer.
    finishTimer = window.setTimeout(
      () => {
        if (!document.hidden && isMoving()) complete();
      },
      Math.max(0, total - elapsed) + 1200,
    );
  }

  function paintTravel(now) {
    travelFrame = 0;
    if (!projection || document.hidden || !isMoving()) return;
    const elapsed = Math.max(0, now - travelStarted);

    if (direction < 0) {
      // The entry, played backwards: out through the doorway, the door shuts.
      const time = Math.max(0, ENTRY_MOTION.duration - elapsed * RETURN_SPEED);
      paintEntryPose(sampleEntryMotion(time, projection), time > ENTRY_MOTION.handoffAt);
      if (time <= 0) finishReturn();
      else travelFrame = window.requestAnimationFrame(paintTravel);
      return;
    }

    const pose = sampleEntryMotion(elapsed, projection);
    if (elapsed >= ENTRY_MOTION.handoffAt && state === 'opening') reveal();
    paintEntryPose(pose, state === 'revealing');
    if (pose.done) finish();
    else travelFrame = window.requestAnimationFrame(paintTravel);
  }

  function pauseTravel() {
    if (!isMoving()) return;
    // The reduced-motion dissolve, and a way back still waiting to start, have
    // no frame trajectory to resume; complete them.
    if (motion.matches || (state === 'returning' && !returnStarted)) {
      complete();
      return;
    }
    if (!projection || travelPausedAt) return;
    travelPausedAt = performance.now();
    window.cancelAnimationFrame(travelFrame);
    window.clearTimeout(finishTimer);
    travelFrame = finishTimer = 0;
  }

  function resumeTravel() {
    if (!travelPausedAt || !projection || !isMoving() || motion.matches) return;
    travelStarted += performance.now() - travelPausedAt;
    travelPausedAt = 0;
    scheduleTravelFallback();
    travelFrame = window.requestAnimationFrame(paintTravel);
  }

  function reveal() {
    if (state === 'entered') return;
    setState('revealing');
    onReveal();
  }

  function finish() {
    if (state === 'entered') return;
    clearEntranceTimers();
    state = 'entered';
    // Keep the invitation opaque until React marks it entered and removes the gate.
    destination.style.opacity = '1';
    stopSnow();
    unlockScrolling();
    if (status) status.textContent = '';
    onEnter();
  }

  function shortReveal() {
    clearEntranceTimers();
    destination.style.opacity = '0';
    destination.getBoundingClientRect();
    reveal();
    gate.style.opacity = '0';
    destination.style.opacity = '1';
    finishTimer = window.setTimeout(finish, ENTRY_MOTION.reducedDuration);
  }

  function openDoor() {
    if (state !== 'closed') return;
    lockScrolling();
    projection = measureEntrance();
    // (Lost textures are caught on becoming visible again, not here: reading
    // pixels back from the GPU at the tap would stall the first frames.)
    if (texturesStale) refreshTextures();
    buttons.forEach((button) => {
      button.disabled = true;
      button.setAttribute('aria-expanded', 'true');
    });
    if (status) status.textContent = 'Хаалга нээгдэж байна.';
    setState('opening');

    direction = 1;
    if (motion.matches) {
      shortReveal();
    } else if (!projection) {
      finish();
    } else {
      paintEntryPose(sampleEntryMotion(0, projection), false);
      travelStarted = performance.now();
      scheduleTravelFallback();
      travelFrame = window.requestAnimationFrame(paintTravel);
    }
  }

  /**
   * Back from the invitation. Called synchronously when the (kept, hidden) gate
   * is shown again, before the next paint; it starts out transparent.
   */
  function returnToDoor() {
    if (state !== 'entered') return;
    // Left over from a reduced-motion entry (shortReveal); it would hide the gate.
    gate.style.removeProperty('opacity');
    lockScrolling();
    // Measure with the camera at rest (a remount may inherit a painted pose).
    paintEntryPose(sampleEntryMotion(0, null), true);
    projection = measureEntrance();
    buttons.forEach((button) => {
      button.disabled = true;
      button.setAttribute('aria-expanded', 'true');
    });
    setState('returning');
    direction = -1;
    returnStarted = false;
    const textured = texturesStale || !texturesReady ? refreshTextures() : true;
    resizeSnow();
    startSnow();

    if (motion.matches || !projection || !textured) {
      // Short dissolve back to the closed door. (A CSS transition would not run
      // reliably on this freshly mounted element.)
      destination.style.opacity = '1';
      gate.animate?.([{ opacity: 0 }, { opacity: 1 }], {
        duration: ENTRY_MOTION.reducedDuration,
        easing: 'ease',
      });
      finishTimer = window.setTimeout(finishReturn, ENTRY_MOTION.reducedDuration);
      return;
    }

    // Start from the entry's final pose: transparent, the view through the door
    // exactly over the invitation. The twinkling lights pick up the same phase.
    syncTwinkles();
    paintEntryPose(sampleEntryMotion(ENTRY_MOTION.duration, projection), true);

    // The pictures inside the doorway come from cache; let them decode (a frame
    // or two, never more than 150 ms) so the first visible frames are complete.
    const pictures = [...gate.querySelectorAll('img')].map((img) => img.decode?.().catch(() => {}));
    Promise.race([Promise.all(pictures), new Promise((resolve) => window.setTimeout(resolve, 150))]).then(() => {
      if (state !== 'returning' || returnStarted) return;
      returnStarted = true;
      travelStarted = performance.now();
      scheduleTravelFallback();
      travelFrame = window.requestAnimationFrame(paintTravel);
    });
  }

  /** Gives the lights seen through the door the phase of the invitation's own. */
  function syncTwinkles() {
    const twinkles = (root) =>
      root.getAnimations?.({ subtree: true }).filter((a) => String(a.animationName || '').includes('twinkle')) ?? [];
    const target = destination.querySelector('[data-entrance-target]');
    if (!target) return;
    const source = twinkles(target);
    const copies = twinkles(innerView);
    copies.forEach((copy, i) => {
      if (source[i]?.currentTime != null) copy.currentTime = source[i].currentTime;
    });
  }

  /* ---------- Canvas textures (lib/doorTextures.js) ---------- */

  const artImage = () => destination.querySelector('[data-entrance-target] img');

  /** What the textures depend on: the scene's size, the room's size and the artwork in use. */
  function textureLayout() {
    const stage = destination.querySelector('[data-entrance-stage]');
    return [
      gate.offsetWidth,
      gate.offsetHeight,
      stage?.offsetWidth,
      stage?.offsetHeight,
      artImage()?.currentSrc,
      window.devicePixelRatio,
    ].join();
  }

  /** Shows the CSS paint until the textures can be drawn again. */
  function dropTextures() {
    clearDoorTextures(gate);
    texturesReady = false;
    paintedLayout = '';
  }

  /**
   * Draws the scene's textures now, if its pictures are loaded. Returns whether
   * the scene is textured for the current layout.
   */
  function renderTextures() {
    updateFieldSize();
    const photo = getLoadedImage(DOOR_PHOTO);
    const art = artImage();
    if (!photo || !art?.complete || !art.naturalWidth) {
      // Textures drawn for another layout would be stretched: show the CSS paint.
      if (texturesStale) dropTextures();
      return texturesReady && !texturesStale;
    }
    texturesReady = paintDoorTextures(gate, {
      photo,
      art,
      scale: Math.min(window.devicePixelRatio || 1, TEXTURE_SCALE_MAX),
    });
    texturesStale = false;
    paintedLayout = texturesReady ? textureLayout() : '';
    scheduleRetry();
    return texturesReady;
  }

  /**
   * A texture that did not take (e.g. Safari drew the large artwork while still
   * decoding it) keeps its CSS paint; try again a few times while at rest.
   */
  function scheduleRetry() {
    window.clearTimeout(retryTimer);
    if (gate.hasAttribute('data-textured')) {
      retries = 0;
      return;
    }
    if (retries >= 3) return;
    retries += 1;
    retryTimer = window.setTimeout(() => {
      if (state === 'closed') renderTextures();
    }, 400 * retries);
  }

  /** Redraws only if the layout changed or the drawing was lost. */
  function refreshTextures() {
    if (texturesReady && paintedLayout === textureLayout() && doorTexturesIntact(gate)) {
      texturesStale = false;
      return true;
    }
    return renderTextures();
  }

  /** After a resize, redraws once the layout has settled (only at rest). */
  function scheduleTextures() {
    texturesStale = true;
    retries = 0;
    window.clearTimeout(textureTimer);
    textureTimer = window.setTimeout(() => {
      if (state === 'closed') refreshTextures();
    }, 200);
  }

  /** The artwork (re)loaded, e.g. for a new orientation: redraw once it is decoded. */
  function onArtLoad() {
    texturesStale = true;
    retries = 0;
    Promise.resolve(artImage()?.decode?.())
      .catch(() => {})
      .then(() => {
        if (state === 'closed' && texturesStale) renderTextures();
      });
  }

  /*
   * Phones can drop canvas memory (GPU context loss, a backgrounded app).
   * A lost texture would leave a blank where the door should be, so the CSS
   * paint comes back at once and the textures are drawn again when possible.
   */
  function onTextureLost() {
    dropTextures();
    texturesStale = true;
  }

  function restoreTextures() {
    window.clearTimeout(restoreTimer);
    retries = 0;
    restoreTimer = window.setTimeout(() => {
      if (state === 'disposed') return;
      if (texturesReady && doorTexturesIntact(gate)) return;
      if (texturesReady) dropTextures();
      texturesStale = true;
      // Inside the invitation the gate is hidden; it is redrawn on the way back.
      if (state !== 'entered') renderTextures();
    }, 60);
  }

  function finishReturn() {
    if (state !== 'returning') return;
    clearEntranceTimers();
    returnStarted = false;
    paintEntryPose(sampleEntryMotion(0, projection), false); // the closed door's resting pose
    destination.style.removeProperty('opacity');
    gate.style.removeProperty('opacity');
    setState('closed');
    direction = 1;
    buttons.forEach((button) => {
      button.disabled = false;
      button.setAttribute('aria-expanded', 'false');
    });
    unlockScrolling();
    door.focus({ preventScroll: true });
    onClosed();
  }

  /* ---------- Snow outside the door ---------- */

  function createParticle(startAnywhere) {
    // Most flakes are distant; brighter flakes in front move and fall faster.
    const depth = Math.random() ** 1.7;
    return {
      depth,
      x: Math.random() * width,
      y: startAnywhere ? Math.random() * height : -12,
      radius: 0.55 + depth * 3.05,
      speed: 23 + depth * 72,
      opacity: 0.32 + depth * 0.34,
      sway: 6 + depth * 13,
      phase: Math.random() * Math.PI * 2,
      frequency: 0.48 + Math.random() * 0.9,
    };
  }

  function resizeSnow() {
    if (!context || !canvas || state === 'entered') return;
    const rect = canvas.getBoundingClientRect();
    const oldWidth = width;
    const oldHeight = height;
    width = Math.max(1, Math.round(rect.width || window.innerWidth));
    height = Math.max(1, Math.round(rect.height || window.innerHeight));
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    // Reallocating the canvas on every toolbar movement would only cost memory.
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    if (oldWidth && oldHeight) {
      particles.forEach((p) => {
        p.x = (p.x / oldWidth) * width;
        p.y = (p.y / oldHeight) * height;
      });
    }
    const count = Math.min(90, Math.max(20, Math.round((width * height) / 11500)));
    while (particles.length < count) particles.push(createParticle(true));
    particles.length = count;
  }

  function paintSnow(now) {
    frame = 0;
    if (!context || motion.matches || document.hidden || state === 'entered') return;
    const elapsed = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
    lastFrame = now;
    context.clearRect(0, 0, width, height);
    const time = now / 1000;
    const wind = 12 + 8 * Math.sin(time * 0.63);
    // Near flakes pass outward as the camera approaches the door.
    const approach = Math.min(0.45, ((currentPose?.nearScale ?? 1) - 1) * 0.16);
    for (const particle of particles) {
      particle.y += particle.speed * elapsed;
      const sway = Math.sin(time * particle.frequency + particle.phase) * particle.sway;
      particle.x += (wind * (0.45 + particle.depth * 0.55) + sway) * elapsed;
      if (particle.y > height + 12) Object.assign(particle, createParticle(false));
      if (particle.x > width + 12) particle.x = -12;
      else if (particle.x < -12) particle.x = width + 12;

      const expansion = 1 + approach * particle.depth;
      const diameter = particle.radius * 4 * expansion;
      const x = width / 2 + (particle.x - width / 2) * expansion;
      const y = height / 2 + (particle.y - height / 2) * expansion;
      context.globalAlpha = particle.opacity;
      context.drawImage(snowflake, x - diameter / 2, y - diameter / 2, diameter, diameter);
    }
    context.globalAlpha = 1;
    frame = window.requestAnimationFrame(paintSnow);
  }

  function stopSnow(clear = false) {
    window.cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    if (clear && context) context.clearRect(0, 0, width, height);
  }

  function startSnow() {
    if (!context || frame || motion.matches || document.hidden || state === 'entered') return;
    if (!width || !height) resizeSnow();
    lastFrame = 0;
    frame = window.requestAnimationFrame(paintSnow);
  }

  /* ---------- Environment changes ---------- */

  function handleViewportChange() {
    if (isMoving()) {
      // A rotated or resized screen has a new optical target: show the
      // invitation laid out for it rather than finishing an outdated path.
      // (Mobile toolbars showing or hiding only change the height slightly.)
      const changedWidth = measuredViewport && window.innerWidth !== measuredViewport.width;
      const changedHeight = measuredViewport && Math.abs(window.innerHeight - measuredViewport.height) > 160;
      if (measuredViewport && !changedWidth && !changedHeight) return;
      complete(); // now entered, or closed after a way back cut short
    }
    if (state === 'entered') {
      texturesStale = true; // redrawn on the way back, when the gate is laid out again
      return;
    }
    resizeSnow();
    scheduleTextures();
  }

  function updateMotionPreference() {
    if (motion.matches) {
      stopSnow(true);
      if (state === 'returning') finishReturn();
      else if (isMoving()) shortReveal();
    } else {
      startSnow();
    }
  }

  function updateVisibility() {
    if (document.hidden) {
      stopSnow();
      pauseTravel();
    } else {
      restoreTextures();
      startSnow();
      resumeTravel();
    }
  }

  function onPageHide() {
    stopSnow();
    pauseTravel();
  }

  function onPageShow(event) {
    if (event.persisted) restoreTextures(); // back from the back/forward cache
    startSnow();
    resumeTravel();
  }

  setState('closed');
  buttons.forEach((button) => {
    button.setAttribute('aria-controls', DESTINATION_ID);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', openDoor);
  });
  window.addEventListener('resize', handleViewportChange, { passive: true });
  window.visualViewport?.addEventListener('resize', handleViewportChange, { passive: true });
  motion.addEventListener('change', updateMotionPreference);
  document.addEventListener('visibilitychange', updateVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);

  // Textures: the invitation art may switch source (orientation) and reload.
  const art = artImage();
  art?.addEventListener('load', onArtLoad);
  const textureCanvases = [...gate.querySelectorAll('canvas[data-texture]')];
  textureCanvases.forEach((texture) => {
    texture.addEventListener('contextlost', onTextureLost);
    texture.addEventListener('contextrestored', restoreTextures);
  });
  loadImage(DOOR_PHOTO)
    .then(() => art?.decode?.())
    .catch(() => {})
    .then(() => {
      if (state === 'closed') renderTextures();
    });

  resizeSnow();
  startSnow();

  function cleanup() {
    state = 'disposed'; // pending callbacks of this controller must do nothing
    clearEntranceTimers();
    window.clearTimeout(textureTimer);
    window.clearTimeout(restoreTimer);
    window.clearTimeout(retryTimer);
    art?.removeEventListener('load', onArtLoad);
    textureCanvases.forEach((texture) => {
      texture.removeEventListener('contextlost', onTextureLost);
      texture.removeEventListener('contextrestored', restoreTextures);
    });
    stopSnow();
    unlockScrolling();
    buttons.forEach((button) => button.removeEventListener('click', openDoor));
    window.removeEventListener('resize', handleViewportChange);
    window.visualViewport?.removeEventListener('resize', handleViewportChange);
    motion.removeEventListener('change', updateMotionPreference);
    document.removeEventListener('visibilitychange', updateVisibility);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
  }

  return { cleanup, returnToDoor };
}

/** A canvas texture standing in for its parent's CSS paint once drawn. */
function Texture({ kind }) {
  return (
    <canvas
      className={kind === 'spill' ? `${styles.texture} ${styles.textureSpill}` : styles.texture}
      data-texture={kind}
      aria-hidden="true"
    />
  );
}

/**
 * The photographed entrance with its title, copy and two ways to open the door.
 * It stays mounted (hidden) while the visitor is inside, keeping its textures,
 * so the way back starts at once. `controllerRef` receives { returnToDoor }.
 */
function Gate({ field, portal, destinationRef, controllerRef, hidden, onReveal, onEnter, onClosed }) {
  const gateRef = useRef(null);
  const cameraRef = useRef(null);
  const innerViewRef = useRef(null);
  const doorRef = useRef(null);
  const enterRef = useRef(null);
  const canvasRef = useRef(null);
  const statusRef = useRef(null);
  const handleReveal = useEffectEvent(onReveal);
  const handleEnter = useEffectEvent(onEnter);
  const handleClosed = useEffectEvent(onClosed);

  useLayoutEffect(() => {
    const controller = runEntrance({
      gate: gateRef.current,
      camera: cameraRef.current,
      innerView: innerViewRef.current,
      door: doorRef.current,
      enter: enterRef.current,
      canvas: canvasRef.current,
      status: statusRef.current,
      destination: destinationRef.current,
      onReveal: () => handleReveal(),
      onEnter: () => handleEnter(),
      onClosed: () => handleClosed(),
    });
    controllerRef.current = controller;
    return () => {
      controller.cleanup();
      controllerRef.current = null;
    };
  }, [destinationRef, controllerRef]);

  return (
    <section
      ref={gateRef}
      hidden={hidden}
      className={styles.gate}
      style={{ '--architecture': `url(${DOOR_PHOTO})` }}
      aria-labelledby="gate-title"
    >
      {/* Each <canvas data-texture> is the pre-rendered paint of its parent (lib/doorTextures.js). */}
      <div ref={cameraRef} className={styles.camera} aria-hidden="true">
        <div className={styles.sceneAmbient}>
          <Texture kind="ambient" />
        </div>
        <div className={styles.scene}>
          <div className={styles.scenePhoto}>
            <Texture kind="photo" />
          </div>
          <div className={styles.entrance}>
            <div className={styles.aperture}>
              <Texture kind="box" />
              <div className={styles.interiorField}>
                <Texture kind="field" />
                {field}
              </div>
              <div ref={innerViewRef} className={`${frameStyles.frame} ${styles.innerView}`}>
                <Texture kind="art" />
                {portal}
              </div>
              <div className={styles.roomDepth}>
                <Texture kind="depth" />
                <span className={`${styles.jamb} ${styles.jambLeft}`} data-shape="" />
                <span className={`${styles.jamb} ${styles.jambRight}`} data-shape="" />
                <span className={`${styles.jamb} ${styles.jambTop}`} data-shape="" />
                <span className={styles.roomThreshold} data-shape="" />
              </div>
              <div className={styles.innerShadow}>
                <Texture kind="box" />
              </div>
            </div>
            <div className={styles.doorLeaf}>
              <div className={styles.doorFront}>
                <Texture kind="front" />
              </div>
              <div className={styles.doorEdge} />
              <div className={styles.doorShade}>
                <Texture kind="gradient" />
              </div>
              <div className={styles.doorReflection} />
            </div>
            <div className={styles.revealSpill}>
              <Texture kind="spill" />
            </div>
            <div className={styles.doorSeam} />
          </div>
          <div className={styles.sceneWash}>
            <Texture kind="gradient" />
          </div>
        </div>
        <div className={styles.cameraVignette}>
          <Texture kind="gradient" />
        </div>
      </div>

      {/* Measured against exactly the same photo coordinates as the opening door. */}
      <div className={styles.hitScene}>
        <button
          ref={doorRef}
          type="button"
          className={styles.doorHit}
          aria-label="Хаалгыг нээж, Зул сарын урилга үзэх"
          aria-describedby="door-hint"
        >
          <span className={styles.handleMark} aria-hidden="true" />
        </button>
      </div>

      <canvas ref={canvasRef} className={styles.snow} aria-hidden="true" />

      <div className={styles.copy}>
        <span className={styles.copyRule} aria-hidden="true" />
        <h1 id="gate-title" className={styles.title}>
          <span className={styles.titleLine}>Танд</span> <span className={styles.titleLine}>зориулсан</span>{' '}
          <em className={styles.titleAccent}>хаалга</em>
        </h1>
        <button ref={enterRef} type="button" className={styles.enterLink}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 21V3h14v18M3 21h18M8 21V5l8 2v14M13 13v2" />
          </svg>
          <span>Хаалгыг нээх</span>
        </button>
      </div>

      <footer className={styles.footer}>
        <p className={styles.doorHint} id="door-hint">
          Хаалган дээр дарж нээнэ үү
        </p>
      </footer>

      <p ref={statusRef} className="sr-only" role="status" aria-live="polite" />
    </section>
  );
}

/**
 * Shows the door first; opening it walks the visitor through into `children`
 * (the invitation page). `portal` is the invitation as seen through the door
 * and `field` the room around it; both must match what `children` renders.
 * `children` must contain an element with `data-entrance-target` (the
 * invitation) and may contain one with `data-entrance-stage` (its full-screen
 * stage, focused after entry). Once inside, a "Буцах" button (top left) walks
 * back out to the door.
 */
export default function DoorEntrance({ field, portal, children }) {
  preload(DOOR_PHOTO, { as: 'image', fetchPriority: 'high' });

  // closed → revealing → entered → leaving → closed
  const [phase, setPhase] = useState('closed');
  const destinationRef = useRef(null);
  const controllerRef = useRef(null);
  const entered = phase === 'entered';

  // "Буцах": the gate has just been shown again; start the walk back before it paints.
  useLayoutEffect(() => {
    if (phase === 'leaving') controllerRef.current?.returnToDoor();
  }, [phase]);

  // Behind the door the invitation is inert and hidden from assistive
  // technology. Set here rather than in the markup, so that without JavaScript
  // (the door cannot open) the invitation shown instead stays usable.
  useLayoutEffect(() => {
    const destination = destinationRef.current;
    destination.inert = !entered;
    if (entered) destination.removeAttribute('aria-hidden');
    else destination.setAttribute('aria-hidden', 'true');
    // The page colour around the scene (see app/globals.css).
    document.documentElement.dataset.view = entered ? 'invitation' : 'door';
  }, [entered]);

  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', entered ? INVITATION_THEME_COLOR : DOOR_THEME_COLOR);
    if (!entered) return;
    const destination = destinationRef.current;
    destination.style.removeProperty('opacity');
    destination.querySelector('[data-entrance-stage]')?.focus({ preventScroll: true });
  }, [entered]);

  return (
    <EntranceContext value={phase !== 'closed'}>
      <div
        ref={destinationRef}
        id={DESTINATION_ID}
        className={styles.destination}
        data-entered={entered ? '' : undefined}
        data-leaving={phase === 'leaving' ? '' : undefined}
      >
        {children}

        {entered && (
          <button
            type="button"
            className={styles.back}
            aria-label="Хаалга руу буцах"
            onClick={() => setPhase('leaving')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M19 12H5M11 6l-6 6 6 6" />
            </svg>
            <span>Буцах</span>
          </button>
        )}
      </div>

      <Gate
        field={field}
        portal={portal}
        destinationRef={destinationRef}
        controllerRef={controllerRef}
        hidden={entered}
        onReveal={() => setPhase('revealing')}
        onEnter={() => setPhase('entered')}
        onClosed={() => setPhase('closed')}
      />

      {/* Without JavaScript the door cannot open: show the invitation directly. */}
      <noscript>
        <style>{`.${styles.gate}{display:none}.${styles.destination}{position:relative;opacity:1;--inscription-position:0%}html,body{background-color:#071628!important}`}</style>
      </noscript>
    </EntranceContext>
  );
}
