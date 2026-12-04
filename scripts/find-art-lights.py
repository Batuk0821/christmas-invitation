"""Find warm fairy-light points in an artwork (outside text/tile areas).
Usage: python find_lights.py <image> <count> <exclude-json> <preview.png>
Prints a JSON list of [x, y, r] in artwork pixels.
"""
import sys, json
import numpy as np
import cv2

path, count, exclude, preview = sys.argv[1], int(sys.argv[2]), json.loads(sys.argv[3]), sys.argv[4]
img = cv2.imread(path)
f = img.astype(np.float32)
b, g, r = f[..., 0], f[..., 1], f[..., 2]
lum = 0.3 * r + 0.59 * g + 0.11 * b
warm = (r > 205) & (g > 150) & ((r - b) > 45)
peak = lum == cv2.dilate(lum, np.ones((9, 9), np.uint8))
cand = warm & peak & (lum > 195)
for (x0, y0, x1, y1) in exclude:
    cand[y0:y1, x0:x1] = False

ys, xs = np.nonzero(cand)
# small, point-like lights score higher than broad glowing areas
blur = cv2.GaussianBlur(lum, (0, 0), 6)
score = lum[ys, xs] - 0.55 * blur[ys, xs] + 0.3 * (r - b)[ys, xs]
order = np.argsort(-score)
picked = []
for i in order:
    x, y = int(xs[i]), int(ys[i])
    if all((x - px) ** 2 + (y - py) ** 2 > 26 ** 2 for px, py, _ in picked):
        size = int(np.clip((warm[max(0, y - 6):y + 7, max(0, x - 6):x + 7]).sum() / 6, 5, 11))
        picked.append((x, y, size))
    if len(picked) >= count:
        break

vis = img.copy()
for x, y, s in picked:
    cv2.circle(vis, (x, y), s + 4, (0, 255, 0), 2)
for (x0, y0, x1, y1) in exclude:
    cv2.rectangle(vis, (x0, y0), (x1, y1), (255, 0, 255), 2)
cv2.imwrite(preview, vis)
print(json.dumps(picked))
