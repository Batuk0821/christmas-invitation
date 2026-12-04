const SPRITE_SIZE = 64;

/** Cache the soft edges once instead of painting a gradient for every flake on every frame. */
export function createSnowflakeSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SPRITE_SIZE;
  const ctx = canvas.getContext('2d');
  const center = SPRITE_SIZE / 2;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(250,252,255,0.9)');
  gradient.addColorStop(0.7, 'rgba(230,240,255,0.25)');
  gradient.addColorStop(1, 'rgba(230,240,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  return canvas;
}
