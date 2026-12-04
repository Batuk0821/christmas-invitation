'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './BackgroundMusic.module.css';

// Trimmed so it starts audibly (the recording's first 3 s are near silent); see scripts/trim-music.py.
const SRC = '/audio/silent-night.m4a';
const VOLUME = 0.7;
// Short: the song swells in by itself, a longer fade would swallow its opening.
const FADE_IN_MS = 400;
/** Remembers, for this visit, that the visitor paused the music. */
const PAUSED_KEY = 'invitation-music-paused';
/** Events that count as a user gesture, so sound may start (browsers block it before one). */
const GESTURES = ['touchend', 'click', 'keydown'];
const LIGHTS = 8;

function storePaused(paused) {
  try {
    if (paused) sessionStorage.setItem(PAUSED_KEY, '1');
    else sessionStorage.removeItem(PAUSED_KEY);
  } catch {
    // Storage may be unavailable (private mode, in-app browsers); not essential.
  }
}

function readPaused() {
  try {
    return sessionStorage.getItem(PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * "Silent Night" plays from the moment the visitor arrives, or, where the
 * browser blocks sound until a gesture (most do), from their first tap, which
 * is usually opening the door. The round button, bottom left above the door and
 * the invitation, pauses and resumes it.
 */
export default function BackgroundMusic() {
  const audioRef = useRef(null);
  const buttonRef = useRef(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    const button = buttonRef.current;
    let fadeFrame = 0;
    let waiting = false;
    let resumeWhenVisible = false;
    let disposed = false;
    let visitorPaused = readPaused();

    function fadeIn() {
      cancelAnimationFrame(fadeFrame);
      const started = performance.now();
      const step = (now) => {
        // (A frame's timestamp can be slightly earlier than `started`; volume must stay in 0..1.)
        const t = Math.min(1, Math.max(0, (now - started) / FADE_IN_MS));
        // (iOS ignores volume; there the music simply starts.)
        audio.volume = VOLUME * t * (2 - t);
        if (t < 1) fadeFrame = requestAnimationFrame(step);
      };
      fadeFrame = requestAnimationFrame(step);
    }

    /**
     * `fade` only after a gesture: Safari lets silent (volume 0) media autoplay,
     * then pauses it the moment a fade makes it audible.
     */
    function start(fade = true) {
      audio.volume = fade ? 0 : VOLUME;
      audio.play().then(
        () => {
          if (disposed) return;
          stopWaiting();
          if (fade) fadeIn();
        },
        () => {
          // Blocked until a gesture (or interrupted): start on the next one.
          if (!disposed && audio.paused && !visitorPaused) waitForGesture();
        },
      );
    }

    function onGesture(event) {
      // The button handles its own taps.
      if (button.contains(event.target)) return;
      if (event.type === 'keydown' && event.key === 'Escape') return;
      if (audio.paused) start();
    }

    function waitForGesture() {
      if (waiting) return;
      waiting = true;
      GESTURES.forEach((type) => window.addEventListener(type, onGesture, { capture: true, passive: true }));
    }

    function stopWaiting() {
      if (!waiting) return;
      waiting = false;
      GESTURES.forEach((type) => window.removeEventListener(type, onGesture, { capture: true }));
    }

    function toggle() {
      visitorPaused = !audio.paused;
      storePaused(visitorPaused);
      if (!visitorPaused) {
        start();
      } else {
        stopWaiting();
        cancelAnimationFrame(fadeFrame);
        audio.pause();
      }
    }

    // Silent while the page is in the background; picks up again on return.
    function onVisibilityChange() {
      if (document.hidden) {
        if (!audio.paused) {
          resumeWhenVisible = true;
          cancelAnimationFrame(fadeFrame);
          audio.pause();
        }
      } else if (resumeWhenVisible) {
        resumeWhenVisible = false;
        if (!visitorPaused) start();
      }
    }

    const onPlay = () => setPlaying(true);
    const onPause = () => {
      setPlaying(false);
      // Paused by the browser (an autoplay rule, a phone call, another app's
      // audio) rather than by the visitor or the page hiding: the next tap resumes.
      if (!disposed && !document.hidden && !visitorPaused) waitForGesture();
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    button.addEventListener('click', toggle);
    document.addEventListener('visibilitychange', onVisibilityChange);

    if ('mediaSession' in navigator && 'MediaMetadata' in window) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'Silent Night, Holy Night',
        artist: 'Merry Christmas Баярын урилга',
      });
    }

    if (!visitorPaused) {
      waitForGesture();
      start(false);
    }

    return () => {
      disposed = true;
      stopWaiting();
      cancelAnimationFrame(fadeFrame);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      button.removeEventListener('click', toggle);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      audio.pause();
    };
  }, []);

  return (
    <>
      <audio ref={audioRef} src={SRC} loop preload="metadata" />
      <button
        ref={buttonRef}
        type="button"
        className={styles.button}
        data-playing={playing ? '' : undefined}
        aria-label={playing ? 'Дууг түр зогсоох' : 'Дууг тоглуулах'}
      >
        {/* A small ring of festive lights that twinkles while the music plays. */}
        <span className={styles.lights} aria-hidden="true">
          {Array.from({ length: LIGHTS }, (_, i) => (
            <span key={i} className={styles.light} style={{ '--i': i }} />
          ))}
        </span>
        <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {playing ? (
            <>
              <rect x="6" y="5" width="4" height="14" rx="1.3" />
              <rect x="14" y="5" width="4" height="14" rx="1.3" />
            </>
          ) : (
            <path d="M8.5 5.6v12.8a1.1 1.1 0 0 0 1.7.93l9.9-6.4a1.1 1.1 0 0 0 0-1.86l-9.9-6.4a1.1 1.1 0 0 0-1.7.93z" />
          )}
        </svg>
      </button>
    </>
  );
}
