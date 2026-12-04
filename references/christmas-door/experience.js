/*
 * The entrance is a small state machine: closed → opening → revealing → entered.
 * One frame clock drives the near doorway, the distant room, light and handoff.
 * The destination's actual rectangle is measured before the camera starts.
 */
(() => {
  'use strict';

  const EVENT_DATE = '2026-12-21T00:00:00+08:00';
  /* Pure projection/timing model. The controller supplies measured rectangles;
   neither viewport queries nor animation scheduling belong in this module. */
const ENTRY_MOTION = Object.freeze({
  duration: 3520,
  handoffAt: 3340,
  reducedDuration: 180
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

function createEntryProjection(doorRect, targetRect, viewportWidth, viewportHeight) {
  const source = doorRect && typeof doorRect === 'object' ? doorRect : {};
  const target = targetRect && typeof targetRect === 'object' ? targetRect : {};
  const width = entryDimension(viewportWidth);
  const height = entryDimension(viewportHeight);
  const doorWidth = entryDimension(source.width, width);
  const doorHeight = entryDimension(source.height, height);
  const doorLeft = entryCoordinate(source.left, entryCoordinate(source.x));
  const doorTop = entryCoordinate(source.top, entryCoordinate(source.y));

  // On a narrow display the final portrait is width-constrained. Its height
  // can be considerably smaller than the viewport; always use its actual box.
  const portraitRatio = 941 / 1672;
  const defaultTargetHeight = Math.min(height, width / portraitRatio);
  const targetHeight = entryDimension(target.height, defaultTargetHeight);
  const targetWidth = entryDimension(target.width, targetHeight * portraitRatio);
  const targetLeft = entryCoordinate(target.left,
    entryCoordinate(target.x, (width - targetWidth) / 2));
  const targetTop = entryCoordinate(target.top,
    entryCoordinate(target.y, (height - targetHeight) / 2));

  return {
    // A pathological already-larger-than-screen rectangle must not reverse the
    // forward camera. Normal measured doorway sizes use the exact coverage ratio.
    nearEnd: Math.max(1, 1.28 * Math.max(width / doorWidth, height / doorHeight)),
    farEnd: targetHeight / doorHeight,
    deltaX: targetLeft + targetWidth / 2 - doorLeft - doorWidth / 2,
    deltaY: targetTop + targetHeight / 2 - doorTop - doorHeight / 2
  };
}

function sampleEntryMotion(elapsed, projection) {
  const time = Math.max(0, Math.min(ENTRY_MOTION.duration,
    elapsed === Infinity ? ENTRY_MOTION.duration : entryFinite(elapsed)));
  const p = projection && typeof projection === 'object' ? projection : {};
  const nearEnd = Math.min(1e6, Math.max(1, entryFinite(p.nearEnd, 1)));
  const farEnd = Math.min(1e6, Math.max(1e-6, entryFinite(p.farEnd, 1)));
  const travel = entryProgress(time, 650, 3150);
  const alignment = entryProgress(time, 350, 1800);

  // One forward trajectory, two depth planes. The child layer's counter-scale
  // cancels its parent's enlargement, retaining the much slower far projection.
  const projectedScale = end => travel === 1
    ? end
    : 1 / (1 - travel * (1 - 1 / end));
  const nearScale = projectedScale(nearEnd);
  const farScale = projectedScale(farEnd);

  const angle = time <= 160
    ? -0.6 * entryProgress(time, 0, 160)
    : -0.6 - 83.4 * entryProgress(time, 160, 1450);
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
    lightOpacity: 0.28 * entryProgress(time, 100, 1050)
      * (1 - entryProgress(time, 2300, 3150)),
    shadowOpacity: 1 - entryProgress(time, 1500, 3150),
    brightness: 0.87 + 0.13 * adaptation,
    saturation: 0.82 + 0.18 * adaptation,
    seamOpacity: 0.38 * entryProgress(time, 0, 130)
      * (1 - entryProgress(time, 340, 1100)),
    handoffProgress: entryProgress(time, ENTRY_MOTION.handoffAt, ENTRY_MOTION.duration),
    done: time >= ENTRY_MOTION.duration
  };
}


  function initialise() {
    const body = document.body;
    const gate = document.getElementById('gate');
    const camera = document.getElementById('gate-camera');
    const door = document.getElementById('door');
    const enter = document.getElementById('enter');
    const destination = document.getElementById('destination');
    const invitation = document.getElementById('invitation');
    const status = document.getElementById('door-status');
    const canvas = document.getElementById('snow');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const buttons = [door, enter].filter(Boolean);

    let state = 'closed';
    let finishTimer = 0;
    let travelFrame = 0;
    let travelStarted = 0;
    let travelPausedAt = 0;
    let projection = null;
    let currentPose = null;
    let countdownTimer = 0;
    let frame = 0;
    let lastFrame = 0;
    let width = 0;
    let height = 0;
    let particles = [];
    let context = null;
    let scrollLock = null;

    // A missing/blocked canvas must never prevent the invitation from opening.
    try {
      context = canvas ? canvas.getContext('2d', { alpha: true }) : null;
    } catch (_) {
      context = null;
    }

    body.dataset.state = state;
    body.dataset.motion = motion.matches ? 'reduced' : 'full';

    /* Date is fixed to Ulaanbaatar time, independent of the visitor's time zone.
       The event hour has not been specified, so this is the start of 21 December. */
    const target = Date.parse(EVENT_DATE);
    const digitNodes = ['days', 'hours', 'minutes', 'seconds'].map(id => [
      document.getElementById(id), document.getElementById(`portal-${id}`)
    ]);
    const description = document.getElementById('countdown-description');
    let lastDescribedMinute = -1;

    function tickCountdown() {
      window.clearTimeout(countdownTimer);
      const remaining = Math.max(0, Math.floor((target - Date.now()) / 1000));
      const values = [
        Math.floor(remaining / 86400),
        Math.floor(remaining / 3600) % 24,
        Math.floor(remaining / 60) % 60,
        remaining % 60
      ];
      digitNodes.forEach((nodes, index) => {
        const value = String(values[index]).padStart(2, '0');
        nodes.forEach(node => {
          if (node && node.textContent !== value) node.textContent = value;
        });
      });

      const minute = Math.floor(remaining / 60);
      if (description && (minute !== lastDescribedMinute || remaining === 0)) {
        // The visual seconds tick; assistive technology is not interrupted.
        description.setAttribute('aria-live', 'off');
        description.textContent = remaining === 0
          ? 'Баярын өдөр ирлээ.'
          : `Баяр хүртэл ${values[0]} өдөр, ${values[1]} цаг, ${values[2]} минут үлдлээ.`;
        lastDescribedMinute = minute;
      }
      if (remaining > 0) {
        countdownTimer = window.setTimeout(tickCountdown, 1030 - (Date.now() % 1000));
      }
    }

    function setState(next) {
      state = next;
      body.dataset.state = next;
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
        body: properties.map(name => ({
          name,
          value: body.style.getPropertyValue(name),
          priority: body.style.getPropertyPriority(name)
        })),
        rootOverflow: root.style.getPropertyValue('overflow-y'),
        rootPriority: root.style.getPropertyPriority('overflow-y')
      };

      // Retain the current scrolled composition while the camera moves. A fixed
      // body also locks touch scrolling on mobile browsers; a fixed pixel width
      // prevents a desktop scrollbar disappearing from shifting the photograph.
      const visibleWidth = root.clientWidth;
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      body.style.position = 'fixed';
      body.style.top = `${-scrollY}px`;
      body.style.left = `${-scrollX}px`;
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

      // The next scene starts at its top, rather than inheriting the offset of
      // a tall entrance on a short screen. Normal scrolling is now available.
      window.scrollTo(0, 0);
    }

    function measureEntrance() {
      if (!door || !camera || !invitation || !destination) return null;
      const leaf = door.getBoundingClientRect();
      const scene = camera.getBoundingClientRect();

      // Layout the real destination invisibly, instead of guessing from viewport
      // height. On phones its portrait is width-constrained and has free space
      // above/below. Measuring avoids a last-frame size or position jump.
      const previousVisibility = destination.style.visibility;
      const previousHidden = destination.hidden;
      destination.style.visibility = 'hidden';
      destination.hidden = false;
      const targetBox = invitation.getBoundingClientRect();
      destination.hidden = previousHidden;
      destination.style.visibility = previousVisibility;

      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const centerX = leaf.left + leaf.width / 2;
      const centerY = leaf.top + leaf.height / 2;
      const properties = {
        '--focus-x': `${centerX - scene.left}px`,
        '--focus-y': `${centerY - scene.top}px`,
        '--field-width': `${viewportWidth}px`,
        '--field-height': `${viewportHeight}px`
      };
      Object.entries(properties).forEach(([name, value]) => {
        gate.style.setProperty(name, value);
      });
      return createEntryProjection(leaf, targetBox, viewportWidth, viewportHeight);
    }

    function paintEntryPose(pose) {
      if (!gate) return;
      currentPose = pose;
      const properties = {
        '--door-angle': `${pose.angle.toFixed(5)}deg`,
        '--near-scale': pose.nearScale.toFixed(7),
        '--far-relative-scale': pose.relativeScale.toFixed(7),
        '--field-scale': (1 / pose.nearScale).toFixed(7),
        '--camera-x': `${pose.offsetX.toFixed(5)}px`,
        '--camera-y': `${pose.offsetY.toFixed(5)}px`,
        '--ui-opacity': pose.uiOpacity.toFixed(5),
        '--snow-opacity': (pose.snowOpacity * .72).toFixed(5),
        '--leaf-shadow': (Math.min(1, Math.abs(pose.angle) / 84) * .76).toFixed(5),
        '--light-opacity': pose.lightOpacity.toFixed(5),
        '--room-shadow': pose.shadowOpacity.toFixed(5),
        '--room-brightness': pose.brightness.toFixed(6),
        '--room-saturation': pose.saturation.toFixed(6),
        '--seam-opacity': pose.seamOpacity.toFixed(5),
        '--handoff-progress': pose.handoffProgress.toFixed(6)
      };
      Object.entries(properties).forEach(([name, value]) => gate.style.setProperty(name, value));
      // Put an opaque, geometrically matched destination UNDER the outgoing
      // room. Fading both layers would create a 25% luminance dip at halfway.
      if (destination) destination.style.opacity = state === 'revealing' ? '1' : '0';
    }

    function scheduleTravelFallback() {
      window.clearTimeout(finishTimer);
      const elapsed = Math.max(0, performance.now() - travelStarted);
      // Only a guard for a suspended/broken frame source; the normal handoff is
      // driven by the same measured frame time as every visible layer.
      finishTimer = window.setTimeout(() => {
        if (!document.hidden && state !== 'entered') finish();
      }, Math.max(0, ENTRY_MOTION.duration - elapsed) + 1200);
    }

    function paintTravel(now) {
      travelFrame = 0;
      if (!projection || document.hidden || state === 'entered') return;
      const elapsed = Math.max(0, now - travelStarted);
      const pose = sampleEntryMotion(elapsed, projection);
      if (elapsed >= ENTRY_MOTION.handoffAt && state === 'opening') reveal();
      paintEntryPose(pose);
      if (pose.done) finish();
      else travelFrame = window.requestAnimationFrame(paintTravel);
    }

    function pauseTravel() {
      if (state !== 'opening' && state !== 'revealing') return;
      // A reduced-motion dissolve has a timer but no frame trajectory to resume.
      // Complete it while hidden rather than clearing its only completion path.
      if (motion.matches) { finish(); return; }
      if (!projection || travelPausedAt) return;
      travelPausedAt = performance.now();
      window.cancelAnimationFrame(travelFrame);
      window.clearTimeout(finishTimer);
      travelFrame = finishTimer = 0;
    }

    function resumeTravel() {
      if (!travelPausedAt || !projection || state === 'entered' || motion.matches) return;
      travelStarted += performance.now() - travelPausedAt;
      travelPausedAt = 0;
      scheduleTravelFallback();
      travelFrame = window.requestAnimationFrame(paintTravel);
    }

    function reveal() {
      if (state === 'entered') return;
      if (destination) {
        destination.hidden = false;
        // Establish its hidden-opacity style before beginning the crossfade.
        destination.getBoundingClientRect();
      }
      setState('revealing');
    }

    function finish() {
      if (state === 'entered') return;
      clearEntranceTimers();
      if (destination) {
        destination.hidden = false;
        destination.inert = false;
        destination.removeAttribute('aria-hidden');
      }
      setState('entered');
      if (destination) destination.style.removeProperty('opacity');
      stopSnow();
      window.removeEventListener('resize', handleViewportChange);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleViewportChange);
      }
      if (door) {
        door.removeEventListener('pointermove', updatePointer);
        door.removeEventListener('pointerleave', resetPointer);
      }
      if (gate) {
        gate.inert = true;
        gate.hidden = true;
        gate.setAttribute('aria-hidden', 'true');
      }
      unlockScrolling();
      if (status) status.textContent = '';
      if (invitation) invitation.focus({ preventScroll: true });
    }

    function shortReveal() {
      clearEntranceTimers();
      if (destination) {
        destination.hidden = false;
        destination.style.opacity = '0';
        destination.getBoundingClientRect();
      }
      reveal();
      if (gate) gate.style.opacity = '0';
      if (destination) destination.style.opacity = '1';
      finishTimer = window.setTimeout(finish, ENTRY_MOTION.reducedDuration);
    }

    function openDoor() {
      if (state !== 'closed') return;
      lockScrolling();
      projection = measureEntrance();
      buttons.forEach(button => {
        button.disabled = true;
        button.setAttribute('aria-expanded', 'true');
      });
      if (status) status.textContent = 'Хаалга нээгдэж байна.';
      setState('opening');

      if (motion.matches) {
        shortReveal();
      } else {
        if (!projection) { finish(); return; }
        paintEntryPose(sampleEntryMotion(0, projection));
        travelStarted = performance.now();
        scheduleTravelFallback();
        travelFrame = window.requestAnimationFrame(paintTravel);
      }
    }

    function updatePointer(event) {
      if (!door || state !== 'closed' || motion.matches || event.pointerType === 'touch') return;
      const rect = door.getBoundingClientRect();
      door.style.setProperty('--pointer-x', ((event.clientX - rect.left) / rect.width).toFixed(4));
      door.style.setProperty('--pointer-y', ((event.clientY - rect.top) / rect.height).toFixed(4));
    }

    function resetPointer() {
      if (!door) return;
      door.style.setProperty('--pointer-x', '0.5');
      door.style.setProperty('--pointer-y', '0.5');
    }

    function createParticle(startAnywhere) {
      const near = Math.random() > 0.77;
      return {
        x: Math.random() * width,
        y: startAnywhere ? Math.random() * height : -8,
        radius: near ? 1.05 + Math.random() * 0.8 : 0.35 + Math.random() * 0.55,
        speed: near ? 19 + Math.random() * 12 : 8 + Math.random() * 9,
        opacity: near ? 0.28 + Math.random() * 0.19 : 0.12 + Math.random() * 0.16,
        drift: 1.5 + Math.random() * 4,
        phase: Math.random() * Math.PI * 2,
        frequency: 0.23 + Math.random() * 0.24,
        age: Math.random() * 30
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
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);

      if (oldWidth && oldHeight) {
        particles.forEach(p => {
          p.x = (p.x / oldWidth) * width;
          p.y = (p.y / oldHeight) * height;
        });
      }
      const limit = width < 700 ? 35 : 65;
      const count = Math.min(limit, Math.max(16, Math.round(width * height / 20000)));
      while (particles.length < count) particles.push(createParticle(true));
      particles.length = count;
    }

    function handleViewportChange() {
      if (state === 'opening' || state === 'revealing') {
        // A rotated/resized screen has a new optical target; show its correctly
        // laid-out destination immediately rather than completing an old path.
        finish();
        return;
      }
      resizeSnow();
    }

    function paintSnow(now) {
      frame = 0;
      if (!context || motion.matches || document.hidden || state === 'entered') return;
      const elapsed = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
      lastFrame = now;
      context.clearRect(0, 0, width, height);
      for (const particle of particles) {
        particle.age += elapsed;
        particle.y += particle.speed * elapsed;
        particle.x += (
          particle.drift + Math.sin(particle.age * particle.frequency + particle.phase) * 4.5
        ) * elapsed;
        if (particle.y > height + 8) Object.assign(particle, createParticle(false));
        if (particle.x > width + 8) particle.x = -8;
        context.beginPath();
        context.fillStyle = `rgba(232,237,242,${particle.opacity})`;
        const expansion = currentPose ? Math.min(1.45, 1 + (currentPose.nearScale - 1) * .16) : 1;
        const x = width / 2 + (particle.x - width / 2) * expansion;
        const y = height / 2 + (particle.y - height / 2) * expansion;
        context.arc(x, y, particle.radius * expansion, 0, Math.PI * 2);
        context.fill();
      }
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

    function updateMotionPreference() {
      body.dataset.motion = motion.matches ? 'reduced' : 'full';
      if (motion.matches) {
        stopSnow(true);
        if (state === 'opening' || state === 'revealing') shortReveal();
      } else {
        startSnow();
      }
    }

    function updateVisibility() {
      if (document.hidden) { stopSnow(); pauseTravel(); }
      else {
        tickCountdown();
        startSnow();
        resumeTravel();
      }
    }

    buttons.forEach(button => {
      button.setAttribute('aria-controls', 'destination');
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', openDoor);
    });
    if (door) {
      door.addEventListener('pointermove', updatePointer, { passive: true });
      door.addEventListener('pointerleave', resetPointer, { passive: true });
    }
    window.addEventListener('resize', handleViewportChange, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleViewportChange, { passive: true });
    }
    if (motion.addEventListener) motion.addEventListener('change', updateMotionPreference);
    else motion.addListener(updateMotionPreference);
    document.addEventListener('visibilitychange', updateVisibility);
    window.addEventListener('pagehide', () => {
      stopSnow();
      pauseTravel();
      window.clearTimeout(countdownTimer);
    });
    window.addEventListener('pageshow', () => {
      tickCountdown();
      startSnow();
      resumeTravel();
    });

    tickCountdown();
    resizeSnow();
    startSnow();

    /* MOTION_REVIEW_HOOK */

    // If a host intentionally omits the entrance, reveal the content directly.
    if (!gate || !door || !destination) finish();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialise, { once: true });
  } else {
    initialise();
  }
})();
