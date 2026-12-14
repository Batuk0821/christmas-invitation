# Merry Christmas Баярын урилга — Christmas invitation

A single-page invitation website: a photographed door opens onto the invitation with a live countdown. Built with **Next.js 16 (App Router), React 19 and plain JavaScript**. The page is fully static (prerendered at build time); no backend.

```bash
npm install
npm run dev      # http://localhost:3100
npm run build    # production build
npm run lint
```

For production, set `SITE_URL` (e.g. `https://urilga.example.mn`) so share previews use absolute URLs. Vercel fills this in automatically.

## Door entrance

Visitors first see a winter doorway titled "Танд зориулсан өрөө" (the design's "Танд зориулсан хаалга", changed at the user's request). Clicking the door or «Хаалгыг нээх» (or pressing Enter/Space on either) opens it and walks the camera through into the invitation. The entrance is a port of the approved design package in `references/christmas-door/` (also available as the single file `references/christmas-magic-door.html`): same photograph, typography, layout, timing and motion maths.

- `components/DoorEntrance.jsx`: the gate markup and its controller (closed → opening → revealing → entered, and back: returning → closed), one `requestAnimationFrame` clock. The door leaf swings 84° on its left hinge, then the near façade and the distant invitation zoom at different rates (parallax).
- `lib/entryMotion.js`: the timing/projection model, unchanged from the design. The whole entry takes 3.52 s; the hand-off is 3.34–3.52 s.
- The invitation page is rendered underneath from the start (transparent and inert). Its real card rectangle is measured before the camera moves, so the view through the door lands exactly on it, with no size jump. Through the door you see the same picture as the page: the same artwork for the screen's orientation, the same live countdown on the same clock, and the same blurred backdrop.
- Photo: `public/images/door-architecture.webp`, re-encoded from `references/christmas-door/assets/architecture.png` (2.6 MB → 370 KB, visually identical). The moving leaf is a crop of the same image in the same coordinates (leaf at x=355 y=222 w=425 h=950 of 1122×1402).
- Fonts: `app/fonts/` (Noto Serif Display / Noto Sans subsets, SIL OFL, `FONT-LICENSE.txt`), self-hosted with `next/font/local`. Nothing comes from a CDN.
- Snow outside the door uses its own canvas, with brighter, faster flakes in the foreground and gusts that vary over time. It pauses with the tab and stops after entry.
- **Back to the door:** inside, a «Буцах» button (top left) plays the entry backwards in about 2.8 s. The camera steps back out of the room through the doorway, the façade and lanterns come into view around it, the door swings shut and the title returns. Focus goes back to the door, and it can be opened again. The gate stays mounted (hidden) while the visitor is inside, so the way back starts at once.
- **Rendering:** the camera scales the doorway up to about 6× on wide screens. Browsers re-rasterise ordinary DOM paint at every new scale, and when zooming out they can't keep up: on a Retina screen whole areas stayed dark and frames stalled. So the scene is drawn once into canvas textures (`lib/doorTextures.js`) that the GPU only transforms: the photo and its masks, gradients, jambs, shadows, light spill, the invitation seen through the door and its blurred backdrop. The door leaf itself stays CSS paint, in a flat (not preserve-3d) entrance: iPhone Safari did not draw a canvas inside the 3D-rotated leaf, and sorted the room over the closed door when both shared one 3D context. Each texture is drawn from the computed CSS of the element it replaces, so CSS stays the single source of the look. They match the CSS paint to within 1/255 on average, and the CSS paint shows until they're ready.
- **Fail-safe textures (phones):** each element hides its CSS paint only once its own texture has been drawn and checked (`data-painted`), so a texture that fails keeps its CSS paint instead of leaving a blank. Phones can drop canvas memory (GPU context loss, an app sent to the background): on `contextlost` the CSS paint returns at once, and on `contextrestored` or when the page becomes visible again the textures are checked and redrawn. Browsers without canvas filters (Safari) get the blurred backdrop and the light spill blurred by resampling, so no CSS blur has to be redrawn while the camera moves. Textures are redrawn only when the layout really changes, not on every toolbar movement.
- **Reduced motion:** a 180 ms dissolve instead of the walk-through, both ways. **Without JavaScript:** the invitation is shown directly.
- **Phones:** the door always fits the visible screen, also with browser toolbars or inside Messenger/Facebook. Below 640 px of height the mobile composition scales with the screen; phones held sideways use the side-by-side composition down to 280 px. Only screens under 480 px (portrait) still scroll. Scrolling is locked while the door opens. The page colour around the scene (overscroll, behind Safari's toolbars) follows the door or the invitation (`data-view` on `<html>`).

## Invitation design

The browser downloads the composition that fits the screen.

| Screen | Artwork |
| --- | --- |
| Narrower than 11:10 (phones, upright tablets) | `public/images/invitation-art-portrait-hd.webp` (1882×3344) |
| 11:10 and wider (laptops, desktops, sideways phones) | `public/images/invitation-art-landscape-hd.webp` (3344×1882) |

The invitation and timer use transparent overlays over the original village artwork. The built-in ImageGen prompts used the supplied invitation as a style reference for the evergreen crest, a continuous snowbank with icicles over the writing panel, and four individually shaped snow caps above the countdown tiles. The overlays are delivered as `invitation-evergreen-crest.webp`, `invitation-panel-frost.webp`, and `invitation-countdown-frost.webp` in `public/images/`.

**Full-screen layout** (`app/page.module.css`): the sharp artwork is shown as large as possible. Cropping is allowed only where the art holds nothing but scenery edges:

- portrait: up to 2.5% per side, 3% top and bottom
- landscape: up to 20% per side, 4% top and bottom; none on short screens such as sideways phones

The headline and countdown always stay fully on screen. Any remaining space is filled with a blurred, darkened copy of the artwork with a vignette (`components/Ambient.jsx`), and the sharp art's edges fade into it (`components/InvitationArtwork.module.css`).

The location, invitation and countdown are HTML over the artwork. They scale with the invitation frame on the page and through the door.

## Features

- **Live countdown** to 20 December 2026 at 18:00 in Ulaanbaatar. Each value fades in place when it changes.
- **Twinkling fairy lights** on the light bulbs painted in the art (`components/Twinkles.jsx`, `lib/invitationArt.js`).
- **Snowfall** on a canvas layer that ignores clicks (`components/Snowfall.jsx`).
- **On the day:** "Зул сарын баярын мэнд хүргэе!" rises in under the countdown (`components/Greeting.jsx`).
- **Fireworks when the countdown ends** (`components/Fireworks.jsx`, `lib/fireworks.js`): the moment the countdown reaches zero, rockets rise from behind the village and burst in the painted sky. A later visitor sees the same show as soon as they're through the door. It opens with a ~30 s show: three shells at the very moment, crossettes and a fan of gold, a build-up of salvos, rings and strobes, a fan in red, green and gold, a grand finale barrage (~7 shells a second) and a golden crown across the whole sky. Then the show goes on: a shell or a salvo every second or so, now and then a fan, a short barrage or another golden crown. Shell types: peony, chrysanthemum, willow, kamuro (golden crown), ring, crackle, strobe, palm and crossette (stars that split into four), in gold, Christmas red and green, silver and a few other colours. Narrow skies (phones) get fewer shells at once and fewer stars per shell, so they don't turn into a blur. The canvas sits between the artwork and the invitation panel, so falling stars pass behind the panel and burn out at the mountain line. It covers only the sky, is screen-blended so the bursts light up the sky, and sleeps between shells. Burst sizes follow the free sky above the panel, so phones and wide screens both fit. «Буцах» stops the show; coming back in starts it again.
- **Preview of the moment:** add `?saliut` to the address (e.g. `http://localhost:3100/?saliut`, or the live site's address with `?saliut`). The countdown then shows its last 10 seconds (`?saliut=30` for 30), holds them at the door, and runs out once the visitor is inside: 00 in every unit, the greeting and the fireworks, exactly as on the day. Visitors without it see the real countdown (`readPreviewSeconds` in `lib/countdown.js`, `startCountdownPreview` in `hooks/useRemainingSeconds.js`).
- **Music** (`components/BackgroundMusic.jsx`, `public/audio/silent-night.m4a`): "Silent Night" loops in the background. It starts on arrival where the browser allows sound without a tap; most browsers (Safari, iPhone, first visits in Chrome) don't, so it starts with the visitor's first tap, usually opening the door. The served file is the user's recording (`references/audio/silent-night-original.mp3`) without its first 3 s, which are near silent (`scripts/trim-music.py`). A small round button, bottom left over both the door and the invitation, pauses and resumes it. Its ring of tiny gold, red and green lights twinkles while the music plays. A pause is remembered for the visit (`sessionStorage`). The music stops while the page is in the background and picks up on return. If the browser pauses it (a call, another app), the next tap resumes it.
- **Share preview** (`app/opengraph-image.jpg`) for Messenger, Facebook and similar, plus a home-screen icon (`app/apple-icon.png`).
- **Accessibility:** the location, invitation and countdown are available as screen-reader text. With "reduce motion" on, snowfall freezes, twinkles hide, digit animations stop and there are no fireworks.

## Countdown

- The target is **20 December 2026 at 18:00, Asia/Ulaanbaatar** (`2026-12-20T18:00:00+08:00`). Edit `EVENT_DATE_ISO` in `lib/countdown.js` to change it.
- It is computed from the target and the visitor's clock and ticks on whole seconds, from one shared clock (`hooks/useRemainingSeconds.js`), so the countdown seen through the door and the invitation update together. It resyncs when the tab becomes visible, stops at zero and shows `00` in every unit.
- No hydration mismatch: the server renders `--`, a small inline script writes the real digits before first paint, and the client components take over after hydration.

## Regenerating derived art (optional)

The Python tools need `numpy` and `opencv-python-headless`; they are not part of the npm build.

```bash
python scripts/derive-landscape-art.py references/desktop-reference.webp \
  public/images/invitation-art-portrait.webp public/images/invitation-art-landscape.webp
python scripts/find-art-lights.py <image> <count> '<exclude-boxes-json>' preview.png
```

The music file is cut from the original recording with macOS's `afconvert` (no Python packages needed). The number is how many seconds to cut from the start:

```bash
python3 scripts/trim-music.py references/audio/silent-night-original.mp3 3 public/audio/silent-night.m4a
```

## Structure

```
app/
  layout.js               metadata (title, share preview), viewport, fonts, lang="mn"
  page.js                 composition: door entrance in front of the invitation
  page.module.css         full-screen invitation layout for both orientations
  fonts/                  door typefaces (+ licence) and their next/font loader
  opengraph-image.jpg     share preview (+ .alt.txt)
  apple-icon.png, icon.svg
components/
  DoorEntrance.jsx        client: the door, its opening motion and the hand-off
  InvitationArtwork.jsx   artwork, invitation text and countdown (on the page and through the door)
  Ambient.jsx             blurred backdrop around the invitation
  ArtPicture.jsx          art-directed <picture> (portrait / landscape)
  Countdown.jsx           client: live digits over the art, screen-reader timer
  Greeting.jsx            client: greeting on the day
  Fireworks.jsx           client: fireworks in the sky once the countdown is over
  Twinkles.jsx            twinkling lights
  Snowfall.jsx            client: canvas snowfall
  BackgroundMusic.jsx     client: background music and its pause button (bottom left)
hooks/useRemainingSeconds.js
lib/
  entryMotion.js          door entry timing and projection (from the design)
  doorTextures.js         canvas textures for the door scene (drawn from its CSS)
  entranceContext.js      the door's phase: whether the invitation is showing / fully entered
  fireworks.js            fireworks engine: shells, physics, drawing, the show's programme
  countdown.js            target date, countdown maths, pre-paint script
  invitationArt.js        artwork files, invitation text and light points
scripts/                  Python tools that produced the derived art
references/               design sources (not served), incl. christmas-door/ (door package)
```

Invitation verified on 390×844, 768×1024, 1024×768, 1366×768, 1440×900, 1600×900, 1920×1080, 2560×1080, 844×390 and 667×375: no scrolling or overflow, digits fully on screen, no console errors.

Door entrance verified on 320×640, 375×667, 390×844, 768×1024, 844×390, 1366×768, 1440×900 and 1920×1080, in production and dev builds, and (2026-12-04) on real phone viewports with toolbars (320×480, 360×500, 375×547, 390×664, 430×740, 568×320, 667×320, 844×340) in WebKit and Chrome:
- the clickable door matches the drawn door exactly, and there is no horizontal scroll;
- just before the hand-off, the view through the door has the same size and position as the invitation card (within 0.1 px);
- after entry, focus moves to the invitation and scrolling is restored;
- «Буцах» walks back to the closed door, which then matches its first appearance, and the door opens again;
- in the user's Chrome (Retina, 120 Hz), 3 openings and 3 returns showed no frame slower than 13 ms;
- the textured scene matches the CSS paint (mean difference < 1/255) and the original design (≈ 1/255);
- Enter/Space open the door, and reduced motion gives the short dissolve;
- the closed door is pixel-identical to the design's `index.html` (mean difference 0.5/255);
- on phone viewports the title, the whole door and the hint are on screen without scrolling;
- textures emptied or lost (`contextlost`, coming back from the background, lost while inside) fall back to the CSS paint and are redrawn; the door is visible after «Буцах» in every case, including after a reduced-motion entry;
- rotating at the door or inside redraws for the new layout; without JavaScript the invitation is shown and usable;
- no console errors.
