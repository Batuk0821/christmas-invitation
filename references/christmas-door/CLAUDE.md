# Christmas doorway — implementation reference

The user works in VS Code with Claude and allows React / Next.js / TypeScript.
This folder is the approved visual reference, not a generic starting template.

## Preserve the design

- Keep every visitor-facing string in Mongolian. Do not add navigation, language
  switching, Join/RSVP, a music player, content cards, or extra sections.
- Keep the entrance title exactly `Танд зориулсан хаалга`.
- Preserve the supplied architecture photograph, embedded Cyrillic typography,
  palette, photographic proportions, and desktop/mobile compositions.
- Do not redraw the door, wreath, snow or stone as SVG/CSS cartoons.
- Preserve the original invitation artwork and its countdown patch coordinates.
- The native buttons both invoke one entrance transition. Do not replace the
  entire interaction with a static image or a second navigation button.

## Assets and the door plane

`architecture.png` is 1122 × 1402. The moving leaf rectangle is
`x=355, y=222, width=425, height=950`. Photograph, leaf, aperture and hotspot
must share one aspect-ratio coordinate system. Use the existing CSS variables;
independent object-fit crops would break registration.

Hover/focus brightens the leaf slightly; the whole entrance must not bounce,
tilt or levitate. The leaf opens around its left hinge to -84 degrees. The
camera origin and translation are calculated from the visible door bounds.
Keep the new near/far parallax implementation: facade scale N and absolute
interior scale F share one forward trajectory, while the inner DOM layer uses
F/N to counter its parent's enlargement. The portrait is rendered at its natural
941/1672 ratio, not stretched into the door rectangle. Measure the real hidden
destination rectangle before entry; on mobile its height is width-constrained.
At 3150 ms, the interior must already match that target's size and center exactly.
Use the shared sampler and one requestAnimationFrame clock, with the final
handoff 3340–3520 ms. Reveal the opaque destination underneath and fade only
the outgoing room, so two simultaneous fades cannot cause a luminance dip.
Preserve the weighty hinge timing, recessed jambs, threshold,
soft light, snow passing outside, and pause/resume on tab visibility changes.
The user then sees the original invitation with a live countdown.

## React / Next.js integration

- Preserve an existing project's framework and dependency choices.
- In a new Next.js project, use TypeScript and a client component for the
  entrance. Copy assets into `public/christmas/` and adjust paths once.
- Port the state machine to React (`closed`, `opening`, `revealing`, `entered`).
- Use refs for door, camera and canvas. Set up browser APIs in effects and
  clean up timers, animation frames, and event listeners on unmount.
- Do not evaluate window, document, matchMedia or Date-dependent markup during
  server rendering in a way that creates a hydration mismatch.
- Keep native button semantics, keyboard activation, disabled-state guard,
  focus transfer and reduced-motion behavior.
- Keep the short-screen scroll behavior; only lock scrolling during opening.
- Preserve the deadline `2026-12-21T00:00:00+08:00` unless the user supplies
  an event hour. Update both portal and destination digits from one clock.
- Do not make the intro dependent on a remote font/CDN/image service.

## Verification

Compare against index.html at desktop, 390 × 844, 375 × 667, and 320 × 640.
Check door alignment closed and open, natural brightness change, Enter/Space,
the completed reveal, no horizontal scrolling, and synchronized countdowns.
Measure the inner artwork immediately before handoff and the final invitation:
their width, height, center and exposure must match without a scale jump.

The architectural image was generated for this interface; it is not a claimed
photograph of an identifiable real venue. Font licensing accompanies the assets.
