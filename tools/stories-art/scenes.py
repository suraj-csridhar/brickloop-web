import math, sys
sys.path.insert(0, '/home/user/art')
from ink import Ink

W, H = 720, 600
GROUND = 540


def time_scene():
    k = Ink(W, H, 11, 'Home before bedtime')
    # evening sun, low over the neighbour's tree
    k.disc(150, 150, 34)
    k.scribble_tree(120, GROUND, 330, 95, n=260)
    # house wall with brick courses
    wall = [(250, 90), (720, 90), (720, GROUND), (250, GROUND)]
    k.line(250, 90, 250, GROUND, 1.6)
    k.line(244, 90, 720, 90, 1.6)
    k.line(238, 80, 720, 80, 1.2)       # sunshade ledge
    k.line(238, 80, 244, 90, 1.2)
    for y in range(104, GROUND, 14):
        off = 0 if (y // 14) % 2 else 22
        for x in range(262 + off, 712, 44):
            if 360 <= x <= 560 and y > 150:
                continue
            k.line(x, y, x + 30, y, .55, .3, op=.55)
    k.hatch(wall, 8, 7, .4, op=.45, broken=.35)
    # door frame
    fx0, fx1, fy = 370, 560, 150
    k.fill([(fx0, fy), (fx1, fy), (fx1, GROUND), (fx0, GROUND)])
    k.rect(fx0 - 14, fy - 14, fx1 - fx0 + 28, GROUND - fy + 14, 1.8)
    k.rect(fx0, fy, fx1 - fx0, GROUND - fy, 1.3)
    # lintel carving: a small toran of mango leaves
    for i in range(9):
        x = fx0 + 8 + i * 21
        k.path(f'M{x} {fy + 2}q5 16 10 0', .9)
    k.line(fx0, fy + 3, fx1, fy + 3, .8)
    # lit hallway: floor tiles in perspective, back wall, a hanging lamp
    vx, vy = 480, 330
    k.rect(430, 230, 100, 160, 1.0)          # far doorway
    for x in range(fx0, fx1 + 1, 24):
        k.line(x, GROUND, vx + (x - vx) * .28, 390, .6, .3)
    for i, y in enumerate((404, 422, 446, 480, 520)):
        t = (y - 390) / (GROUND - 390)
        k.line(fx0 + (1 - t) * 60, y, fx1 - (1 - t) * 30, y, .55, .3)
    k.line(fx0, 390, 430, 390, .8); k.line(530, 390, fx1, 390, .8)
    k.line(fx0, fy, 430, 230, .7); k.line(fx1, fy, 530, 230, .7)
    k.line(480, fy, 480, 200, .8)
    k.path('M466 200h28l-6 14h-16z', 1.0)
    for a in (-60, -30, 0, 30, 60):
        r = math.radians(a + 90)
        k.line(480 + 12 * math.cos(r), 222 + 8 * math.sin(r), 480 + 30 * math.cos(r), 222 + 22 * math.sin(r), .5, .2, op=.6)
    k.hatch([(fx0, fy), (430, 230), (430, 390), (fx0, 390)], 90, 9, .45, op=.5)
    k.hatch([(fx1, fy), (530, 230), (530, 390), (fx1, 390)], 90, 9, .45, op=.5)
    # the door leaf, swung inward on the right
    leaf = [(fx1, fy), (fx1 - 52, fy + 22), (fx1 - 52, GROUND - 10), (fx1, GROUND)]
    k.fill(leaf); k.poly(leaf, True, 1.3)
    k.poly([(fx1 - 8, fy + 30), (fx1 - 44, fy + 44), (fx1 - 44, 330), (fx1 - 8, 330)], True, .8)
    k.poly([(fx1 - 8, 350), (fx1 - 44, 356), (fx1 - 44, 500), (fx1 - 8, 505)], True, .8)
    k.hatch(leaf, 100, 4, .5)
    k.ellipse(fx1 - 46, 345, 3, 3, 1.0)
    # schoolbag leaning by the door, a water bottle beside it
    bag = [(392, 470), (452, 466), (456, 536), (388, 538)]
    k.fill(bag); k.poly(bag, True, 1.3)
    k.path('M400 470q22-34 46-4', 1.2)
    k.rect(398, 490, 50, 26, .9)
    k.line(402, 503, 444, 503, .6)
    k.hatch(bag, 30, 4.5, .45, op=.8)
    k.rect(462, 488, 14, 50, 1.0); k.rect(464, 480, 10, 8, .9)
    # small shoes and a pair of office shoes on the threshold
    k.path('M380 540q2-10 14-10l18 4q4 6 0 6z', 1.0)
    k.path('M414 540q2-9 13-9l16 4q4 5 0 5z', 1.0)
    k.path('M590 540q0-12 14-12l26 6q6 6 0 8z', 1.1)
    k.path('M628 540q0-12 14-12l26 6q6 6 0 8z', 1.1)
    k.hatch([(590, 540), (594, 528), (630, 534), (630, 540)], 0, 2.2, .5)
    k.hatch([(628, 540), (632, 528), (668, 534), (668, 540)], 0, 2.2, .5)
    # rangoli on the step
    k.line(330, GROUND, 600, GROUND, 1.4)
    k.line(320, GROUND + 14, 610, GROUND + 14, 1.1)
    k.line(320, GROUND + 14, 330, GROUND, 1.0); k.line(610, GROUND + 14, 600, GROUND, 1.0)
    for i in range(7):
        x = 340 + i * 40
        k.path(f'M{x} {GROUND + 7}q10-6 20 0q-10 6-20 0', .7)
    # wall clock beside the door: twenty to seven
    k.ellipse(640, 200, 26, 26, 1.3)
    k.ellipse(640, 200, 21, 21, .6)
    for i in range(12):
        a = math.radians(i * 30)
        k.line(640 + 18 * math.sin(a), 200 - 18 * math.cos(a), 640 + 21 * math.sin(a), 200 - 21 * math.cos(a), .7, .1)
    k.line(640, 200, 640 - 6, 211, 1.4, .1)
    k.line(640, 200, 640 - 9, 184, 1.0, .1)
    # tulsi planter on the left of the door
    pot = [(280, 420), (340, 420), (334, GROUND), (286, GROUND)]
    k.fill(pot); k.poly(pot, True, 1.3)
    k.line(276, 420, 344, 420, 1.4); k.line(278, 432, 342, 432, .8)
    k.path('M296 470q14-14 28 0q-14 14-28 0', .9)
    k.hatch(pot, 80, 5, .45, op=.7)
    k.foliage(310, 392, 26, 26, n=70, size=6)
    k.line(310, 420, 310, 380, .9)
    # ground line beyond the house
    k.line(0, GROUND, 250, GROUND, 1.3)
    k.hatch([(0, GROUND), (250, GROUND), (250, GROUND + 30), (0, GROUND + 30)], 0, 5, .4, op=.5, broken=.4)
    return k.svg('Evening at a Bengaluru home. The front door stands open to a lit hallway. A school bag and a pair of small shoes wait by the door, office shoes on the step, a clock reading twenty to seven, a tulsi planter and a rangoli on the threshold.')


def space_scene():
    k = Ink(W, H, 22, 'A room of her own')
    FL = 470
    # walls: back wall and floor line, light vertical wash
    k.line(0, FL, W, FL, 1.4)
    k.hatch([(0, 40), (W, 40), (W, FL), (0, FL)], 90, 11, .35, op=.35, broken=.3)
    # tall window with grille, sun beyond it
    wx0, wy0, wx1, wy1 = 400, 70, 640, 330
    k.fill([(wx0, wy0), (wx1, wy0), (wx1, wy1), (wx0, wy1)])
    k.disc(560, 150, 30)
    k.foliage(470, 200, 60, 40, n=90, size=6, shade=False)
    k.rect(wx0 - 16, wy0 - 16, wx1 - wx0 + 32, wy1 - wy0 + 32, 1.8)
    k.rect(wx0, wy0, wx1 - wx0, wy1 - wy0, 1.3)
    k.line((wx0 + wx1) / 2, wy0, (wx0 + wx1) / 2, wy1, 1.3)
    for x in range(wx0 + 20, wx1, 20):
        k.line(x, wy0, x, wy1, .55, .2)
    for y in (140, 220):
        k.line(wx0, y, wx1, y, .7, .2)
    k.line(wx0 - 24, wy1 + 16, wx1 + 24, wy1 + 16, 1.4)
    k.hatch([(wx0 - 16, wy0 - 16), (wx1 + 16, wy0 - 16), (wx1 + 16, wy0), (wx0 - 16, wy0)], 0, 3, .5)
    # sunlight falling on the floor
    beam = [(wx0, FL), (wx1, FL), (wx1 - 40, 590), (wx0 - 150, 590)]
    for i in range(6):
        t = i / 5
        x0 = wx0 + (wx1 - wx0) * t
        k.line(x0, FL + 2, x0 - 150 + 110 * t, 590, .4, .2, op=.5)
    # the desk under the window
    k.line(370, 360, 680, 360, 1.6); k.line(370, 372, 680, 372, 1.2)
    k.line(380, 372, 380, FL, 1.4); k.line(670, 372, 670, FL, 1.4)
    k.rect(560, 380, 100, 50, 1.0); k.line(570, 405, 650, 405, .6)
    k.ellipse(610, 392, 5, 2, .8)
    k.hatch([(560, 380), (660, 380), (660, 430), (560, 430)], 70, 5, .45, op=.6)
    # desk lamp and a pencil cup
    k.path('M600 360l-6-6h40l-6 6z', 1.0)
    k.line(612, 354, 632, 300, 1.2); k.line(632, 300, 600, 282, 1.2)
    k.path('M586 288l20-14 14 14-22 10z', 1.1)
    k.rect(440, 334, 22, 26, 1.0)
    for dx in (4, 10, 16):
        k.line(440 + dx, 334, 438 + dx, 312, .8)
    # an open notebook
    k.path('M480 358l40-8 40 8', 1.0); k.path('M480 358l0-4 40-8 40 8 0 4', .8)
    # chair pulled out
    k.path('M470 470l6-80h70l6 80', 1.3); k.line(470, 400, 560, 400, 1.1)
    k.path('M478 390l-4-90q40-12 80 0l-4 90', 1.3)
    k.hatch([(478, 390), (474, 300), (554, 300), (550, 390)], 15, 6, .45, op=.6)
    # low bookshelf on the left
    sx0, sx1, sy0 = 60, 300, 250
    k.rect(sx0, sy0, sx1 - sx0, FL - sy0, 1.6)
    for y in (320, 395):
        k.line(sx0, y, sx1, y, 1.2)
    books = [(sy0, 320), (320, 395), (395, FL)]
    for bi, (top, bot) in enumerate(books):
        x = sx0 + 8
        while x < sx1 - (90 if bi == 0 else 20):
            bw = k.r.choice((9, 11, 13, 15, 8))
            bh = (bot - top) - k.r.choice((6, 10, 14, 18))
            k.rect(x, bot - bh, bw, bh, .8, .2)
            if k.r.random() < .45:
                k.hatch([(x, bot - bh), (x + bw, bot - bh), (x + bw, bot), (x, bot)], 90, 3, .4)
            if k.r.random() < .3:
                k.line(x + 2, bot - bh + 8, x + bw - 2, bot - bh + 8, .5, .1)
            x += bw + 1
    # gap on the top shelf: books leaning, a small plant and a photo frame
    k.poly([(222, 320), (236, 262), (248, 265), (234, 320)], True, .9)
    k.foliage(270, 300, 14, 10, n=24, size=5, shade=False); k.rect(262, 306, 16, 14, .9)
    k.rect(sx0 + 12, sy0 - 50, 36, 46, 1.0); k.rect(sx0 + 18, sy0 - 44, 24, 34, .6)
    # a stack of books on the floor, mid-arrangement
    y = FL + 70
    for i, (bw, bh) in enumerate(((120, 16), (108, 14), (114, 18), (96, 13))):
        x = 150 + k.r.uniform(-6, 6)
        k.rect(x, y - bh, bw, bh, 1.0)
        k.line(x + 6, y - bh / 2, x + bw - 6, y - bh / 2, .45, .1)
        y -= bh
    k.poly([(300, FL + 72), (330, FL + 20), (344, FL + 26), (316, FL + 74)], True, 1.0)
    # a child's drawing pinned to the wall: a house and a sun, kept as simple marks
    k.rect(310, 120, 60, 72, 1.0)
    k.path('M322 176v-22l18-14 18 14v22z', .7)
    k.ellipse(358, 132, 5, 5, .7)
    k.ellipse(340, 117, 2, 2, 1.0)
    return k.svg('A sunlit corner of a child\'s bedroom. A tall window with a grille, a study desk with a lamp and an open notebook, a low bookshelf half arranged, and a stack of books waiting on the floor.')


def family_scene():
    k = Ink(W, H, 33, 'Closer to the people who matter')
    FL = 500
    # evening sun behind a coconut palm and the neighbour's roofs
    k.disc(600, 170, 30)
    k.line(640, FL - 80, 630, 120, 1.4); k.line(650, FL - 80, 642, 120, 1.4)
    for y in range(140, FL - 80, 12):
        k.line(630 + (y - 120) * .05, y, 644 + (y - 120) * .04, y + 3, .6, .2)
    for a in (-160, -130, -100, -70, -40, -10, 20):
        r = math.radians(a)
        x1, y1 = 636 + 90 * math.cos(r), 120 + 60 * math.sin(r) + 30
        k.path(f'M636 120Q{636 + 50 * math.cos(r):.0f} {120 + 30 * math.sin(r) - 20:.0f} {x1:.0f} {y1:.0f}', 1.1)
        for t in range(1, 8):
            px = 636 + (x1 - 636) * t / 8; py = 120 + (y1 - 120) * t / 8 - 12 * math.sin(math.pi * t / 8)
            k.line(px, py, px + 8 * math.cos(r + 1.2), py + 10, .5, .2)
    # neighbouring roofs at the back
    k.poly([(420, 300), (500, 250), (590, 300)], False, 1.0)
    k.line(430, 300, 430, 360, .8); k.line(580, 300, 580, 360, .8)
    k.hatch([(420, 300), (500, 250), (590, 300)], 20, 5, .45, op=.7)
    # verandah roof: a row of Mangalore tiles
    k.line(0, 70, W, 70, 1.6); k.line(0, 104, W, 104, 1.4)
    for x in range(0, W, 18):
        k.path(f'M{x} 104q9 12 18 0', 1.0)
        k.line(x, 70, x, 104, .45, .2, op=.7)
    k.hatch([(0, 70), (W, 70), (W, 104), (0, 104)], 0, 4, .5, op=.6)
    k.line(0, 116, W, 116, 1.2)
    # pillars
    for px in (40, 380):
        k.rect(px, 116, 34, FL - 116, 1.4)
        k.rect(px - 6, 116, 46, 14, 1.1); k.rect(px - 6, FL - 18, 46, 18, 1.1)
        k.hatch([(px + 20, 130), (px + 34, 130), (px + 34, FL - 18), (px + 20, FL - 18)], 90, 3, .45)
    # parapet wall with potted plants
    k.line(74, 400, 380, 400, 1.3); k.line(74, 410, 380, 410, 1.0)
    k.line(414, 400, W, 400, 1.3); k.line(414, 410, W, 410, 1.0)
    k.hatch([(414, 410), (W, 410), (W, FL), (414, FL)], 20, 6, .45, op=.5)
    for px in (440, 520):
        k.path(f'M{px} 400l4-26h30l4 26', 1.1)
        k.foliage(px + 19, 354, 22, 18, n=40, size=6)
    # floor in red-oxide tiles, drawn as a lattice
    k.line(0, FL, W, FL, 1.5)
    for x in range(-200, W + 200, 46):
        k.line(x, FL, x - 60, H, .5, .2, op=.6)
    for y in (530, 566):
        k.line(0, y, W, y, .5, .2, op=.6)
    # three seats: a cane armchair, a wooden bench, a small stool
    k.path('M110 500l8-70h92l8 70', 1.3)
    k.path('M118 430q-4-70 46-74q50 4 46 74', 1.3)
    k.line(104, 430, 224, 430, 1.4); k.line(104, 446, 224, 446, 1.0)
    k.xhatch([(122, 360), (206, 360), (206, 430), (122, 430)], gap=6, w=.45, op=.8)
    k.path('M96 436q-6-30 10-30M232 436q6-30-10-30', 1.1)
    # walking stick against the armchair
    k.path('M232 500l-26-140q2-10 12-6', 1.3)
    # low table with steel tumblers and a plate of snacks
    k.line(250, 452, 360, 452, 1.5); k.line(254, 460, 356, 460, 1.0)
    k.line(262, 460, 262, 500, 1.2); k.line(348, 460, 348, 500, 1.2)
    for tx in (272, 300):
        k.path(f'M{tx} 452l2-20h14l2 20z', 1.0); k.ellipse(tx + 9, 432, 7, 2, .8)
        k.ellipse(tx + 9, 452, 12, 3, .8)
    k.ellipse(336, 446, 18, 5, 1.0)
    for i in range(5):
        k.ellipse(326 + i * 5, 442, 3, 2, .6)
    # bench on the far side
    k.line(410, 470, 560, 470, 1.4); k.line(410, 478, 560, 478, 1.0)
    k.line(420, 478, 420, FL, 1.2); k.line(550, 478, 550, FL, 1.2)
    k.hatch([(410, 470), (560, 470), (560, 478), (410, 478)], 0, 2.4, .45)
    # a shawl folded on the bench and a child's ball by the step
    k.path('M440 470q10-16 40-14q24 2 30 14', 1.0)
    k.hatch([(440, 470), (450, 456), (500, 456), (510, 470)], 120, 3.5, .45)
    k.ellipse(600, 540, 16, 16, 1.2)
    k.path('M586 534q14 8 28 0', .7)
    # a slipper pair at the step
    k.path('M260 560q0-8 12-8h20q6 4 0 8z', .9); k.path('M300 566q0-8 12-8h20q6 4 0 8z', .9)
    return k.svg('A shaded verandah under Mangalore tiles at dusk. A cane armchair with a walking stick, a low table with steel tumblers and a plate of snacks, a bench with a folded shawl, a child\'s ball, and a coconut palm against the setting sun.')


def quiet_scene():
    k = Ink(W, H, 44, 'A little less noise')
    # morning sun low behind the canopy, distant towers very light
    k.disc(470, 150, 32)
    for tx, tw, th in ((560, 40, 170), (608, 30, 130), (120, 36, 120)):
        k.rect(tx, 300 - th, tw, th, .5, .2)
        for y in range(300 - th + 10, 300, 10):
            k.line(tx + 4, y, tx + tw - 4, y, .3, .1, op=.5)
    # birds
    for bx, by, s in ((300, 90, 9), (330, 76, 7), (356, 98, 6), (540, 70, 7)):
        k.path(f'M{bx - s} {by}q{s / 2} {-s / 2} {s} 0q{s / 2} {-s / 2} {s} 0', 1.0)
    # big rain trees filling the middle ground
    for x, top in ((170, 300), (300, 320), (520, 330), (640, 320)):
        k.line(x, 400, x + 8, top - 40, 1.4); k.line(x + 10, 400, x + 14, top - 40, 1.2)
    k.foliage(220, 260, 200, 90, n=520, size=8)
    k.foliage(560, 290, 190, 80, n=440, size=8)
    k.foliage(380, 330, 150, 60, n=260, size=7)
    k.hatch([(0, 380), (W, 380), (W, 400), (0, 400)], 0, 3, .4, op=.6, broken=.3)
    # balcony: concrete ledge and railing in the foreground
    k.fill([(0, 400), (W, 400), (W, H), (0, H)])
    k.line(0, 400, W, 400, 1.7); k.line(0, 414, W, 414, 1.3)
    k.hatch([(0, 400), (W, 400), (W, 414), (0, 414)], 0, 2.6, .45)
    for x in range(30, W, 34):
        k.line(x, 414, x, 540, 1.1)
        k.line(x + 4, 414, x + 4, 540, .5, .1, op=.6)
    k.line(0, 540, W, 540, 1.6)
    k.hatch([(0, 540), (W, 540), (W, H), (0, H)], 10, 5, .45, op=.6)
    # filter coffee: tumbler in its dabara on the ledge, a folded newspaper
    cx = 470
    k.path(f'M{cx - 26} 400q2-16 26-16q24 0 26 16', 1.3)
    k.ellipse(cx, 384, 24, 4, .9)
    k.path(f'M{cx - 12} 384l-4-40h32l-4 40', 1.3)
    k.ellipse(cx, 344, 16, 4, 1.0)
    k.hatch([(cx + 4, 346), (cx + 16, 346), (cx + 12, 384), (cx + 4, 384)], 90, 2.5, .45)
    for i in range(3):
        k.path(f'M{cx - 6 + i * 6} 334q-6-12 0-20q6-8 0-18', .6)
    k.poly([(520, 400), (528, 386), (640, 384), (634, 400)], True, 1.1)
    for y in (390, 394):
        k.line(536, y, 626, y - 1, .4, .1)
    # a fern in a clay pot on the left
    k.path('M60 400l8-44h56l8 44', 1.3)
    k.hatch([(60, 400), (68, 356), (124, 356), (132, 400)], 80, 4, .45, op=.8)
    for a in range(-160, -10, 18):
        r = math.radians(a)
        k.path(f'M96 356Q{96 + 40 * math.cos(r):.0f} {356 + 50 * math.sin(r):.0f} {96 + 80 * math.cos(r):.0f} {356 + 30 * math.sin(r) + 10:.0f}', .9)
    return k.svg('Early morning from a quiet balcony. A tumbler of filter coffee and a folded newspaper on the ledge, a fern in a clay pot, rain trees filling the view, distant towers and birds against the rising sun.')


def freedom_scene():
    k = Ink(W, H, 55, 'A home without putting life on hold')
    # pendant lamp above the table
    k.line(360, 0, 360, 60, 1.0)
    k.path('M330 90q30-34 60 0z', 1.3)
    k.hatch([(330, 90), (345, 66), (375, 66), (390, 90)], 90, 3, .45)
    # tabletop seen from a little above, wood grain
    top = [(80, 250), (640, 250), (700, 470), (20, 470)]
    k.poly(top, True, 1.7)
    k.line(20, 470, 20, 486, 1.4); k.line(700, 470, 700, 486, 1.4); k.line(20, 486, 700, 486, 1.4)
    for i in range(9):
        y = 262 + i * 24
        k.path(f'M{60 - i * 4} {y}q160 {k.r.uniform(-6, 6):.0f} 320 0t{300 + i * 8} 0', .4, op=.55)
    k.line(60, 486, 70, 600, 1.4); k.line(660, 486, 650, 600, 1.4)
    # the folded map with its creases and a route
    mp = [(220, 300), (500, 280), (520, 420), (240, 440)]
    k.fill(mp); k.poly(mp, True, 1.3)
    for t in (1 / 3, 2 / 3):
        k.line(220 + 280 * t, 300 - 20 * t, 240 + 280 * t, 440 - 20 * t, .8)
    k.line(230, 370, 510, 350, .8)
    k.hatch([(313, 293), (406, 287), (426, 427), (333, 433)], 100, 4, .4, op=.5)
    k.path('M250 410q30-40 70-30t80-40q40-10 70-30', 1.0)
    k.path('M270 330q20 10 40 0t40 6', .6); k.path('M380 400q20-6 40 4t40-2', .6)
    k.disc(472, 310, 9)
    k.ellipse(250, 410, 4, 4, 1.0)
    # two coffee cups with saucers
    for cx, cy in ((150, 330), (580, 350)):
        k.ellipse(cx, cy + 10, 34, 10, 1.1)
        k.path(f'M{cx - 20} {cy - 22}q2 30 20 30q18 0 20-30', 1.3)
        k.ellipse(cx, cy - 22, 20, 6, 1.1)
        k.path(f'M{cx + 20} {cy - 16}q14 0 10 10t-12 8', 1.0)
        k.hatch([(cx + 4, cy - 20), (cx + 20, cy - 20), (cx + 14, cy + 6), (cx + 4, cy + 8)], 90, 2.5, .45)
    # car keys and a pair of sunglasses
    k.ellipse(560, 430, 10, 10, 1.1); k.path('M568 436l22 12m-6-3l4-5m2 9l4-5', 1.0)
    k.path('M110 420q14-12 28 0q-14 12-28 0z', 1.0); k.path('M144 420q14-12 28 0q-14 12-28 0z', 1.0)
    k.line(138, 418, 144, 418, .9)
    k.hatch([(110, 420), (124, 410), (138, 420), (124, 430)], 30, 2.2, .45)
    k.hatch([(144, 420), (158, 410), (172, 420), (158, 430)], 30, 2.2, .45)
    # a duffel bag and a backpack waiting on the floor beside the table
    k.path('M500 600q-10-70 70-74h80q60 6 60 74', 1.4)
    k.path('M560 528q30-40 60 0', 1.1)
    k.line(540, 560, 700, 556, .8)
    k.hatch([(510, 600), (520, 540), (690, 540), (710, 600)], 20, 4.5, .45, op=.7)
    k.path('M40 600l6-80q30-20 60 0l6 80', 1.3)
    k.rect(54, 552, 52, 30, .9)
    k.path('M62 520q18-26 36 0', 1.0)
    k.hatch([(40, 600), (46, 520), (112, 520), (118, 600)], 70, 4.5, .45, op=.7)
    return k.svg('A dining table seen from above. A folded road map with a route marked, two cups of coffee, car keys and sunglasses, and a duffel bag and backpack packed and waiting beside the table.')


SCENES = {'time': time_scene, 'space': space_scene, 'family': family_scene, 'quiet': quiet_scene, 'freedom': freedom_scene}

if __name__ == '__main__':
    out = sys.argv[1]
    for name, fn in SCENES.items():
        open(f'{out}/{name}.svg', 'w').write(fn())
