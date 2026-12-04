"""Derive the landscape invitation artwork from the landscape design mockup.

The landscape mockup (references/desktop-reference.webp) carries a wrong
headline line ("Christmas баярп") and painted sample digits. This script:
  1. erases that gold headline line and its glow, refilling it from the glass;
  2. lifts the painted "Зул сарын баярт" lettering (with its glow) from the
     approved portrait artwork and adds it in the same place, at the
     landscape headline's size;
  3. erases the four painted sample digits so live digits can be drawn there.

Requires: Python 3, numpy, opencv-python-headless.
Usage:
  python scripts/derive-landscape-art.py references/desktop-reference.webp \\
      public/images/invitation-art-portrait.webp \\
      public/images/invitation-art-landscape.webp [preview-dir]
"""
import sys

import cv2
import numpy as np

desk_path, port_path, out_path = sys.argv[1:4]
preview_dir = sys.argv[4] if len(sys.argv) > 4 else None
D = cv2.imread(desk_path)
M = cv2.imread(port_path)
rng = np.random.default_rng(7)


def text_mask(reg, core_delta=22, glow_delta=7):
    """Letters (and their glow) that are brighter or warmer than the local glass."""
    f = reg.astype(np.float32)
    lum = 0.3 * f[..., 2] + 0.59 * f[..., 1] + 0.11 * f[..., 0]
    bg = cv2.medianBlur(lum.astype(np.uint8), 41).astype(np.float32)
    warm = (f[..., 2] - f[..., 0]) > 18
    m = (lum > bg + core_delta) | (warm & (lum > bg + glow_delta))
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    return m.astype(bool)


def regrain(clean, original, mask):
    """Give an inpainted (smooth) area the fine grain of the surrounding glass."""
    hp = original.astype(np.float32) - cv2.GaussianBlur(original, (0, 0), 1.2).astype(np.float32)
    ring = cv2.dilate(mask.astype(np.uint8), np.ones((15, 15), np.uint8)).astype(bool) & ~mask
    std = hp[ring].std(axis=0) if ring.any() else np.array([2, 2, 2])
    noise = rng.normal(0, 1, clean.shape).astype(np.float32) * std * 0.9
    out = clean.astype(np.float32)
    out[mask] += noise[mask]
    return np.clip(out, 0, 255).astype(np.uint8)


def erase(img, region, mask_fn, grow, radius):
    """Inpaint mask_fn(region) (grown by `grow` px) inside region of img."""
    x0, y0, x1, y1 = region
    reg = img[y0:y1, x0:x1].copy()
    m = mask_fn(reg).astype(np.uint8) * 255
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow)))
    clean = cv2.inpaint(reg, m, radius, cv2.INPAINT_TELEA)
    out = img.copy()
    out[y0:y1, x0:x1] = regrain(clean, reg, m > 0)
    return out


# 1. Erase the landscape gold headline line (its letters span y 327..409).
D1 = erase(D, (492, 320, 1152, 415), text_mask, 7, 7)

# 2. Lift "Зул сарын баярт" from the portrait art: letters minus the glass behind them.
x0, y0, x1, y1 = 100, 495, 842, 606
regM = M[y0:y1, x0:x1].copy()
mM = cv2.dilate(
    text_mask(regM).astype(np.uint8) * 255,
    cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)),
)
bgM = cv2.inpaint(regM, mM, 6, cv2.INPAINT_TELEA)
lettering = np.clip(regM.astype(np.float32) - bgM.astype(np.float32), 0, None)

# 3. Scale to the landscape line height (82px vs 95px) and add it, centred on the panel.
scale = 82 / 95
lettering = cv2.resize(lettering, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
ox = int(round(833 - (467 - x0) * scale))  # portrait line centre x = 467
oy = int(round(327 - (507 - y0) * scale))  # portrait line top y = 507
h, w = lettering.shape[:2]
D2 = D1.astype(np.float32)
D2[oy:oy + h, ox:ox + w] += lettering
D2 = np.clip(D2, 0, 255).astype(np.uint8)

# 4. Refill each painted digit's box from the clean glass around it (labels below stay).
for a, b in [(504, 589), (697, 782), (886, 970), (1079, 1154)]:
    def box(reg, a=a, b=b):
        m = np.zeros(reg.shape[:2], bool)
        m[626 - 612:690 - 612, 14:14 + (b - a)] = True
        return m

    D2 = erase(D2, (a - 14, 612, b + 14, 694), box, 1, 9)

cv2.imwrite(out_path, D2, [cv2.IMWRITE_WEBP_QUALITY, 92])
if preview_dir:
    cv2.imwrite(f'{preview_dir}/headline-before-after.png', np.vstack([D[240:540, 440:1230], D2[240:540, 440:1230]]))
    cv2.imwrite(f'{preview_dir}/tiles-before-after.png', np.vstack([D[590:735, 460:1200], D2[590:735, 460:1200]]))
print('wrote', out_path)
