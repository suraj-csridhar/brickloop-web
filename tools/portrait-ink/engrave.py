"""Turn a portrait photo into a pen-and-ink engraving on white paper.
usage: python3 -I engrave.py SRC OUTPREFIX [SIZE]"""
import sys, math
import numpy as np, cv2

src, out = sys.argv[1], sys.argv[2]
S = int(sys.argv[3]) if len(sys.argv) > 3 else 1600
SS = 2  # supersample for smooth strokes
PERIOD, MAXW, EDGE_W = 6.0, .30, .40

img = cv2.imread(src)
img = cv2.resize(img, (S, S), interpolation=cv2.INTER_AREA)
h, w = img.shape[:2]

# remove the generator's star mark (bottom right) before anything else
mark = np.zeros((h, w), np.uint8)
cv2.circle(mark, (int(w * .940), int(h * .940)), int(w * .028), 255, -1)
img = cv2.inpaint(img, mark, 9, cv2.INPAINT_TELEA)

# ---- subject mask with GrabCut ----
gc = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
gc[:, :int(w * .10)] = cv2.GC_BGD; gc[:, int(w * .90):] = cv2.GC_BGD
gc[:int(h * .04), :] = cv2.GC_BGD
# sure foreground: face, chest and arms
cv2.ellipse(gc, (int(w * .50), int(h * .30)), (int(w * .13), int(h * .17)), 0, 0, 360, cv2.GC_FGD, -1)
cv2.rectangle(gc, (int(w * .27), int(h * .50)), (int(w * .78), int(h * 1.0)), cv2.GC_FGD, -1)
cv2.rectangle(gc, (int(w * .42), int(h * .38)), (int(w * .58), int(h * .55)), cv2.GC_FGD, -1)
# probable foreground around the figure
pf = np.zeros((h, w), np.uint8)
cv2.ellipse(pf, (int(w * .495), int(h * .245)), (int(w * .135), int(h * .215)), 0, 0, 360, 1, -1)
cv2.rectangle(pf, (int(w * .40), int(h * .34)), (int(w * .60), int(h * .45)), 1, -1)
cv2.rectangle(pf, (int(w * .16), int(h * .42)), (int(w * .86), h), 1, -1)
gc[(pf == 1) & (gc == cv2.GC_PR_BGD)] = cv2.GC_PR_FGD
gc[(pf == 0) & (gc == cv2.GC_PR_BGD)] = cv2.GC_BGD
bgm, fgm = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
cv2.grabCut(img, gc, None, bgm, fgm, 6, cv2.GC_INIT_WITH_MASK)
m = np.where((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD), 1, 0).astype(np.uint8)
# keep the largest blob, fill holes, smooth
n, lab, st, _ = cv2.connectedComponentsWithStats(m)
m = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
ff = m.copy(); cv2.floodFill(ff, None, (0, 0), 2); m[ff == 0] = 1
mask = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 3)
cv2.imwrite(out + '-mask.png', (mask * 255).astype(np.uint8))

# ---- tone ----
g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
g = cv2.bilateralFilter(g, 9, 30, 7)
cl = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(8, 8)).apply(g)
t = cl.astype(np.float32) / 255.0
t = np.clip((t - .04) / .90, 0, 1)
t = 1 - (1 - t) ** 1.55   # lift mid tones, keep blacks          # 0 = black, 1 = white
# background: lift strongly toward paper so walls read as a light sketch
fade = mask + (1 - mask) * 0.0
t = t * fade + (1 - fade) * np.clip(.80 + .20 * t, 0, 1)

# ---- pen outlines (XDoG) ----
def xdog(gray, sig, k=1.6, p=22, eps=-.03, phi=12):
    a = cv2.GaussianBlur(gray, (0, 0), sig)
    b = cv2.GaussianBlur(gray, (0, 0), sig * k)
    d = (1 + p) * a - p * b
    return np.where(d >= eps, 1.0, 1 + np.tanh(phi * (d - eps)))
gf = g.astype(np.float32) / 255
lines_fg = xdog(gf, 1.1)
lines_bg = xdog(gf, 2.2, p=14)
edge = np.minimum(lines_fg * mask + (1 - mask), 1.0)
edge_bg = 1 - (1 - lines_bg) * (1 - mask) * .30
edge = np.minimum(edge, edge_bg)

# ---- hatching on a supersampled grid ----
H, W = h * SS, w * SS
tt = cv2.resize(t, (W, H), interpolation=cv2.INTER_CUBIC)
mm = cv2.resize(mask, (W, H), interpolation=cv2.INTER_LINEAR)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
rng = np.random.default_rng(7)
noise = cv2.GaussianBlur(rng.standard_normal((H // 8, W // 8)).astype(np.float32), (0, 0), 2)
noise = cv2.resize(noise, (W, H), interpolation=cv2.INTER_CUBIC) * 6.0

gb = cv2.GaussianBlur(tt, (0, 0), 14 * SS)
bend = gb * 26 * SS * S / 1600
def layer(angle, period, lo, hi, wobble=1.0):
    """Parallel strokes whose width grows as the tone darkens below `hi`."""
    a = math.radians(angle)
    u = xx * math.cos(a) + yy * math.sin(a) + noise * wobble + bend
    ph = (u / period) % 1.0
    dist = np.abs(ph - .5) * 2 * (period / 2)          # px from stroke centre
    dark = np.clip((hi - tt) / (hi - lo), 0, 1)         # 0..1
    half = (dark ** .9) * period * MAXW
    ink = np.clip(half - dist + .7, 0, 1.4) / 1.4
    ink[dark <= 0] = 0
    return ink

P = PERIOD * SS * S / 1600
ink = np.zeros((H, W), np.float32)
ink = np.maximum(ink, layer(-38, P, .0, .74))
ink = np.maximum(ink, layer(52, P * 1.05, .0, .50))
ink = np.maximum(ink, layer(8, P * .95, .0, .30))
ink = np.maximum(ink, layer(-80, P * .9, .0, .14))
hatch = 1 - ink
hatch = cv2.resize(hatch, (w, h), interpolation=cv2.INTER_AREA)

# pencil-dodge linework keeps the likeness (features, hair, cloth folds)
gs = cv2.bilateralFilter(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), 15, 38, 9)
gs = cv2.bilateralFilter(gs, 9, 24, 5)
inv = 255 - gs
bl = cv2.GaussianBlur(inv, (0, 0), 5 * S / 1600).astype(np.float32)
dodge = np.clip(gs.astype(np.float32) * 255 / np.maximum(255 - bl, 1), 0, 255) / 255
dodge = dodge ** 2.2
dodge = dodge * mask + (1 - mask) * (1 - (1 - dodge) * .35)
paper = hatch * dodge
paper = np.minimum(paper, 1 - (1 - edge) * EDGE_W)
# soft vignette so the background dissolves into the paper toward the edges
r = np.hypot((np.mgrid[0:h, 0:w][1] - w * .5) / (w * .5), (np.mgrid[0:h, 0:w][0] - h * .45) / (h * .62))
vig = np.clip((r - .70) / .38, 0, 1)
bgfade = (1 - mask) * vig
paper = paper * (1 - bgfade) + bgfade
out_img = np.clip(paper * 255, 0, 255).astype(np.uint8)
cv2.imwrite(out + '.png', out_img)
print('wrote', out + '.png')
