"""A small pen-and-ink toolkit: jittered strokes, clipped hatching, foliage scribbles.
Output is plain SVG with ink strokes on a transparent ground, one red disc per scene."""
import math, random

INK = '#141413'
SPOT = '#d9381e'


def f(v):
    return ('%.1f' % v).rstrip('0').rstrip('.')


class Ink:
    def __init__(self, w, h, seed, title):
        self.w, self.h = w, h
        self.r = random.Random(seed)
        self.defs, self.parts = [], []
        self.cid = 0
        self.title = title

    def j(self, a):
        return self.r.uniform(-a, a)

    # ---- strokes ----
    def line(self, x1, y1, x2, y2, w=1.2, j=0.6, op=None):
        mx = (x1 + x2) / 2 + self.j(j)
        my = (y1 + y2) / 2 + self.j(j)
        o = '' if op is None else f' opacity="{f(op)}"'
        self.parts.append(f'<path d="M{f(x1 + self.j(j * .4))} {f(y1 + self.j(j * .4))}Q{f(mx)} {f(my)} {f(x2 + self.j(j * .4))} {f(y2 + self.j(j * .4))}" stroke-width="{f(w)}"{o}/>')

    def path(self, d, w=1.2, fill=None, op=None):
        fl = f' fill="{fill}"' if fill else ''
        o = '' if op is None else f' opacity="{f(op)}"'
        self.parts.append(f'<path d="{d}" stroke-width="{f(w)}"{fl}{o}/>')

    def poly(self, pts, closed=True, w=1.2, j=0.6):
        seq = pts + ([pts[0]] if closed else [])
        for a, b in zip(seq, seq[1:]):
            self.line(a[0], a[1], b[0], b[1], w, j)

    def rect(self, x, y, w, h, sw=1.2, j=0.6):
        self.poly([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], True, sw, j)

    def ellipse(self, cx, cy, rx, ry, w=1.2, passes=1, a0=0, a1=360, rot=0):
        for p in range(passes):
            pts = []
            n = max(16, int((rx + ry) / 3))
            for i in range(n + 1):
                t = math.radians(a0 + (a1 - a0) * i / n)
                x, y = rx * math.cos(t), ry * math.sin(t)
                c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
                pts.append((cx + x * c - y * s + self.j(.35), cy + x * s + y * c + self.j(.35)))
            d = 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in pts)
            self.parts.append(f'<path d="{d}" stroke-width="{f(w)}"/>')

    def disc(self, cx, cy, r):
        self.parts.append(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="{SPOT}" stroke="none"/>')

    def fill(self, pts, color='#f7f4ee'):
        d = 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in pts) + 'Z'
        self.parts.append(f'<path d="{d}" fill="{color}" stroke="none"/>')

    # ---- tone ----
    def clip(self, pts=None, d=None):
        self.cid += 1
        cid = f'c{self.cid}'
        if d is None:
            d = 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in pts) + 'Z'
        self.defs.append(f'<clipPath id="{cid}"><path d="{d}"/></clipPath>')
        return cid

    def hatch(self, pts, angle=45, gap=6, w=.6, j=.5, d=None, bbox=None, op=None, broken=0.0):
        """Parallel lines across a polygon (or path d with bbox), clipped to it."""
        cid = self.clip(pts, d)
        if bbox is None:
            xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
            bbox = (min(xs), min(ys), max(xs), max(ys))
        x0, y0, x1, y1 = bbox
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        R = math.hypot(x1 - x0, y1 - y0) / 2 + 4
        a = math.radians(angle)
        ux, uy = math.cos(a), math.sin(a)
        nx, ny = -uy, ux
        out = []
        k = -R
        while k <= R:
            px, py = cx + nx * k, cy + ny * k
            if broken and self.r.random() < broken:
                k += gap + self.j(gap * .15)
                continue
            s0 = -R + self.r.uniform(0, R * .15)
            s1 = R - self.r.uniform(0, R * .15)
            ax, ay = px + ux * s0, py + uy * s0
            bx, by = px + ux * s1, py + uy * s1
            mx, my = (ax + bx) / 2 + self.j(j), (ay + by) / 2 + self.j(j)
            out.append(f'M{f(ax)} {f(ay)}Q{f(mx)} {f(my)} {f(bx)} {f(by)}')
            k += gap + self.j(gap * .15)
        o = '' if op is None else f' opacity="{f(op)}"'
        self.parts.append(f'<path clip-path="url(#{cid})" d="{"".join(out)}" stroke-width="{f(w)}"{o}/>')

    def xhatch(self, pts, gap=6, w=.55, angles=(45, -45), **k):
        for a in angles:
            self.hatch(pts, a, gap, w, **k)

    def stipple(self, pts, n=200, rad=.7):
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        cid = self.clip(pts)
        dots = []
        for _ in range(n):
            x = self.r.uniform(min(xs), max(xs)); y = self.r.uniform(min(ys), max(ys))
            dots.append(f'M{f(x)} {f(y)}h.1')
        self.parts.append(f'<path clip-path="url(#{cid})" d="{"".join(dots)}" stroke-width="{f(rad * 2)}"/>')

    def foliage(self, cx, cy, rx, ry, n=160, size=7, w=.8, shade=True):
        """A canopy: a scalloped outline of leaf clusters, short leaf ticks inside, hatched shade on the lower side."""
        bumps = max(9, int((rx + ry) / (size * 1.6)))
        pts, d = [], []
        for i in range(bumps):
            a0 = math.tau * i / bumps
            a1 = math.tau * (i + 1) / bumps
            p0 = (cx + rx * math.cos(a0) * self.r.uniform(.9, 1.04), cy + ry * math.sin(a0) * self.r.uniform(.9, 1.04))
            p1 = (cx + rx * math.cos(a1) * self.r.uniform(.9, 1.04), cy + ry * math.sin(a1) * self.r.uniform(.9, 1.04))
            am = (a0 + a1) / 2
            bulge = self.r.uniform(1.12, 1.28)
            c = (cx + rx * bulge * math.cos(am), cy + ry * bulge * math.sin(am))
            pts.append(p0)
            if not d:
                d.append(f'M{f(p0[0])} {f(p0[1])}')
            d.append(f'Q{f(c[0])} {f(c[1])} {f(p1[0])} {f(p1[1])}')
        outline = ''.join(d) + 'Z'
        self.parts.append(f'<path d="{outline}" fill="#efece4" stroke-width="{f(w * 1.3)}"/>')
        # inner cluster edges: short scallops that suggest depth
        ticks = []
        for _ in range(int(n / 3)):
            t = self.r.uniform(0, math.tau); rr = math.sqrt(self.r.random()) * .82
            x = cx + rx * rr * math.cos(t); y = cy + ry * rr * math.sin(t)
            s = size * self.r.uniform(.8, 1.5)
            ticks.append(f'M{f(x - s)} {f(y)}q{f(s / 2)} {f(-s * .7)} {f(s)} 0q{f(s / 2)} {f(-s * .7)} {f(s)} 0')
        self.parts.append(f'<path d="{"".join(ticks)}" stroke-width="{f(w * .8)}" opacity=".8"/>')
        if shade:
            cid = self.clip(d=outline)
            sh = []
            k = 0
            while k < ry * 2.4:
                y0 = cy - ry * .1 + k * .45
                sh.append(f'M{f(cx - rx * 1.3)} {f(y0 + rx * .5)}L{f(cx + rx * 1.3)} {f(y0 - rx * .5)}')
                k += 7
            self.parts.append(f'<path clip-path="url(#{cid})" d="{"".join(sh)}" stroke-width=".45" opacity=".7"/>')
            sh2 = []
            k = 0
            while k < ry * 1.6:
                y0 = cy + ry * .35 + k * .45
                sh2.append(f'M{f(cx - rx * 1.3)} {f(y0 - rx * .4)}L{f(cx + rx * 1.3)} {f(y0 + rx * .4)}')
                k += 6
            self.parts.append(f'<path clip-path="url(#{cid})" d="{"".join(sh2)}" stroke-width=".45" opacity=".6"/>')

    def scribble_tree(self, x, base, h, crown_r, n=220):
        # trunk with branches, then foliage clusters
        self.line(x - 4, base, x - 2, base - h * .55, 1.6)
        self.line(x + 5, base, x + 3, base - h * .55, 1.6)
        self.hatch([(x - 4, base), (x + 5, base), (x + 3, base - h * .55), (x - 2, base - h * .55)], 80, 3, .5)
        for dx, dy in ((-crown_r * .5, -h * .62), (crown_r * .55, -h * .7), (0, -h * .88)):
            self.line(x, base - h * .5, x + dx * .7, base + dy * .9, 1.1)
        for dx, dy, s in ((-crown_r * .55, -h * .68, .7), (crown_r * .55, -h * .72, .75), (0, -h * .92, .8), (-crown_r * .1, -h * .62, .6)):
            self.foliage(x + dx, base + dy, crown_r * s, crown_r * s * .62, n=int(n * s / 2))

    def svg(self, desc):
        body = '\n'.join(self.parts)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" role="img" aria-labelledby="t d">'
                f'<title id="t">{self.title}</title><desc id="d">{desc}</desc>'
                f'<defs>{"".join(self.defs)}</defs>'
                f'<g fill="none" stroke="{INK}" stroke-linecap="round" stroke-linejoin="round">\n{body}\n</g></svg>')
