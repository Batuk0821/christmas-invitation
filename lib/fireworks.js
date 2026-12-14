/**
 * Fireworks in the invitation's painted sky, once the countdown is over.
 *
 * Drawn on a transparent canvas between the artwork and the invitation panel
 * (components/Fireworks.jsx): shells burst in the sky of the picture and their
 * falling stars pass behind the panel. Distances are CSS px of the picture,
 * times seconds. Burst sizes follow the free sky above the panel, so a phone
 * and a wide screen both get shells that fit their sky.
 *
 * Each star is a hot white core with a coloured halo (a small pre-drawn
 * sprite) and a tapering trail through its recent positions. Trails are
 * batched per shell and brightness band, so a frame costs a few dozen strokes
 * however many stars are in the air. The loop sleeps between shells.
 */

const TAU = Math.PI * 2;
const MAX_DPR = 2;
/** Backing-store cap for very large screens (device pixels). */
const MAX_PIXELS = 4.5e6;
const MAX_FRAME_SECONDS = 0.05;
/** Trail points are recorded at 60 Hz whatever the display's refresh rate. */
const HISTORY_STEP = 1 / 60;
/** Sparks (embers, crackle, rocket trails) at full quality. */
const MAX_SPARKS = 2600;
const BANDS = 4;
const TRAIL_ALPHA = 1;

/** Colours of real pyrotechnic stars. */
const COLOURS = {
  gold: [255, 190, 96],
  amber: [255, 150, 64],
  warmWhite: [255, 234, 204],
  silver: [222, 232, 255],
  red: [255, 62, 56],
  rose: [255, 96, 132],
  green: [96, 242, 142],
  blue: [104, 156, 255],
  violet: [186, 120, 255],
};

/** Weighted towards the invitation's gold, with Christmas red and green. */
const PALETTE = [
  ['gold', 4],
  ['red', 3],
  ['green', 2.5],
  ['silver', 2],
  ['warmWhite', 1],
  ['rose', 1],
  ['blue', 1],
  ['violet', 0.8],
];

/**
 * Shell types. Speeds come from `drag` (stars spread to about one burst
 * radius before they stall); `gravity` is in burst radii per s², `trail` in
 * seconds, `embers` per star per second. A crossette's stars each split into
 * four (`split`) just before they burn out.
 */
const SHELLS = {
  peony: { count: [84, 110], life: [1.5, 2], drag: 2.4, gravity: 0.55, trail: 0.16, chunks: 3, strobe: 0.3, pistil: 0.4 },
  chrysanthemum: { count: [76, 98], life: [1.7, 2.2], drag: 2.2, gravity: 0.55, trail: 0.26, chunks: 3, width: 0.9, embers: 6, pistil: 0.35 },
  willow: { count: [48, 62], life: [3, 3.8], drag: 3, gravity: 0.8, trail: 0.85, chunks: 4, width: 0.85, head: 0.7, embers: 11, colours: ['gold', 'gold', 'amber', 'warmWhite'] },
  kamuro: { count: [72, 92], life: [3.8, 4.8], drag: 3.1, gravity: 0.72, trail: 1, chunks: 4, width: 0.8, head: 0.65, embers: 10, colours: ['gold', 'gold', 'amber'] },
  ring: { count: [44, 56], life: [1.4, 1.8], drag: 2.5, gravity: 0.5, trail: 0.16, chunks: 3, ring: true },
  crackle: { count: [64, 82], life: [1.1, 1.5], drag: 2.4, gravity: 0.55, trail: 0.18, chunks: 3, width: 0.9, crackle: true, colours: ['gold', 'warmWhite', 'silver'] },
  strobe: { count: [76, 96], life: [1.9, 2.5], drag: 2.4, gravity: 0.45, trail: 0.1, chunks: 2, strobe: 1, colours: ['silver', 'warmWhite', 'gold'] },
  palm: { count: [9, 12], life: [2.2, 2.8], drag: 1.7, gravity: 0.75, trail: 0.42, chunks: 4, width: 2.2, head: 1.3, embers: 34, colours: ['gold', 'amber'] },
  crossette: { count: [10, 14], life: [0.55, 0.7], drag: 1.5, gravity: 0.35, trail: 0.22, chunks: 3, width: 1.3, head: 1.15, split: 'crossetteBranch' },
  crossetteBranch: { count: [4, 4], life: [0.75, 1], drag: 2.6, gravity: 0.6, trail: 0.14, chunks: 2, width: 0.9, size: 0.42 },
};

const RANDOM_SHELLS = [['peony', 5], ['chrysanthemum', 3], ['crackle', 2], ['crossette', 1.6], ['strobe', 1.2], ['ring', 1.4], ['willow', 1.3], ['palm', 1]];
const FINALE_SHELLS = [['peony', 5], ['crackle', 3], ['chrysanthemum', 2.5], ['crossette', 1.5], ['strobe', 1], ['ring', 1]];
const CHRISTMAS_COLOURS = ['red', 'green', 'gold'];

const ROCKET_COLOUR = [255, 176, 96];
const CRACKLE_COLOUR = [255, 246, 226];

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function pickWeighted(entries) {
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let r = Math.random() * total;
  for (const [value, weight] of entries) {
    r -= weight;
    if (r <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

/** `rgb` moved towards white by `t` (0..1): the overexposed centre of a star. */
const hot = (rgb, t) => rgb.map((v) => Math.round(v + (255 - v) * t));

const sprites = new Map();

function paintSprite(stops) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, [r, g, b], a] of stops) gradient.addColorStop(offset, `rgba(${r},${g},${b},${a})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** A star: white-hot core, coloured halo. */
function starSprite(rgb) {
  const key = `star:${rgb}`;
  if (!sprites.has(key)) {
    sprites.set(key, paintSprite([
      [0, [255, 255, 255], 1],
      [0.14, hot(rgb, 0.65), 1],
      [0.3, rgb, 0.8],
      [0.55, rgb, 0.22],
      [1, rgb, 0],
    ]));
  }
  return sprites.get(key);
}

/** Soft light: the bang of a burst and the glow it throws on the sky. */
function glowSprite(rgb) {
  const key = `glow:${rgb}`;
  if (!sprites.has(key)) {
    sprites.set(key, paintSprite([
      [0, hot(rgb, 0.5), 1],
      [0.2, rgb, 0.5],
      [0.5, rgb, 0.14],
      [1, rgb, 0],
    ]));
  }
  return sprites.get(key);
}

/** Brightness over a star's life: blooms at the burst, burns, then dies away. */
function starAlpha(star) {
  const p = star.age / star.life;
  let alpha = 1 - smoothstep(0.5, 1, p);
  if (p < 0.05) alpha *= 0.6 + 8 * p;
  return alpha;
}

/** x positions across the sky, never too close to the previous shell. */
function spreadFrom(previous) {
  let next = rand(0.08, 0.92);
  for (let i = 0; i < 8 && Math.abs(next - previous) < 0.2; i++) next = rand(0.08, 0.92);
  return next;
}

/** Several shells at once, spread across the sky. */
function salvo(cues, t, count, types, extra) {
  const offset = rand(-0.06, 0.06);
  for (let i = 0; i < count; i++) {
    const x = clamp((i + 0.5) / count + offset + rand(-0.04, 0.04), 0.06, 0.94);
    cues.push({ t: t + rand(0, 0.1), type: pickWeighted(types), x, ...extra });
  }
}

/**
 * A fan: rockets fired one after another from one point, sweeping across the
 * sky, bursting in an arc (highest in the middle).
 */
function fan(cues, t, count, type, colours) {
  for (let i = 0; i < count; i++) {
    const x = 0.1 + (0.8 * i) / (count - 1);
    cues.push({
      t: t + i * 0.09,
      type,
      x,
      y: 0.3 + Math.abs(x - 0.5) * 0.55,
      fromX: 0.5,
      colour: colours[i % colours.length],
      size: 0.85,
    });
  }
}

/** A quick barrage: `perSecond` shells a second for `seconds`. */
function barrage(cues, t, seconds, perSecond) {
  let x = 0.5;
  for (let at = t; at < t + seconds; at += rand(0.6, 1.4) / perSecond) {
    x = spreadFrom(x);
    cues.push({ t: at, type: pickWeighted(FINALE_SHELLS), x });
  }
}

/** A golden crown: heavy gold shells hanging across the whole sky. */
function crown(cues, t, count) {
  for (let i = 0; i < count; i++) {
    cues.push({ t: t + i * 0.07, type: 'kamuro', x: (i + 0.5) / count, y: rand(0.3, 0.42), size: 1.15 });
  }
  salvo(cues, t + 1.4, Math.max(2, count - 2), [['crackle', 1]], { colour: 'warmWhite' });
}

/**
 * The opening show, about 30 s: everything at once to begin with, a build-up
 * of salvos and fans, rings and strobes, a grand finale barrage and a golden
 * crown over the whole sky. `density` (0.55..1) thins it on narrow skies.
 * Times are launches; each shell bursts about a second later.
 */
function openingProgram(delay, density) {
  const cues = [];
  const at = (t, type, x, extra) => cues.push({ t, type, x, ...extra });

  // The moment itself: gold in the middle, red and green either side, all at once.
  at(0, 'chrysanthemum', 0.5, { colour: 'gold', size: 1.3, y: 0.4 });
  at(0.04, 'peony', 0.17, { colour: 'red', size: 1.1 });
  at(0.08, 'peony', 0.83, { colour: 'green', size: 1.1 });
  at(1.1, 'crossette', 0.33);
  at(1.25, 'crossette', 0.67);
  fan(cues, 2.4, density < 0.8 ? 5 : 7, 'peony', ['gold']);

  // Build-up: one to three shells every half second or so.
  let t = 4.2;
  let x = 0.5;
  while (t < 12.6) {
    const count = pickWeighted([[1, 5], [2, 3.5], [3, 1.5 * density]]);
    if (count === 1) {
      x = spreadFrom(x);
      at(t, pickWeighted(RANDOM_SHELLS), x);
    } else {
      salvo(cues, t, count, RANDOM_SHELLS);
    }
    t += rand(0.45, 0.9) / density;
  }
  at(7.6, 'kamuro', 0.5, { size: 1.3, y: 0.32 });

  // Rings and strobes, then a fan in Christmas colours.
  at(13, 'ring', 0.25, { colour: 'silver' });
  at(13.15, 'ring', 0.75, { colour: 'gold' });
  at(13.6, 'ring', 0.5, { colour: 'red', size: 1.2 });
  at(14.4, 'strobe', 0.3);
  at(14.6, 'strobe', 0.7);
  fan(cues, 15.4, density < 0.8 ? 6 : 9, 'peony', CHRISTMAS_COLOURS);

  // Grand finale.
  barrage(cues, 17.2, 5.6, 7 * density);
  fan(cues, 19.6, density < 0.8 ? 5 : 7, 'crossette', ['gold', 'silver']);
  salvo(cues, 21.6, density < 0.8 ? 3 : 5, [['crackle', 1]]);

  // A golden crown over the whole sky.
  crown(cues, 23.4, density < 0.8 ? 3 : 5);

  for (const cue of cues) cue.t += delay;
  return cues.sort((a, b) => a.t - b.t);
}

/**
 * After the opening the show goes on: single shells and salvos every second
 * or so, now and then a fan, a short barrage or a golden crown.
 */
function ambientCues(t, density) {
  const cues = [];
  const r = Math.random();
  if (r < 0.06) {
    fan(cues, t, density < 0.8 ? 5 : 7, pickWeighted([['peony', 2], ['crossette', 1], ['strobe', 1]]), pickWeighted([[CHRISTMAS_COLOURS, 1], [['gold'], 1], [['silver', 'gold'], 1]]));
  } else if (r < 0.11) {
    barrage(cues, t, 2, 6 * density);
  } else if (r < 0.14) {
    crown(cues, t, density < 0.8 ? 3 : 4);
  } else if (r < 0.45) {
    salvo(cues, t, randInt(2, density < 0.8 ? 2 : 3), RANDOM_SHELLS);
  } else {
    cues.push({ t, type: pickWeighted(RANDOM_SHELLS), x: rand(0.1, 0.9) });
  }
  return cues.sort((a, b) => a.t - b.t);
}

/**
 * Starts the show on `canvas` (sized by CSS to the picture). `horizon` is the
 * element whose top edge ends the sky (the invitation panel); `delay` is the
 * time before the first launch, in seconds. Returns `stop()`.
 */
export function startFireworks(canvas, { horizon, delay = 0 } = {}) {
  const ctx = canvas.getContext('2d');
  const picture = canvas.parentElement;
  if (!ctx || !picture) return () => {};

  const groups = [];
  const sparks = [];
  const rockets = [];
  const flashes = [];
  const bands = Array.from({ length: BANDS }, () => []);
  const lowPower = (navigator.hardwareConcurrency || 8) <= 4 ? 0.75 : 1;
  // Narrow skies (phones) get fewer shells at once; they'd only crowd.
  const visibleWidth = Math.min(picture.getBoundingClientRect().width, window.innerWidth);
  const density = clamp(visibleWidth / 1100, 0.55, 1);
  const cues = openingProgram(delay, density);
  const rocketSprite = starSprite(ROCKET_COLOUR);
  // Draw every sprite up front, so no shell pauses the show to make its own.
  starSprite(CRACKLE_COLOUR);
  for (const rgb of Object.values(COLOURS)) {
    starSprite(rgb);
    glowSprite(rgb);
    glowSprite(hot(rgb, 0.6));
  }

  let cueIndex = 0;
  let clock = 0;
  let width = 0;
  let height = 0;
  let frameId = 0;
  let sleepTimer = 0;
  let lastTime = 0;
  let stopped = false;
  let sky = null;
  let sparkLimit = MAX_SPARKS;
  let openingDone = false;

  /**
   * The free sky above the panel, within the part of the picture on screen.
   * The canvas only covers the sky, down to where sinking stars burn out.
   */
  function measureSky() {
    const card = picture.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const left = clamp(-card.left, 0, card.width);
    const right = clamp(viewportWidth - card.left, 0, card.width);
    const top = clamp(-card.top, 0, card.height) + card.height * 0.03;
    const horizonTop = horizon ? horizon.getBoundingClientRect().top - card.top : card.height * 0.3;
    const bottom = Math.max(horizonTop, top + card.height * 0.14);
    const skyWidth = Math.max(right - left, 1);
    const radius = clamp(Math.min(bottom - top, skyWidth * 0.28), 52, 320);
    const fadeTo = bottom + card.height * 0.1;
    return {
      cardWidth: card.width,
      canvasHeight: Math.min(card.height, Math.ceil(fadeTo)),
      left,
      width: skyWidth,
      top,
      height: bottom - top,
      // Stars sinking past the panel's top burn out, as if behind the village.
      fadeFrom: bottom - card.height * 0.03,
      fadeTo,
      launchY: bottom + card.height * 0.06,
      radius,
      scale: clamp(radius / 150, 0.5, 1.6),
      // Fewer stars on small skies (they'd crowd) and slower devices.
      quality: clamp(Math.sqrt(skyWidth * card.height) / 1000, 0.55, 1) * lowPower,
    };
  }

  function resize() {
    if (!picture.clientWidth || !picture.clientHeight) return;
    sky = measureSky();
    sparkLimit = Math.round(MAX_SPARKS * sky.quality);
    const nextWidth = sky.cardWidth;
    const nextHeight = sky.canvasHeight;
    canvas.style.height = `${nextHeight}px`;
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      MAX_DPR,
      Math.sqrt(MAX_PIXELS / (nextWidth * nextHeight)),
    );
    const pixelWidth = Math.round(nextWidth * dpr);
    const pixelHeight = Math.round(nextHeight * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(pixelWidth / nextWidth, 0, 0, pixelHeight / nextHeight, 0, 0);
    width = nextWidth;
    height = nextHeight;
  }

  /** 1 in the open sky, 0 once below the panel's top edge. */
  const horizonFade = (y) => 1 - smoothstep(sky.fadeFrom, sky.fadeTo, y);

  function launch(cue) {
    const burstX = sky.left + sky.width * cue.x;
    const burstY = sky.top + sky.height * (cue.y ?? rand(0.3, 0.72));
    // A fan's rockets all leave from one point; others rise almost straight.
    const startX = cue.fromX === undefined
      ? burstX + rand(-0.05, 0.05) * sky.width
      : sky.left + sky.width * cue.fromX;
    const flight = cue.fromX === undefined ? rand(1, 1.35) : 1.15;
    const gravity = (2 * (sky.launchY - burstY)) / (flight * flight);
    rockets.push({
      x: startX,
      y: sky.launchY,
      vx: (burstX - startX) / flight,
      vy: -gravity * flight,
      gravity,
      age: 0,
      flight,
      sparkCredit: 0,
      cue: { ...cue, radius: sky.radius * (cue.size ?? 1) * rand(0.85, 1.12) },
    });
  }

  function addSpark(spark) {
    if (sparks.length < sparkLimit) sparks.push(spark);
  }

  function makeStar(type, historyLength, x, y, vx, vy) {
    return {
      x,
      y,
      vx,
      vy,
      age: 0,
      life: rand(type.life[0], type.life[1]),
      alpha: 0,
      hx: new Float32Array(historyLength),
      hy: new Float32Array(historyLength),
      hn: 0,
      hi: 0,
      crackleAt: type.crackle ? rand(0.55, 0.9) : 2,
      strobe: Boolean(type.strobe) && Math.random() < type.strobe,
      phase: rand(0, 2),
      emberCredit: Math.random(),
    };
  }

  /** A shell's stars: one colour, one type. Created empty when `count` is 0. */
  function createGroup(type, rgb, x, y, vx, vy, radius, count) {
    const historyLength = Math.max(2, Math.round(type.trail / HISTORY_STEP));
    const tilt = Math.cos(rand(0.15, 1.25));
    const turn = rand(0, TAU);
    const stars = [];
    for (let i = 0; i < count; i++) {
      let dx;
      let dy;
      if (type.ring || type.split) {
        // A ring seen at an angle: an ellipse, turned at random. A crossette's
        // few stars are spread evenly the same way, flat on.
        const a = (i / count) * TAU + rand(-0.04, 0.04);
        const ex = Math.cos(a);
        const ey = Math.sin(a) * (type.ring ? tilt : 1);
        dx = ex * Math.cos(turn) - ey * Math.sin(turn);
        dy = ex * Math.sin(turn) + ey * Math.cos(turn);
      } else {
        // A sphere of stars seen from afar: denser towards its rim.
        const z = rand(-1, 1);
        const a = rand(0, TAU);
        const r = Math.sqrt(1 - z * z);
        dx = r * Math.cos(a);
        dy = r * Math.sin(a);
      }
      const speed = radius * type.drag * rand(0.9, 1.04);
      stars.push(makeStar(type, historyLength, x, y, vx * 0.3 + dx * speed, vy * 0.3 + dy * speed));
    }
    const group = {
      type,
      rgb,
      stroke: `rgb(${rgb})`,
      sprite: starSprite(rgb),
      radius,
      gravity: type.gravity * radius,
      historyLength,
      historyCredit: 0,
      lineWidth: Math.max(1.2, 2 * sky.scale) * (type.width ?? 1),
      headSize: Math.max(5, 9 * sky.scale) * (type.head ?? 1),
      stars,
      alive: count,
      branches: null,
    };
    groups.push(group);
    return group;
  }

  /** A crossette star bursting into four, with a crack of light. */
  function split(star, group) {
    const type = SHELLS[group.type.split];
    group.branches ??= createGroup(type, group.rgb, 0, 0, 0, 0, group.radius * type.size, 0);
    const branches = group.branches;
    const speed = branches.radius * type.drag;
    const turn = rand(0, TAU);
    for (let i = 0; i < 4; i++) {
      const a = turn + (i * TAU) / 4;
      branches.stars.push(makeStar(type, branches.historyLength, star.x, star.y, star.vx * 0.2 + Math.cos(a) * speed, star.vy * 0.2 + Math.sin(a) * speed));
    }
    branches.alive += 4;
    flashes.push({ x: star.x, y: star.y, r: branches.radius * 0.4, age: 0, life: 0.12, alpha: 0.7, sprite: glowSprite(hot(group.rgb, 0.6)) });
  }

  function burst(rocket) {
    const { cue } = rocket;
    const type = SHELLS[cue.type];
    const colour = cue.colour ?? pickWeighted(type.colours ? type.colours.map((c) => [c, 1]) : PALETTE);
    const rgb = COLOURS[colour];
    const { x, y, vx, vy } = rocket;
    const count = Math.round(randInt(type.count[0], type.count[1]) * sky.quality);

    createGroup(type, rgb, x, y, vx, vy, cue.radius, count);
    if (type.pistil && Math.random() < type.pistil) {
      // A small inner sphere in another colour.
      let inner = pickWeighted(PALETTE);
      while (inner === colour) inner = pickWeighted(PALETTE);
      createGroup(type, COLOURS[inner], x, y, vx, vy, cue.radius * 0.42, Math.round(count * 0.4));
    }

    // The bang, and the light it throws across the sky.
    flashes.push({ x, y, r: cue.radius * 0.6, age: 0, life: 0.24, alpha: 0.95, sprite: glowSprite(hot(rgb, 0.6)) });
    flashes.push({ x, y, r: cue.radius * 3, age: 0, life: 1.2, alpha: 0.2, sprite: glowSprite(rgb) });
  }

  function crackle(star, group) {
    const sprite = starSprite(CRACKLE_COLOUR);
    const reach = group.radius * 0.32;
    for (let i = randInt(4, 7); i > 0; i--) {
      addSpark({
        x: star.x + rand(-0.06, 0.06) * group.radius,
        y: star.y + rand(-0.06, 0.06) * group.radius,
        vx: rand(-1, 1) * reach,
        vy: rand(-1, 1) * reach,
        age: -rand(0, 0.12),
        life: rand(0.05, 0.18),
        size: group.headSize * rand(0.55, 0.9),
        alpha: 1,
        power: 3,
        drag: 6,
        gravity: 0,
        sprite,
      });
    }
  }

  function ember(star, group) {
    addSpark({
      x: star.x,
      y: star.y,
      vx: star.vx * 0.12 + rand(-6, 6) * sky.scale,
      vy: star.vy * 0.12 + rand(-4, 8) * sky.scale,
      age: 0,
      life: rand(0.45, 1),
      size: group.headSize * rand(0.32, 0.5),
      alpha: 0.6 * star.alpha,
      power: 1.4,
      drag: 1.5,
      gravity: group.radius * 0.35,
      flicker: true,
      sprite: group.sprite,
    });
  }

  function update(dt) {
    for (let i = rockets.length - 1; i >= 0; i--) {
      const rocket = rockets[i];
      rocket.age += dt;
      rocket.vy += rocket.gravity * dt;
      rocket.x += rocket.vx * dt;
      rocket.y += rocket.vy * dt;
      rocket.sparkCredit += 70 * sky.quality * dt;
      for (; rocket.sparkCredit >= 1; rocket.sparkCredit--) {
        addSpark({
          x: rocket.x,
          y: rocket.y,
          vx: -rocket.vx * 0.1 + rand(-14, 14) * sky.scale,
          vy: rand(15, 55) * sky.scale,
          age: 0,
          life: rand(0.2, 0.5),
          size: rand(2, 3) * sky.scale,
          alpha: 0.75 * Math.min(1, rocket.age / 0.3),
          power: 1.5,
          drag: 2,
          gravity: 60 * sky.scale,
          flicker: true,
          sprite: rocketSprite,
        });
      }
      if (rocket.age >= rocket.flight) {
        rockets.splice(i, 1);
        burst(rocket);
      }
    }

    for (let i = groups.length - 1; i >= 0; i--) {
      const group = groups[i];
      const { type } = group;
      const damp = Math.exp(-type.drag * dt);
      group.historyCredit += dt;
      const record = group.historyCredit >= HISTORY_STEP;
      if (record) group.historyCredit = Math.min(group.historyCredit - HISTORY_STEP, HISTORY_STEP);

      let alive = 0;
      for (const star of group.stars) {
        if (star.age >= star.life) continue;
        if (record) {
          star.hx[star.hi] = star.x;
          star.hy[star.hi] = star.y;
          star.hi = (star.hi + 1) % group.historyLength;
          if (star.hn < group.historyLength) star.hn++;
        }
        star.vx *= damp;
        star.vy = star.vy * damp + group.gravity * dt;
        star.x += star.vx * dt;
        star.y += star.vy * dt;
        star.age += dt;
        // A crossette's stars burn at full brightness until they split.
        star.alpha = (type.split ? Math.min(1, star.age * 20) : starAlpha(star)) * horizonFade(star.y);

        if (type.split && star.age >= star.life) {
          if (star.alpha > 0.05) split(star, group);
          continue;
        }
        if (star.age >= star.crackleAt * star.life) {
          crackle(star, group);
          star.age = star.life;
          continue;
        }
        if (type.embers && star.alpha > 0.02) {
          star.emberCredit += type.embers * sky.quality * dt;
          for (; star.emberCredit >= 1; star.emberCredit--) ember(star, group);
        }
        alive++;
      }
      group.alive = alive;
      if (!alive) groups.splice(i, 1);
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i];
      spark.age += dt;
      if (spark.age >= spark.life) {
        sparks[i] = sparks[sparks.length - 1];
        sparks.pop();
        continue;
      }
      if (spark.age < 0) continue;
      const damp = Math.exp(-spark.drag * dt);
      spark.vx *= damp;
      spark.vy = spark.vy * damp + spark.gravity * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
    }

    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt;
      if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1);
    }
  }

  /** Part `chunk` of `chunks` of a star's trail, oldest to newest, ending at the star. */
  function traceTrail(star, length, chunk, chunks) {
    const points = star.hn + 1;
    if (points < 2) return;
    const from = Math.floor((chunk * (points - 1)) / chunks);
    const to = Math.floor(((chunk + 1) * (points - 1)) / chunks);
    if (to <= from) return;
    const oldest = star.hi - star.hn + length;
    for (let k = from; k <= to; k++) {
      let x = star.x;
      let y = star.y;
      if (k < star.hn) {
        const index = (oldest + k) % length;
        x = star.hx[index];
        y = star.hy[index];
      }
      if (k === from) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }

  function drawGroup(group) {
    for (const band of bands) band.length = 0;
    for (const star of group.stars) {
      if (star.age >= star.life || star.alpha <= 0.01) continue;
      bands[Math.min(BANDS - 1, Math.floor(star.alpha * BANDS))].push(star);
    }

    // Trails, thin and faint at the tail, brighter towards the star.
    const { chunks } = group.type;
    ctx.strokeStyle = group.stroke;
    for (let b = 0; b < BANDS; b++) {
      const members = bands[b];
      if (!members.length) continue;
      const level = (b + 1) / BANDS;
      for (let c = 0; c < chunks; c++) {
        const along = (c + 1) / chunks;
        ctx.globalAlpha = level * TRAIL_ALPHA * along ** 1.5;
        ctx.lineWidth = group.lineWidth * (0.4 + 0.6 * along);
        ctx.beginPath();
        for (const star of members) traceTrail(star, group.historyLength, c, chunks);
        ctx.stroke();
      }
    }

    // The stars themselves.
    for (const members of bands) {
      for (const star of members) {
        let alpha = star.alpha;
        if (star.strobe && star.age > star.life * 0.45 && (star.age * 14 + star.phase) % 2 > 1) alpha *= 0.12;
        const size = group.headSize * (0.55 + 0.45 * star.alpha);
        ctx.globalAlpha = alpha;
        ctx.drawImage(group.sprite, star.x - size, star.y - size, size * 2, size * 2);
      }
    }
  }

  function draw() {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const flash of flashes) {
      if (flash.life < 0.5) continue;
      ctx.globalAlpha = flash.alpha * (1 - flash.age / flash.life) ** 2;
      ctx.drawImage(flash.sprite, flash.x - flash.r, flash.y - flash.r, flash.r * 2, flash.r * 2);
    }

    for (const spark of sparks) {
      if (spark.age < 0) continue;
      let alpha = spark.alpha * (1 - spark.age / spark.life) ** spark.power * horizonFade(spark.y);
      if (spark.flicker) alpha *= rand(0.55, 1);
      ctx.globalAlpha = alpha;
      ctx.drawImage(spark.sprite, spark.x - spark.size, spark.y - spark.size, spark.size * 2, spark.size * 2);
    }

    for (const group of groups) drawGroup(group);

    for (const rocket of rockets) {
      const size = 4 * sky.scale;
      ctx.globalAlpha = Math.min(1, rocket.age / 0.3) * horizonFade(rocket.y) * rand(0.75, 1);
      ctx.drawImage(rocketSprite, rocket.x - size, rocket.y - size, size * 2, size * 2);
    }

    for (const flash of flashes) {
      if (flash.life >= 0.5) continue;
      ctx.globalAlpha = flash.alpha * (1 - flash.age / flash.life) ** 2;
      ctx.drawImage(flash.sprite, flash.x - flash.r, flash.y - flash.r, flash.r * 2, flash.r * 2);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function runCues() {
    while (cueIndex < cues.length && cues[cueIndex].t <= clock) launch(cues[cueIndex++]);
    if (cueIndex === cues.length) {
      // After the opening's golden crown, a breath; then the show goes on.
      const gap = openingDone ? rand(0.6, 1.6) / density : 3.5;
      openingDone = true;
      cues.push(...ambientCues(cues[cues.length - 1].t + gap, density));
      if (cueIndex > 64) {
        cues.splice(0, cueIndex);
        cueIndex = 0;
      }
    }
  }

  const quiet = () => !rockets.length && !groups.length && !sparks.length && !flashes.length;

  function frame(time) {
    frameId = 0;
    const dt = lastTime ? Math.min((time - lastTime) / 1000, MAX_FRAME_SECONDS) : 0;
    lastTime = time;
    clock += dt;
    if (!width) resize();
    if (width) {
      runCues();
      update(dt);
      draw();
    }

    // Nothing in the air and the next shell a while off: sleep until then.
    const wait = cues[cueIndex].t - clock;
    if (quiet() && wait > 0.5) {
      ctx.clearRect(0, 0, width, height);
      lastTime = 0;
      sleepTimer = window.setTimeout(() => {
        sleepTimer = 0;
        clock = cues[cueIndex].t - 0.05;
        frameId = window.requestAnimationFrame(frame);
      }, (wait - 0.05) * 1000);
      return;
    }
    frameId = window.requestAnimationFrame(frame);
  }

  // The picture and the panel can change size (rotation, fonts loading, toolbars).
  let resizeFrame = 0;
  const scheduleResize = () => {
    window.cancelAnimationFrame(resizeFrame);
    resizeFrame = window.requestAnimationFrame(resize);
  };
  const resizeObserver = new ResizeObserver(scheduleResize);
  resizeObserver.observe(picture);
  if (horizon) resizeObserver.observe(horizon);
  window.addEventListener('resize', scheduleResize);

  resize();
  frameId = window.requestAnimationFrame(frame);

  return function stop() {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(frameId);
    window.cancelAnimationFrame(resizeFrame);
    window.clearTimeout(sleepTimer);
    resizeObserver.disconnect();
    window.removeEventListener('resize', scheduleResize);
    // Release the backing store.
    canvas.width = 0;
    canvas.height = 0;
    canvas.style.removeProperty('height');
  };
}
