"""
Builds the Witch Hunter and Elf Ranger outfits from existing Ash & Hollow armor sheets.

Every frame of the base sheet (idle, run, hurt, dead and the rest) is repainted with a new palette
and gets new pixel details, so the animations stay exactly in step with the other heroes and with
player.bones.json (where the held weapon sits).

    python tools/outfits.py

Also draws the two held weapons (crossbow, elven bow) and their projectiles (silver bolt, arrow) as
72-step rotation sheets like the other weapon-<id> sheets: r0 points right, each step turns 5°
clockwise, and the hand (the player.bones weapon bone) is the centre pixel.

Writes public/assets/sprites/player-<id>.png/.json and weapon-<id>.png/.json.
"""
import json
import os

from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
SPR = os.path.join(ROOT, 'sprites')

OUTLINE = (0x11, 0x0D, 0x16)
SKIN = {(0x8A, 0x5E, 0x4A), (0xC4, 0x8E, 0x6E), (0xE0, 0xB0, 0x90)}
LYING = {'dead', 'rip1', 'rip2'}
NO_HEAD = {'roll0', 'roll1', 'roll2', 'roll3'}


def hx(s):
    s = s.lstrip('#')
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


# the hood / cape shades of each base sheet, darkest first
HOOD = {
    'garb': [hx('3a1a22'), hx('6e2430'), hx('9a3a40')],
    'hunter_leathers': [hx('1c2a1a'), hx('2e4428'), hx('46603a')],
}


class Frame:
    def __init__(self, img, x0, y0, w, h):
        self.img, self.x0, self.y0, self.w, self.h = img, x0, y0, w, h
        self.px = img.load()

    def get(self, x, y):
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.px[self.x0 + x, self.y0 + y]
        return (0, 0, 0, 0)

    def set(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[self.x0 + x, self.y0 + y] = (*c[:3], 255)

    def rgb(self, x, y):
        p = self.get(x, y)
        return p[:3] if p[3] else None

    def opaque(self):
        return [(x, y) for y in range(self.h) for x in range(self.w) if self.get(x, y)[3]]

    def outline_new(self, before):
        """dark outline around pixels that were transparent in `before` but are filled now"""
        new = [(x, y) for (x, y) in self.opaque() if not before[y][x]]
        for x, y in new:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if not self.get(x + dx, y + dy)[3]:
                    self.set(x + dx, y + dy, OUTLINE)

    def mask(self):
        return [[bool(self.get(x, y)[3]) for x in range(self.w)] for y in range(self.h)]


def head_of(f):
    """top row of the head, its x range, and the face's skin pixels (upright frames only)"""
    pts = f.opaque()
    if not pts:
        return None
    top = min(y for _, y in pts)
    row = [x for x, y in pts if top <= y <= top + 2]
    face = [(x, y) for x, y in pts if top + 2 <= y <= top + 9 and f.rgb(x, y) in SKIN]
    # hands can be skin too: the face is the cluster closest to the top of the head
    if face:
        fy = min(y for _, y in face)
        face = [(x, y) for x, y in face if y <= fy + 4 and x >= min(row) + 2]
    return {'top': top, 'x0': min(row), 'x1': max(row), 'face': face}


def recolor(f, table, hood_split=None):
    """swap colors; hood shades become `hood_split[0]` above the split row and stay in table below"""
    for x, y in f.opaque():
        c = f.rgb(x, y)
        if hood_split and c in hood_split['src']:
            k = hood_split['src'].index(c)
            f.set(x, y, hood_split['up'][k] if hood_split['is_up'](x, y) else hood_split['down'][k])
        elif c in table:
            f.set(x, y, table[c])


# ------------------------------------------------------------------ Witch Hunter
WH_HAT = {'o': OUTLINE, 'd': hx('1e1a24'), 'm': hx('302b38'), 'l': hx('4a4456'), 's': hx('c8ccd8'), 'S': hx('f4f6ff'), 'r': hx('7a1e26')}
# a tall capotain hat with a silver buckle, drawn over the head (x relative to the head's left, y to its top)
WH_HAT_ROWS = [
    '...ooooo...',
    '..olmmmdo..',
    '..olmmmdo..',
    '..orrsrro..',
    'oolmmmmmdoo',
    'odddddddddo',
    '.ooooooooo.',
]
# the same hat fallen on the ground beside a dead hunter
WH_HAT_FALLEN = [
    '..ooooo..',
    '.olmmmdo.',
    '.orrsrro.',
    'olmmmmmdo',
    '.ooooooo.',
]

WH_TABLE = {
    # long coat: near-black leather
    hx('2e2119'): hx('1c1418'),
    hx('4a3c2c'): hx('2a2228'),
    hx('6e5a42'): hx('3c3238'),
    hx('8e7656'): hx('564a50'),
    # breeches: dark oxblood
    hx('2c2830'): hx('2a1418'),
    hx('423d48'): hx('44202a'),
    hx('5c5664'): hx('5e2c36'),
    # boots stay brown, the gold trim turns silver
    hx('a07828'): hx('a8aebc'),
    hx('e0b850'): hx('dce0ea'),
    hx('ffc050'): hx('f4f6ff'),
    hx('d0501a'): hx('c8ccd8'),
}


def witch_hunter(f, name):
    before = f.mask()
    head = None if name in NO_HEAD or name in LYING else head_of(f)
    split = None
    if head and head['face']:
        fy1 = max(y for _, y in head['face'])
        split = fy1 + 1
    hood_src = HOOD['garb']
    recolor(
        f,
        WH_TABLE,
        {
            'src': hood_src,
            # coif under the hat: black; cape: charcoal with a blood-red lining (the darkest fold)
            'up': [hx('16121a'), hx('241e2a'), hx('342c3a')],
            'down': [hx('5a1620'), hx('2c2834'), hx('443e4c')],
            'is_up': (lambda x, y: split is not None and y <= split),
        },
    )
    if head and head['face']:
        fx0 = min(x for x, _ in head['face'])
        fx1 = max(x for x, _ in head['face'])
        fy1 = max(y for _, y in head['face'])
        # a white falling-band collar under the chin
        for x in range(fx0 - 1, fx1 + 1):
            if f.get(x, fy1 + 1)[3] and f.rgb(x, fy1 + 1) != OUTLINE:
                f.set(x, fy1 + 1, hx('e8e2d4') if x > fx0 else hx('b8b0a4'))
        if f.get(fx0, fy1 + 2)[3] and f.rgb(fx0, fy1 + 2) != OUTLINE:
            f.set(fx0, fy1 + 2, hx('d4ccbe'))
        # the hat: centred on the head, brim at the brow
        cx = (head['x0'] + head['x1']) // 2
        ox = cx - 5
        oy = head['top'] - 3
        for j, row in enumerate(WH_HAT_ROWS):
            for i, ch in enumerate(row):
                if ch != '.':
                    f.set(ox + i, oy + j, WH_HAT[ch])
    elif name in LYING:
        pts = f.opaque()
        if pts:
            x0 = min(x for x, _ in pts)
            y1 = max(y for _, y in pts)
            ox = x0 - 9
            for j, row in enumerate(WH_HAT_FALLEN):
                for i, ch in enumerate(row):
                    if ch != '.':
                        f.set(ox + i, y1 - len(WH_HAT_FALLEN) + 1 + j, WH_HAT[ch])
    f.outline_new(before)


# ------------------------------------------------------------------ Elf Ranger
EL_TABLE = {
    # tunic: emerald leather
    hx('3a2c1e'): hx('1c3426'),
    hx('5a4630'): hx('2a4c34'),
    hx('7a6242'): hx('3c6842'),
    hx('9a7e58'): hx('5a8a52'),
    # leggings: pale buckskin
    hx('2a2a22'): hx('4a3a2a'),
    hx('3e3e30'): hx('6e5838'),
    hx('56563e'): hx('927850'),
    # trim: gold leaf
    hx('a07828'): hx('d8a840'),
    hx('e0b850'): hx('f0d070'),
    hx('ffc050'): hx('fff0a0'),
    hx('d0501a'): hx('e0b040'),
}
HAIR = [hx('6a6c92'), hx('a8b0d0'), hx('e4e8f6')]
CAPE = [hx('16283a'), hx('22405a'), hx('34607a')]
EAR = {'s': hx('c48e6e'), 'l': hx('e0b090'), 'd': hx('8a5e4a')}


def elf_ranger(f, name):
    before = f.mask()
    head = None if name in NO_HEAD or name in LYING else head_of(f)
    src = HOOD['hunter_leathers']
    if head and head['face']:
        fx0 = min(x for x, _ in head['face'])
        fy0 = min(y for _, y in head['face'])
        fy1 = max(y for _, y in head['face'])
        for x, y in f.opaque():
            c = f.rgb(x, y)
            if c not in src:
                continue
            k = src.index(c)
            if fy0 <= y <= fy1 and x >= fx0:
                # the hood's edge in front of the face: bare cheek
                f.set(x, y, EAR['s'])
            elif y <= fy1 + 1:
                f.set(x, y, HAIR[k])
            elif y <= fy1 + 6 and x <= fx0 - 3:
                # long hair falling down the back over the cape, a shade darker
                f.set(x, y, HAIR[max(0, k - 1)])
            else:
                f.set(x, y, CAPE[k])
    elif name in LYING:
        pts = f.opaque()
        x0 = min(x for x, _ in pts) if pts else 0
        for x, y in pts:
            c = f.rgb(x, y)
            if c in src:
                # lying down the head is on the left: the hood's left end is hair
                f.set(x, y, HAIR[src.index(c)] if x <= x0 + 5 else CAPE[src.index(c)])
    else:
        for x, y in f.opaque():
            c = f.rgb(x, y)
            if c in src:
                f.set(x, y, CAPE[src.index(c)])
    recolor(f, EL_TABLE)
    if head and head['face']:
        # a long elven ear sweeping back and up out of the hair, the tip past the head's outline
        ear = ((-2, 1, 'd'), (-3, 0, 's'), (-4, -1, 'l'), (-5, -2, 's'))
        for dx, dy, k in ear:
            f.set(fx0 + dx, fy0 + dy, EAR[k])
        for dx, dy, _ in ear[2:]:
            before[fy0 + dy][fx0 + dx] = False
    f.outline_new(before)


# ------------------------------------------------------------------ Plague Doctor
PD_TABLE = {
    # a WWII olive-drab field uniform and greatcoat
    hx('1e2616'): hx('1e2014'),
    hx('22281a'): hx('25281a'),
    hx('2e3a20'): hx('31351f'),
    hx('343e26'): hx('393d25'),
    hx('34421e'): hx('3e4326'),
    hx('4a5636'): hx('4c5130'),
    hx('4a5a32'): hx('525834'),
    hx('4e5e2e'): hx('585e36'),
    hx('6a7a48'): hx('737a4e'),
    # webbing and belt: khaki; buckles: dull brass
    hx('5e4230'): hx('9a8a5a'),
    hx('a07828'): hx('8a7a40'),
    hx('e0b850'): hx('b8a868'),
    hx('ffc050'): hx('d8c890'),
    hx('d0501a'): hx('8a7a40'),
}
# the plague mask: dark oiled leather, a long tan beak and a round glass eye
MASK = {hx('8a5e4a'): hx('2a1e16'), hx('c48e6e'): hx('4a3424'), hx('e0b090'): hx('5e4430')}
BEAK = [(1, 2, 'b89a6a'), (2, 2, '9a7c50'), (1, 3, '9a7c50'), (2, 3, '9a7c50'), (3, 3, '7a5e3a'), (1, 4, '7a5e3a'), (2, 4, '7a5e3a'), (3, 4, '5e4428'), (4, 4, '5e4428')]
PD_HAT = {'o': OUTLINE, 'd': hx('2c301c'), 'm': hx('474c2c'), 'l': hx('646a40'), 'L': hx('7e8452'), 'b': hx('1e2014')}
# a steel helmet over the hood: a round dome and a short brim
PD_HAT_ROWS = [
    '...oooo....',
    '..oLlmmo...',
    '.oLlmmmmo..',
    '.olmmmmmdo.',
    'odddddddddo',
    '.ooooooooo.',
]
PD_HAT_FALLEN = [
    '..oooo...',
    '.oLlmmo..',
    'olmmmmmdo',
    'oddddddo.',
    '.oooooo..',
]


def plague_doctor(f, name):
    before = f.mask()
    head = None if name in NO_HEAD or name in LYING else head_of(f)
    face = head['face'] if head else []
    recolor(f, PD_TABLE)
    if face:
        fx1 = max(x for x, _ in face)
        fy0 = min(y for _, y in face)
        for x, y in face:
            f.set(x, y, MASK.get(f.rgb(x, y), hx('4a3424')))
        for dx, dy, c in BEAK:
            f.set(fx1 + dx, fy0 + dy, hx(c))
        # a round glass eye in a brass rim, with a glint
        f.set(fx1 - 1, fy0 + 1, hx('d8f0b0'))
        f.set(fx1 - 2, fy0 + 1, hx('8a7a40'))
        f.set(fx1 - 1, fy0, hx('8a7a40'))
        f.set(fx1, fy0 + 1, hx('8a7a40'))
        cx = (head['x0'] + head['x1']) // 2
        ox = cx - 5
        oy = head['top'] - 3
        for j, row in enumerate(PD_HAT_ROWS):
            for i, ch in enumerate(row):
                if ch != '.':
                    f.set(ox + i, oy + j, PD_HAT[ch])
    elif name in LYING:
        for x, y in f.opaque():
            c = f.rgb(x, y)
            if c in MASK:
                f.set(x, y, MASK[c])
        pts = f.opaque()
        if pts:
            x0 = min(x for x, _ in pts)
            y1 = max(y for _, y in pts)
            for j, row in enumerate(PD_HAT_FALLEN):
                for i, ch in enumerate(row):
                    if ch != '.':
                        f.set(x0 - 9 + i, y1 - len(PD_HAT_FALLEN) + 1 + j, PD_HAT[ch])
    f.outline_new(before)


# ------------------------------------------------------------------ Necromancer
NC_TABLE = {
    # the robe: black, a faint violet in the highlights
    hx('b8c8dc'): hx('0e0c12'),
    hx('c4d4e8'): hx('15121b'),
    hx('d8e4f0'): hx('1c1824'),
    hx('e4ecf6'): hx('25202e'),
    hx('f0f6fc'): hx('2f2a3a'),
    hx('ffffff'): hx('3a344a'),
    # gold trim and sash: old bone
    hx('d8b050'): hx('8a8070'),
    hx('fff0b0'): hx('c8c0a4'),
    hx('e0b850'): hx('a89e86'),
    hx('d0501a'): hx('6a6254'),
    # hands: bone
    hx('8a5e4a'): hx('8a8270'),
    hx('c48e6e'): hx('c8c0a8'),
    hx('e0b090'): hx('e4dec8'),
}
GHOST = hx('7dff9a')
BONE = [hx('8a8270'), hx('bab29a'), hx('ddd6c0'), hx('f2eedc')]
SOCKET = hx('120e14')


def necromancer(f, name):
    before = f.mask()
    head = None if name in NO_HEAD or name in LYING else head_of(f)
    face = head['face'] if head else []
    if face:
        fx1 = max(x for x, _ in face)
        fy0 = min(y for _, y in face)
        fy1 = max(y for _, y in face)
        x0, x1, top = head['x0'], head['x1'], head['top']
        # the whole hooded head becomes a bare skull, lit from the front
        skull = [(x, y) for (x, y) in f.opaque() if top <= y <= fy1 and f.rgb(x, y) != OUTLINE and x >= x0 - 1]
    recolor(f, NC_TABLE)
    if face:
        for x, y in skull:
            k = 3 if x >= fx1 else 2 if x >= x0 + 3 else 1 if x >= x0 + 1 else 0
            if y == top + 1 and k > 0:
                k = min(3, k + 1)
            f.set(x, y, BONE[k])
        # a deep eye socket with a ghost-green spark, the nose hole, the cheekbone, the teeth
        f.set(fx1 - 1, fy0, SOCKET)
        f.set(fx1 - 2, fy0, SOCKET)
        f.set(fx1 - 1, fy0 + 1, GHOST)
        f.set(fx1 - 2, fy0 + 1, SOCKET)
        f.set(fx1, fy0 + 2, SOCKET)
        f.set(fx1 - 2, fy0 + 2, BONE[1])
        # grinning teeth, then the jaw below them
        for i, x in enumerate(range(fx1 - 3, fx1 + 2)):
            f.set(x, fy0 + 3, SOCKET if i % 2 else BONE[3])
        for x in range(fx1 - 3, fx1 + 1):
            f.set(x, fy0 + 4, BONE[1] if x < fx1 else BONE[2])
        f.set(fx1 + 1, fy0 + 4, OUTLINE)
        # the temple, shadowed, behind the eye
        f.set(x0 + 2, fy0 + 1, BONE[0])
    elif name in LYING:
        # lying down the head is on the left: the skull
        recolor(f, NC_TABLE)
        pts = f.opaque()
        if pts:
            lx = min(x for x, _ in pts)
            for x, y in pts:
                if x <= lx + 5 and f.rgb(x, y) != OUTLINE:
                    f.set(x, y, BONE[2] if x > lx + 1 else BONE[1])
    f.outline_new(before)


def build(out_id, base, paint):
    src = Image.open(os.path.join(SPR, f'player-{base}.png')).convert('RGBA')
    meta = json.load(open(os.path.join(SPR, f'player-{base}.json')))
    img = src.copy()
    for name, fr in meta['frames'].items():
        r = fr['frame']
        paint(Frame(img, r['x'], r['y'], r['w'], r['h']), name)
    img.save(os.path.join(SPR, f'player-{out_id}.png'))
    meta['meta']['image'] = f'player-{out_id}.png'
    meta['meta']['app'] = 'tools/outfits.py'
    json.dump(meta, open(os.path.join(SPR, f'player-{out_id}.json'), 'w'), indent=1)


# ------------------------------------------------------------------ weapons
class Art:
    """pixel art around a centre (0, 0): +x is where the weapon points"""

    def __init__(self):
        self.p = {}

    def dot(self, x, y, c):
        self.p[(round(x), round(y))] = c

    def line(self, x0, y0, x1, y1, c):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(int(n) + 1):
            self.dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c)


def crossbow():
    a = Art()
    wd, wm, wl = hx('3a2418'), hx('6a4226'), hx('9a6a3c')
    sd, sm, sl = hx('4a4e5a'), hx('8a90a0'), hx('d0d6e4')
    # stock with a heavy butt behind the hand
    for x in range(-6, 9):
        a.dot(x, 0, wl if x > -4 else wm)
        a.dot(x, 1, wm if x > -4 else wd)
    for y in (-1, 2):
        for x in range(-6, -3):
            a.dot(x, y, wd)
    a.dot(0, 2, wd)
    a.dot(1, 2, sd)
    # the steel prod, bowed forward
    for t in range(-6, 8):
        tt = t - 0.5
        x = 9 - (tt * tt) / 14
        a.dot(x, t, sm if abs(tt) < 5 else sd)
        a.dot(x + 1, t, sl if abs(tt) < 3 else sm)
    # string drawn back to the nut, and the silver bolt laid on top
    a.line(6, -6, 2, -1, hx('c8b89a'))
    a.line(6, 7, 2, 2, hx('c8b89a'))
    for x in range(2, 11):
        a.dot(x, -1, sm)
    a.dot(11, -1, sl)
    a.dot(12, -1, hx('f4f6ff'))
    a.dot(2, -2, hx('9a2a30'))
    a.dot(3, -2, hx('9a2a30'))
    return a


def elven_bow():
    a = Art()
    wd, wm, wl = hx('8a6a3a'), hx('c8a868'), hx('ecd8a0')
    n = 9
    for x in range(-n, n + 1):
        y = 2.2 * (x / n) ** 2
        a.dot(x, y, wm)
        if abs(x) <= n - 3:
            a.dot(x, y - 1, wl)
        if abs(x) >= n - 2:
            a.dot(x, y + 1, wd)
    # gold tips curling back, a leaf-green leather grip
    for sx in (-1, 1):
        a.dot((n + 1) * sx, 4, hx('f0d070'))
    for x in (-1, 0, 1):
        a.dot(x, 0, hx('3c6842'))
        a.dot(x, -1, hx('5a8a52'))
    a.line(-n, 4, n, 4, hx('e8e4d8'))
    return a


def silver_bolt():
    a = Art()
    for x in range(-4, 4):
        a.dot(x, 0, hx('6a4226'))
    a.dot(4, 0, hx('d0d6e4'))
    a.dot(5, 0, hx('f4f6ff'))
    a.dot(4, -1, hx('8a90a0'))
    a.dot(4, 1, hx('8a90a0'))
    for x in (-4, -3):
        a.dot(x, -1, hx('9a2a30'))
        a.dot(x, 1, hx('6a1a20'))
    return a


def arrow():
    a = Art()
    for x in range(-6, 5):
        a.dot(x, 0, hx('c8a868'))
    a.dot(5, 0, hx('e4e8f6'))
    a.dot(6, 0, hx('ffffff'))
    a.dot(5, -1, hx('a8b0d0'))
    a.dot(5, 1, hx('a8b0d0'))
    for x in (-6, -5, -4):
        a.dot(x, -1, hx('5a8a52'))
        a.dot(x, 1, hx('3c6842'))
    return a


def censer():
    """the Plague Doctor's censer: a brass ball of burning herbs swung on a short chain"""
    a = Art()
    for x in range(-2, 2):
        a.dot(x, 0, hx('5a3a22'))
        a.dot(x, 1, hx('3a2418'))
    for x in range(2, 8):
        a.dot(x, 0, hx('8a90a0') if x % 2 else hx('4a4e5a'))
    d, m, l, L = hx('6a4a18'), hx('a07a30'), hx('d8b060'), hx('f0d890')
    for y in range(-3, 4):
        for x in range(8, 15):
            if (x - 11) ** 2 + y * y <= 9.5:
                a.dot(x, y, l if (x - 11) + y < -1 else m if (x - 11) + y < 2 else d)
    # vents glowing with burning herbs, and the cap
    for x, y in ((10, -1), (12, 1), (11, 2), (10, 1)):
        a.dot(x, y, hx('9aff5a'))
    a.dot(9, -2, L)
    a.dot(8, 0, d)
    a.dot(7, 0, d)
    return a


def bone_staff():
    """the Necromancer's staff: a thin knotted bone, a small horned skull at the head"""
    a = Art()
    b0, b1, b2 = hx('6a6254'), hx('a89e86'), hx('d8d0b8')
    for x in range(-8, 10):
        a.dot(x, 0, b1 if x % 4 == 0 else b2)
    # the skull, three wide
    for y in range(-1, 2):
        for x in range(10, 14):
            a.dot(x, y, b2 if y < 1 else b1)
    a.dot(12, 0, hx('120e14'))
    a.dot(13, -1, hx('7dff9a'))
    a.dot(13, 1, hx('120e14'))
    # little curled horns
    a.dot(10, -2, b1)
    a.dot(9, -3, b0)
    a.dot(10, 2, b1)
    a.dot(9, 3, b0)
    return a


def bone_spear():
    a = Art()
    for x in range(-7, 4):
        a.dot(x, 0, hx('d8d0b8') if x % 3 else hx('a89e86'))
    for x, y, c in ((4, 0, 'f2eedc'), (5, 0, 'f2eedc'), (6, 0, 'ffffff'), (4, -1, 'a89e86'), (4, 1, 'a89e86'), (3, -1, 'd8d0b8'), (3, 1, 'd8d0b8')):
        a.dot(x, y, hx(c))
    a.dot(-7, -1, hx('7dff9a'))
    a.dot(-7, 1, hx('4ac86a'))
    return a


def rotated(art, n, deg):
    """art turned `deg` clockwise into an n×n frame: 4×4 supersampled majority vote, then a dark outline"""
    import math

    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    h = n // 2
    for y in range(n):
        for x in range(n):
            votes = {}
            for sy in range(4):
                for sx in range(4):
                    dx = x - h + (sx + 0.5) / 4 - 0.5
                    dy = y - h + (sy + 0.5) / 4 - 0.5
                    # inverse rotation back into the art
                    ax, ay = dx * c + dy * s, -dx * s + dy * c
                    col = art.p.get((round(ax), round(ay)))
                    votes[col] = votes.get(col, 0) + 1
            best = max(votes, key=lambda k: (votes[k], k is not None))
            if best is not None and votes[best] >= 5:
                px[x, y] = (*best, 255)
    mask = [[px[x, y][3] > 0 for x in range(n)] for y in range(n)]
    for y in range(n):
        for x in range(n):
            if not mask[y][x] and any(0 <= x + dx < n and 0 <= y + dy < n and mask[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                px[x, y] = (*OUTLINE, 255)
    return img


def weapon_sheet(out_id, art, n):
    cols, rows = 12, 6
    sheet = Image.new('RGBA', (n * cols, n * rows), (0, 0, 0, 0))
    frames = {}
    for i in range(72):
        x, y = (i % cols) * n, (i // cols) * n
        sheet.paste(rotated(art, n, i * 5), (x, y))
        frames[f'r{i}'] = {
            'frame': {'x': x, 'y': y, 'w': n, 'h': n},
            'rotated': False,
            'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': n, 'h': n},
            'sourceSize': {'w': n, 'h': n},
        }
    sheet.save(os.path.join(SPR, f'weapon-{out_id}.png'))
    meta = {'app': 'tools/outfits.py', 'image': f'weapon-{out_id}.png', 'format': 'RGBA8888', 'size': {'w': n * cols, 'h': n * rows}, 'scale': '1'}
    json.dump({'frames': frames, 'meta': meta}, open(os.path.join(SPR, f'weapon-{out_id}.json'), 'w'), indent=1)


if __name__ == '__main__':
    build('witch_hunter_coat', 'garb', witch_hunter)
    build('elven_leathers', 'hunter_leathers', elf_ranger)
    build('plague_doctor', 'mire_leathers', plague_doctor)
    build('necromancer_robes', 'white_cloak', necromancer)
    weapon_sheet('crossbow', crossbow(), 31)
    weapon_sheet('elven_bow', elven_bow(), 27)
    weapon_sheet('silver_bolt', silver_bolt(), 15)
    weapon_sheet('arrow', arrow(), 17)
    weapon_sheet('censer', censer(), 31)
    weapon_sheet('bone_staff', bone_staff(), 33)
    weapon_sheet('bone_spear', bone_spear(), 17)
    print('ok')
