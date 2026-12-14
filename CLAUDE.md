# Christmas invitation website

> **Design decisions (2026-12-02), override the asset, layout and "no extra UI" rules below:**
> - The user's template `references/christmas-live-countdown.html` is the visual source of truth. Its artwork (headline and labels painted in) is used as-is for portrait screens (`public/images/invitation-art-portrait.webp`), with its tile patches and live digit overlay.
> - The user asked for a full-screen website that also works properly in landscape. Wide screens use `public/images/invitation-art-landscape.webp`, derived from `references/desktop-reference.webp` by `scripts/derive-landscape-art.py`. Both layouts fill the screen (see README).
> - The user asked for additional features: twinkling lights, digit animation, a greeting on the day, and a share preview. Calendar and share buttons were added, then removed at the user's request; don't bring them back. Keep any further additions in Mongolian and in the same style.
> - **Page title and share preview (2026-12-04):** at the user's request the page title (`app/layout.js`) and the text in the share-preview picture (`app/opengraph-image.jpg`) read "Merry Christmas Баярын урилга" (was "Зул сарын баярын урилга"). This English is wanted; the "no English copy" rule doesn't apply to it.
> - **Music (2026-12-04):** at the user's request "Silent Night" (`public/audio/silent-night.m4a`: the user's `references/audio/silent-night-original.mp3` with its near-silent first 3 s cut off by `scripts/trim-music.py`, as the user asked) plays from arrival, or from the first tap where the browser blocks sound until one, with a small pause/play button bottom left over both the door and the invitation (`components/BackgroundMusic.jsx`). The user asked for it small, with a festive New Year feel. Keep it icon-only (Mongolian `aria-label`). Don't fade in from volume 0 without a gesture: Safari lets silent media autoplay, then pauses it the moment it becomes audible. Next's dev badge is moved to the top right (`next.config.mjs`) so it doesn't cover the button.
> - **Fireworks (2026-12-14):** at the user's request, fireworks fill the painted sky when the countdown reaches zero (and for later visitors once they're through the door), for a festive atmosphere (`components/Fireworks.jsx`, `lib/fireworks.js`). The user asked to see the moment before the day: `?saliut` (or `?saliut=30`) plays the countdown's last 10 (30) seconds from the moment the visitor is inside, then the greeting and fireworks; without it the real countdown shows. The user then asked for more, and more spectacular: a ~30 s opening show with salvos, fans and a grand finale, then a continuous show; keep it that rich. They're drawn realistically on a canvas between the artwork and the panel (no cartoon shapes), off with reduced motion. The greeting rises in at the same moment.
> - Text equivalents for the painted headline and the countdown are provided for screen readers.
> - Do not replace the artwork with drawn or procedural art. An earlier procedural fallback was rejected as looking like a children's cartoon.
> - The user asked for a door entrance in front of the invitation, following the design package `references/christmas-door/` (its own CLAUDE.md has the motion rules; single-file version: `references/christmas-magic-door.html`). It is implemented in `components/DoorEntrance.jsx` and `lib/entryMotion.js`. Its visible copy ("Хаалгыг нээх" and so on) is part of the approved design, except that at the user's request (2026-12-04) the title reads "Танд зориулсан өрөө" instead of the design's "Танд зориулсан хаалга"; keep "өрөө" even though `references/christmas-door/CLAUDE.md` says otherwise. At the user's request, the design's masthead ("Зул сарын урилга" · "2026 · 12 · 21") and the note "Нэгэн онцгой үдэш таныг хүлээж байна." were removed; don't bring them back. The user also asked for a «Буцах» button, top left of the invitation, that returns to the door by playing the entry backwards. This only renders cleanly because the scene is drawn as canvas textures (`lib/doorTextures.js`). Don't move the scene's paint back to plain CSS: zooming DOM paint out left unpainted dark blocks and stalls on Retina screens. Test any motion change in the user's real Chrome at DPR 2. The invitation's rule against extra visible copy still applies to the invitation itself.
> - **Phones (2026-12-04):** the user reported the door missing, cut off and breaking on iPhone and Android (Safari, Chrome, Messenger/Facebook in-app). The door must fit the visible screen: the design's 640–660px minimum heights (its "short-screen scroll") no longer apply below 1000px wide; short screens use the scaled compositions in `DoorEntrance.module.css`. Textures are fail-safe per element (`data-painted`) and are redrawn after canvas loss. The door leaf itself must stay CSS paint, with no `backface-visibility: hidden` and no `preserve-3d` on `.entrance`: on an iPhone 17 Pro (Safari) the closed leaf was not drawn on arrival (the room showed through the doorway) until a tap forced a repaint. Test phones at real viewports with toolbars (e.g. 375×547, 390×664, 844×340) in WebKit as well as Chrome, not only 390×844.

Implement this project using **JavaScript (JS/JSX), Next.js App Router and React**. Do not use TypeScript. Inspect the existing repository before changing files; preserve existing setup if compatible. Use CSS modules or global CSS. No backend is needed.

## Design reference

- `references/desktop-reference.webp`: desktop visual target.
- `references/mobile-reference.png`: mobile visual target.
- These are flattened reference mockups, not production background assets. Do not use them unchanged behind live content: the reference images already contain headline and sample countdown numbers.
- Match the reference closely: photorealistic night sky, aurora, snowy pine trees, glowing cabin, moon, snowman, gifts, gold illumination, garlands, realistic snow-covered frosted glass and icicles. No generic dashboard styling or cartoon snow.
- Use separate, locally stored text-free background and decorative images (e.g. `public/images/desktop-background.webp`, `mobile-background.webp`, `countdown-tile.png`, `countdown-frame.png`). If these are missing, identify the missing assets rather than inventing image paths or claiming the reference mockups are clean backgrounds. Do not use screenshots as the complete interface. Keep the original references intact. A simple temporary fallback is acceptable only if clearly marked as such.
- Keep the headline, numbers, labels and separators as accessible HTML text. Use the same frosted tile asset four times. Serif typography with Cyrillic support, warm gold emphasis and dark navy background.

## Visible content (Mongolian only)

Heading, three lines:
Таныг
Зул сарын баярт
урьж байна

Countdown labels: Өдөр, Цаг, Минут, Секунд.
No navigation, footer, join button, language selector, marketing blocks or extra visible English copy.

## Countdown and motion

- Target time: 20 December 2026 at 18:00, Asia/Ulaanbaatar (`2026-12-20T18:00:00+08:00`).
- Compute the remaining time from the target timestamp and current time, not from sample digits. Update every second; clamp at zero; clean up timers; avoid hydration mismatches. At zero show `00` in every unit.
- Implement continuous snowfall in a separate non-interactive canvas or CSS layer with `pointer-events: none`. Use subtle sizes, velocities and opacity. Respect `prefers-reduced-motion` and avoid excessive CPU use. Do not substitute cartoon vectors for the realistic snow caps.
- Keep layout responsive and test at 390x844, 768x1024, 1440x900 and 1600x900. All four countdown units must remain readable with no horizontal overflow. On mobile use a portrait art composition instead of simply cropping desktop art.

## Deliverable

Suggested structure (adapt to the actual repository):
- `app/page.js`
- `app/layout.js`
- `app/globals.css`
- `components/Countdown.jsx` (client component)
- `components/Snowfall.jsx` (client component)
- `public/images/` (production assets)
- `README.md`

Use reusable React components; do not add unnecessary dependencies. Run the available lint/build scripts and verify the page in a browser if available. Report missing assets or implementation blockers. Keep the project runnable via `npm install` and `npm run dev`.

@AGENTS.md
