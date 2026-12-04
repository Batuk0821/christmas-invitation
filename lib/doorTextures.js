/**
 * Pre-rendered canvas textures for the door scene.
 *
 * Why: the entry/return camera scales the doorway up to ~6× (more on wide
 * screens). Browsers re-rasterise ordinary DOM paint (photos, gradients,
 * shadows, masks) at each new scale, and while zooming OUT they cannot keep up:
 * on high-DPI screens whole areas stayed unpainted (dark blocks) and frames
 * stalled. A <canvas> is composited as a GPU texture, so scaling it is free.
 *
 * Each texture is drawn from the computed CSS of the element it replaces (its
 * gradients, masks, shadows, clip paths), so CSS stays the single source of the
 * look and the swap is invisible. The swap is made per element: an element
 * whose texture was drawn gets `data-painted`, which hides its CSS paint (see
 * DoorEntrance.module.css). Any texture that could not be drawn leaves its CSS
 * paint showing, so a failure never blanks part of the scene. Until the
 * textures are drawn (and without JavaScript) the CSS paint is shown.
 * Client-only.
 */

/** Door leaf in the 1122×1402 architecture photo (see DoorEntrance.module.css). */
const LEAF_SOURCE = { x: 355, y: 222, width: 425, height: 950 };
/** Extra room around the light spill so its blur is not clipped. */
export const SPILL_MARGIN = 24;

/* ---------- Images ---------- */

const imagePromises = new Map();
const loadedImages = new Map();

/** Loads and decodes an image once; later calls share the result. */
export function loadImage(src) {
  let promise = imagePromises.get(src);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    })
      .then((img) => (img.decode ? img.decode().then(() => img, () => img) : img))
      .then((img) => {
        loadedImages.set(src, img);
        return img;
      });
    promise.catch(() => imagePromises.delete(src));
    imagePromises.set(src, promise);
  }
  return promise;
}

export const getLoadedImage = (src) => loadedImages.get(src) ?? null;

/* ---------- CSS value parsing (computed styles) ---------- */

/** Splits on commas that are not inside parentheses. */
function splitTopLevel(value) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '(') depth++;
    else if (char === ')') depth--;
    else if (char === ',' && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}

let colorContext = null;
/** Any CSS colour → [r, g, b, a] (0–255, 0–1). */
function parseColor(text) {
  const match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(text.trim());
  if (match) {
    let alpha = match[4] === undefined ? 1 : parseFloat(match[4]);
    if (match[4]?.endsWith('%')) alpha /= 100;
    return [+match[1], +match[2], +match[3], alpha];
  }
  // Anything else (hex, keywords): let the canvas normalise it.
  colorContext ??= document.createElement('canvas').getContext('2d');
  colorContext.fillStyle = '#000';
  colorContext.fillStyle = text;
  const normalised = colorContext.fillStyle;
  if (normalised.startsWith('#')) {
    const n = parseInt(normalised.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  return normalised === text ? [0, 0, 0, 0] : parseColor(normalised);
}

const COLOR_RE = /^(rgba?\([^)]*\)|#[0-9a-f]{3,8}|[a-z]+)\s*(.*)$/i;

/** Colour stops of a gradient's argument list (after any shape/direction argument). */
function parseStops(args) {
  const stops = [];
  for (const arg of args) {
    const match = COLOR_RE.exec(arg);
    if (!match) continue;
    const color = parseColor(match[1]);
    const positions = match[2].split(/\s+/).filter(Boolean);
    if (positions.length === 0) stops.push({ color, position: null });
    positions.forEach((position) => stops.push({ color, position }));
  }
  return stops;
}

const SIDE_ANGLES = { top: 0, right: 90, bottom: 180, left: 270 };

function parseAngle(arg) {
  const match = /^(-?[\d.]+)(deg|rad|turn|grad)$/.exec(arg);
  if (match) {
    const value = parseFloat(match[1]);
    return { deg: value, rad: (value * 180) / Math.PI, turn: value * 360, grad: value * 0.9 }[match[2]];
  }
  const side = /^to\s+(top|right|bottom|left)$/.exec(arg);
  return side ? SIDE_ANGLES[side[1]] : null;
}

/** "linear-gradient(...)" → { angle, stops } or null. */
function parseLinearGradient(layer) {
  const match = /^linear-gradient\((.*)\)$/s.exec(layer);
  if (!match) return null;
  const args = splitTopLevel(match[1]);
  const angle = parseAngle(args[0]);
  return { angle: angle ?? 180, stops: parseStops(angle === null ? args : args.slice(1)) };
}

/** Box shadows → [{ color, x, y, blur, spread, inset }]. */
function parseShadows(value) {
  if (!value || value === 'none') return [];
  return splitTopLevel(value).map((shadow) => {
    const inset = /\binset\b/.test(shadow);
    const colorMatch = /rgba?\([^)]*\)|#[0-9a-f]{3,8}/i.exec(shadow);
    const color = colorMatch ? parseColor(colorMatch[0]) : [0, 0, 0, 1];
    const lengths = shadow
      .replace(colorMatch?.[0] ?? '', '')
      .replace('inset', '')
      .trim()
      .split(/\s+/)
      .map(parseFloat)
      .filter((n) => !Number.isNaN(n));
    const [x = 0, y = 0, blur = 0, spread = 0] = lengths;
    return { color, x, y, blur, spread, inset };
  });
}

/** "polygon(0px 0px, 100% 4%, …)" → [[x, y], …] in px for a w×h box. */
function parsePolygon(value, width, height) {
  const match = /^polygon\((.*)\)$/.exec(value || '');
  if (!match) return null;
  const length = (token, size) => (token.endsWith('%') ? (parseFloat(token) / 100) * size : parseFloat(token));
  return splitTopLevel(match[1]).map((pair) => {
    const [x, y] = pair.split(/\s+/);
    return [length(x, width), length(y, height)];
  });
}

const rgba = ([r, g, b, a]) => `rgba(${r}, ${g}, ${b}, ${a})`;

/* ---------- Painting ---------- */

/**
 * Adds stops the way CSS interpolates them (premultiplied alpha): a fully
 * transparent stop takes the colour of its neighbours, so fades don't darken.
 */
function addStops(gradient, stops, lineLength) {
  const positions = stops.map(({ position }) => {
    if (position === null) return null;
    return position.endsWith('%') ? parseFloat(position) / 100 : parseFloat(position) / lineLength;
  });
  if (positions[0] === null) positions[0] = 0;
  if (positions[positions.length - 1] === null) positions[positions.length - 1] = 1;
  for (let i = 1; i < positions.length; i++) {
    if (positions[i] !== null) {
      positions[i] = Math.max(positions[i], positions[i - 1]);
      continue;
    }
    let next = i + 1;
    while (positions[next] === null) next++;
    const step = (positions[next] - positions[i - 1]) / (next - i + 1);
    for (let k = i; k < next; k++) positions[k] = positions[k - 1] + step;
  }

  stops.forEach(({ color }, i) => {
    const offset = Math.min(1, Math.max(0, positions[i]));
    if (color[3] > 0) {
      gradient.addColorStop(offset, rgba(color));
      return;
    }
    const before = stops.slice(0, i).reverse().find((s) => s.color[3] > 0)?.color;
    const after = stops.slice(i + 1).find((s) => s.color[3] > 0)?.color;
    if (before) gradient.addColorStop(offset, rgba([...before.slice(0, 3), 0]));
    if (after && (!before || after.join() !== before.join())) gradient.addColorStop(offset, rgba([...after.slice(0, 3), 0]));
    if (!before && !after) gradient.addColorStop(offset, 'rgba(0, 0, 0, 0)');
  });
}

/** Fills a w×h box at (x, y) with a parsed CSS linear gradient. */
function fillLinearGradient(ctx, x, y, width, height, { angle, stops }) {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const length = Math.abs(width * dx) + Math.abs(height * dy);
  const cx = x + width / 2;
  const cy = y + height / 2;
  const gradient = ctx.createLinearGradient(
    cx - (dx * length) / 2,
    cy - (dy * length) / 2,
    cx + (dx * length) / 2,
    cy + (dy * length) / 2,
  );
  addStops(gradient, stops, length);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);
}

/** Paints CSS background layers (bottom first). `drawUrl` handles url() layers. */
function paintBackground(ctx, width, height, backgroundImage, drawUrl) {
  if (!backgroundImage || backgroundImage === 'none') return;
  splitTopLevel(backgroundImage)
    .reverse()
    .forEach((layer) => {
      if (layer.startsWith('url(')) drawUrl?.();
      else {
        const gradient = parseLinearGradient(layer);
        if (gradient) fillLinearGradient(ctx, 0, 0, width, height, gradient);
      }
    });
}

/** Multiplies the drawn alpha by a CSS mask-image (a single linear gradient). */
function applyMask(ctx, width, height, maskImage) {
  if (!maskImage || maskImage === 'none') return;
  const gradient = parseLinearGradient(splitTopLevel(maskImage)[0]);
  if (!gradient) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  fillLinearGradient(ctx, 0, 0, width, height, gradient);
  ctx.restore();
}

/**
 * CSS inset box shadows inside a w×h box at (x, y). The shadow-casting frame is
 * drawn far outside the canvas and only its offset shadow lands in the box.
 * Canvas shadow offsets and blur are in device pixels (`scale`).
 */
function paintInsetShadows(ctx, x, y, width, height, shadows, scale) {
  const far = 100000;
  shadows
    .filter((shadow) => shadow.inset)
    .reverse()
    .forEach(({ color, x: ox, y: oy, blur, spread }) => {
      const pad = blur * 3 + Math.abs(ox) + Math.abs(oy) + spread + 10;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      ctx.beginPath();
      ctx.rect(x - pad + far, y - pad, width + pad * 2, height + pad * 2);
      ctx.rect(x + ox + spread + far, y + oy + spread, Math.max(0, width - spread * 2), Math.max(0, height - spread * 2));
      ctx.shadowColor = rgba(color);
      ctx.shadowBlur = blur * scale;
      ctx.shadowOffsetX = -far * scale;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = '#000';
      ctx.fill('evenodd');
      ctx.restore();
    });
}

/** Draws `img` scaled to cover a w×h box, centred (background-size: cover). */
function drawCover(ctx, img, width, height) {
  const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
}

/** Whether this browser supports `ctx.filter` (Safari before 18 does not). */
const hasCanvasFilters = (ctx) => typeof ctx.filter === 'string';

/** Frees a scratch canvas at once (iOS counts canvas memory until garbage collection). */
function release(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Draws `source` blurred into the rect, without canvas filters: it is shrunk
 * until one pixel spans about the blur radius, then enlarged again in
 * doublings. Each bilinear pass is a small tent filter, so the result is a
 * smooth, Gaussian-like blur. Used where `ctx.filter` is unsupported (Safari),
 * so the blur never has to be redone by CSS while the camera moves.
 * The rect and `radius` are in the context's current units.
 */
function drawBlurred(ctx, source, x, y, width, height, radius) {
  const unit = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
  const smallWidth = Math.max(2, Math.round(width / radius));
  const smallHeight = Math.max(2, Math.round(height / radius));
  const finalWidth = width * unit;
  const finalHeight = height * unit;
  const scratch = [];
  let current = source;
  let currentWidth = source.naturalWidth || source.width;
  let currentHeight = source.naturalHeight || source.height;

  const resample = (w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(current, 0, 0, currentWidth, currentHeight, 0, 0, w, h);
    scratch.push(canvas);
    current = canvas;
    currentWidth = w;
    currentHeight = h;
  };

  while (currentWidth / 2 > smallWidth || currentHeight / 2 > smallHeight) {
    resample(Math.max(smallWidth, Math.round(currentWidth / 2)), Math.max(smallHeight, Math.round(currentHeight / 2)));
  }
  if (currentWidth !== smallWidth || currentHeight !== smallHeight) resample(smallWidth, smallHeight);
  while (currentWidth * 2 < finalWidth && currentHeight * 2 < finalHeight) resample(currentWidth * 2, currentHeight * 2);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(current, 0, 0, currentWidth, currentHeight, x, y, width, height);
  ctx.restore();
  scratch.forEach(release);
}

/** The first `brightness(n)` of a CSS filter list, or 1. */
function filterBrightness(filter) {
  const match = /brightness\(([\d.]+)(%?)\)/.exec(filter || '');
  if (!match) return 1;
  return match[2] ? parseFloat(match[1]) / 100 : parseFloat(match[1]);
}

/**
 * Whether the canvas really holds the drawing: its centre pixel is not
 * transparent. A canvas whose memory was refused or lost draws nothing,
 * without throwing.
 */
function holdsDrawing(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx || ctx.isContextLost?.()) return false;
  return ctx.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3] > 0;
}

/** Sizes a texture canvas for a css-pixel box and returns its context in css pixels. */
function prepare(canvas, width, height, scale) {
  const pixelWidth = Math.max(1, Math.round(width * scale));
  const pixelHeight = Math.max(1, Math.round(height * scale));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d', { alpha: true });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pixelWidth, pixelHeight);
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/* ---------- The scene ---------- */

/** Textures the scene cannot do without; the others may fall back to their CSS paint. */
const ESSENTIAL = new Set(['ambient', 'photo', 'front', 'art']);
/** Textures checked for a real drawing after painting (they are opaque at the centre). */
const VERIFIED = new Set(['photo', 'front', 'art']);

const textureCanvases = (gate) => [...gate.querySelectorAll('canvas[data-texture]')];

/** Shows the CSS paint of the whole scene again (for example after the textures were lost). */
export function clearDoorTextures(gate) {
  textureCanvases(gate).forEach((canvas) => canvas.parentElement?.removeAttribute('data-painted'));
  gate.removeAttribute('data-textured');
}

/** Whether the drawn textures are still there (phones can drop canvas memory, e.g. in the background). */
export function doorTexturesIntact(gate) {
  try {
    return textureCanvases(gate)
      .filter((canvas) => VERIFIED.has(canvas.dataset.texture) && canvas.parentElement?.hasAttribute('data-painted'))
      .every(holdsDrawing);
  } catch {
    return false;
  }
}

/**
 * Draws every `canvas[data-texture]` in the gate from the computed style of its
 * parent element. Each parent whose texture was drawn gets `data-painted`,
 * which hides the CSS paint the texture replaces (see DoorEntrance.module.css);
 * the others keep their CSS paint. The gate gets `data-textured` when every
 * texture was drawn.
 *
 * @param gate   the gate element
 * @param photo  the decoded architecture photograph
 * @param art    a loaded <img> of the invitation artwork currently in use
 * @param scale  device pixels per css pixel to render at
 * @returns whether the essential textures (photo, door, view through it) were drawn
 */
export function paintDoorTextures(gate, { photo, art, scale }) {
  const canvases = textureCanvases(gate);

  // Read the CSS being replaced: with the marks removed, computed styles show
  // the original paint. This all happens before the next frame is drawn.
  clearDoorTextures(gate);
  const jobs = canvases.map((canvas) => {
    const element = canvas.parentElement;
    const style = getComputedStyle(element);
    const job = {
      canvas,
      kind: canvas.dataset.texture,
      width: element.offsetWidth,
      height: element.offsetHeight,
      backgroundImage: style.backgroundImage,
      backgroundColor: style.backgroundColor,
      maskImage: style.maskImage || style.webkitMaskImage,
      shadows: parseShadows(style.boxShadow),
    };
    if (job.kind === 'field') {
      // The blurred backdrop (components/Ambient.jsx): a stretched, filtered
      // picture bleeding past the field, with a vignette over it.
      const ambient = element.querySelector(':scope > :not(canvas)');
      const img = ambient?.querySelector('img');
      if (ambient && img) {
        job.ambient = {
          x: ambient.offsetLeft,
          y: ambient.offsetTop,
          width: ambient.offsetWidth,
          height: ambient.offsetHeight,
          filter: getComputedStyle(img).filter,
          vignette: getComputedStyle(ambient, '::after').backgroundImage,
        };
      }
    }
    if (job.kind === 'depth') {
      job.shapes = [...element.querySelectorAll('[data-shape]')].map((shape) => {
        const s = getComputedStyle(shape);
        return {
          x: shape.offsetLeft,
          y: shape.offsetTop,
          width: shape.offsetWidth,
          height: shape.offsetHeight,
          clipPath: s.clipPath,
          backgroundImage: s.backgroundImage,
          shadows: parseShadows(s.boxShadow),
          borderBottom: parseFloat(s.borderBottomWidth) || 0,
          borderBottomColor: parseColor(s.borderBottomColor),
        };
      });
    }
    return job;
  });

  let complete = true;
  let essential = true;
  for (const job of jobs) {
    let painted = false;
    try {
      painted = paintTexture(job, { photo, art, scale }) && (!VERIFIED.has(job.kind) || holdsDrawing(job.canvas));
    } catch {
      painted = false; // e.g. the browser refused the canvas memory
    }
    if (painted) {
      job.canvas.parentElement.setAttribute('data-painted', '');
    } else {
      // Keep this element's CSS paint and free whatever the canvas holds.
      release(job.canvas);
      complete = false;
      if (ESSENTIAL.has(job.kind)) essential = false;
    }
  }
  gate.toggleAttribute('data-textured', complete);
  return essential;
}

/** "radial-gradient(70% 85% at 50% 50%, …)" (explicit radii) into a w×h box. */
function fillRadialGradient(ctx, width, height, layer) {
  const inner = /^radial-gradient\((.*)\)$/s.exec(layer)?.[1];
  if (!inner) return;
  const args = splitTopLevel(inner);
  const shape = /^(?:ellipse\s+)?([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.]+)%\s+([\d.]+)%$/.exec(args[0]);
  if (!shape) return;
  const [rx, ry, cx, cy] = shape.slice(1).map(Number);
  ctx.save();
  ctx.translate((cx / 100) * width, (cy / 100) * height);
  ctx.scale((rx / 100) * width, (ry / 100) * height);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  addStops(gradient, parseStops(args.slice(1)), 1);
  ctx.fillStyle = gradient;
  ctx.fillRect(-10, -10, 20, 20);
  ctx.restore();
}

/** Scales the lengths in a CSS filter list (blur radii) by `scale`. */
const scaleFilter = (filter, scale) => filter.replace(/blur\(([\d.]+)px\)/g, (_, px) => `blur(${px * scale}px)`);

/** Paints one texture; returns false if it could not (the CSS paint then stays). */
function paintTexture(job, { photo, art, scale }) {
  const { canvas, kind, width, height } = job;
  if (!width || !height) return false;

  switch (kind) {
    case 'ambient': {
      const ctx = prepare(canvas, width, height, scale);
      paintBackground(ctx, width, height, job.backgroundImage, () => drawCover(ctx, photo, width, height));
      applyMask(ctx, width, height, job.maskImage);
      break;
    }
    case 'photo': {
      const ctx = prepare(canvas, width, height, scale);
      paintBackground(ctx, width, height, job.backgroundImage, () => ctx.drawImage(photo, 0, 0, width, height));
      applyMask(ctx, width, height, job.maskImage);
      break;
    }
    case 'gradient': {
      // Smooth gradients only: half resolution is indistinguishable and saves memory.
      const ctx = prepare(canvas, width, height, Math.max(0.5, scale / 2));
      paintBackground(ctx, width, height, job.backgroundImage);
      break;
    }
    case 'box': {
      // A plain box: background colour and gradients, then inset shadows.
      const ctx = prepare(canvas, width, height, scale);
      const [r, g, b, a] = parseColor(job.backgroundColor);
      if (a > 0) {
        ctx.fillStyle = rgba([r, g, b, a]);
        ctx.fillRect(0, 0, width, height);
      }
      paintBackground(ctx, width, height, job.backgroundImage);
      paintInsetShadows(ctx, 0, 0, width, height, job.shadows, ctx.getTransform().a);
      break;
    }
    case 'depth': {
      const ctx = prepare(canvas, width, height, scale);
      for (const shape of job.shapes) {
        ctx.save();
        ctx.translate(shape.x, shape.y);
        const points = parsePolygon(shape.clipPath, shape.width, shape.height);
        if (points) {
          ctx.beginPath();
          points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
          ctx.closePath();
          ctx.clip();
        }
        paintBackground(ctx, shape.width, shape.height, shape.backgroundImage);
        paintInsetShadows(ctx, 0, 0, shape.width, shape.height, shape.shadows, ctx.getTransform().a);
        if (shape.borderBottom && shape.borderBottomColor[3] > 0) {
          ctx.fillStyle = rgba(shape.borderBottomColor);
          ctx.fillRect(0, shape.height - shape.borderBottom, shape.width, shape.borderBottom);
        }
        ctx.restore();
      }
      break;
    }
    case 'front': {
      const ctx = prepare(canvas, width, height, scale);
      const { x, y, width: w, height: h } = LEAF_SOURCE;
      ctx.drawImage(photo, x, y, w, h, 0, 0, width, height);
      break;
    }
    case 'spill': {
      // radial-gradient(ellipse farthest-corner at center top, …) + filter: blur(8px).
      const m = SPILL_MARGIN;
      const ctx = prepare(canvas, width + m * 2, height + m * 2, scale);
      const layer = splitTopLevel(job.backgroundImage)[0] ?? '';
      const inner = /^radial-gradient\((.*)\)$/s.exec(layer)?.[1];
      if (!inner) break;
      const args = splitTopLevel(inner);
      const stops = parseStops(COLOR_RE.test(args[0]) && !/^at\b|ellipse|circle/.test(args[0]) ? args : args.slice(1));
      const rx = (Math.SQRT2 * width) / 2;
      const ry = Math.SQRT2 * height;
      const buffer = document.createElement('canvas');
      const bctx = prepare(buffer, width + m * 2, height + m * 2, scale);
      bctx.save();
      bctx.beginPath();
      bctx.rect(m, m, width, height);
      bctx.clip();
      bctx.translate(m + width / 2, m);
      bctx.scale(rx, ry);
      const gradient = bctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      addStops(gradient, stops, 1);
      bctx.fillStyle = gradient;
      bctx.fillRect(-width / 2 / rx, 0, width / rx, height / ry);
      bctx.restore();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const blur = 8 * (canvas.width / (width + m * 2));
      if (hasCanvasFilters(ctx)) {
        ctx.filter = `blur(${blur}px)`;
        ctx.drawImage(buffer, 0, 0);
        ctx.filter = 'none';
      } else {
        drawBlurred(ctx, buffer, 0, 0, canvas.width, canvas.height, blur);
      }
      release(buffer);
      break;
    }
    case 'field': {
      // Heavily blurred, so a quarter of the resolution is plenty.
      if (!job.ambient) return false;
      const fieldScale = Math.max(0.25, scale / 4);
      const ctx = prepare(canvas, width, height, fieldScale);
      const { x, y, width: w, height: h, filter, vignette } = job.ambient;
      const pixels = canvas.width / width;
      if (hasCanvasFilters(ctx)) {
        ctx.filter = scaleFilter(filter, pixels);
        ctx.drawImage(art, x, y, w, h);
        ctx.filter = 'none';
      } else {
        // Safari: blur by resampling, then the brightness as a multiply.
        const blur = parseFloat(/blur\(([\d.]+)px\)/.exec(filter)?.[1] ?? '0');
        if (blur > 0) drawBlurred(ctx, art, x, y, w, h, blur);
        else ctx.drawImage(art, x, y, w, h);
        const brightness = Math.round(Math.min(1, filterBrightness(filter)) * 255);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `rgb(${brightness}, ${brightness}, ${brightness})`;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(x, y);
      fillRadialGradient(ctx, w, h, splitTopLevel(vignette)[0] ?? '');
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#071628';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      return true;
    }
    case 'art': {
      // The portal is laid out at the invitation's full size before transforms.
      const ctx = prepare(canvas, width, height, scale);
      ctx.drawImage(art, 0, 0, width, height);
      applyMask(ctx, width, height, job.maskImage);
      break;
    }
    default:
      return false;
  }
  return true;
}
