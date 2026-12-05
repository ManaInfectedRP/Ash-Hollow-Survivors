"""
The holiday cosmetics: outfits every hero can wear, sold only in their holiday's month.

Each outfit is the hero's own sheet gradient-mapped (as in tools/skins.py) and then dressed up frame
by frame: a hat, antlers, ears, a beard or a whole new head (a pumpkin, a skull, a yeti's face) is
drawn on the head wherever it is in that frame, and outlined like the rest of the sprite.

    python tools/holiday.py

Writes public/assets/sprites/skin-<hero>-<outfit>.png/.json for every hero, and the holiday weapon
skins wskin-<weapon>-<theme>.png/.json (with their wicon-*.png) for every held weapon. The ids here
must match src/game/cosmetics.ts.
"""
import json
import os
import random
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from outfits import LYING, NO_HEAD, Frame, head_of  # noqa: E402
from skins import HEROES, HELD, OUTLINE, SKIN, SPR, cloth_table, hx, lum, ramp, sample, weapon_icon  # noqa: E402

SKIN_ORDER = sorted(SKIN, key=lum)


def stamp(f, rows, pal, ox, oy):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != '.':
                f.set(ox + i, oy + j, pal[ch])


def head_fill(f, orig, head, r, rows=6, pad=1):
    """repaint the head (helmet, hood, face) along ramp `r` by its old brightness: a new head"""
    for y in range(head['top'], head['top'] + rows):
        for x in range(head['x0'] - pad, head['x1'] + 2):
            c = orig.rgb(x, y)
            if c is None or c == OUTLINE:
                continue
            f.set(x, y, sample(r, 0.15 + 0.85 * lum(c) / 0.85))


# ------------------------------------------------------------------ hats and heads

RED = {'d': hx('8a1018'), 'r': hx('c81e28'), 'R': hx('ee4a40'), 'w': hx('d8dce6'), 'W': hx('ffffff'), 'o': OUTLINE}
SANTA_HAT = [
    '....ddrr...',
    '.ww.drrRr..',
    'wWw..drrRr.',
    '.w...drrrRr',
    '.wwwwwwwwWW',
]


def santa_hat(f, h):
    cx = (h['x0'] + h['x1']) // 2
    stamp(f, SANTA_HAT, RED, cx - 5, h['top'] - 3)


def beard(f, h, c=('b8bcc8', 'eef0f6', 'ffffff')):
    lo, mid, hi = (hx(v) for v in c)
    x1, t = h['x1'], h['top']
    for x, y, k in [
        (x1 - 1, t + 4, hi), (x1, t + 4, hi),
        (x1 - 3, t + 5, mid), (x1 - 2, t + 5, hi), (x1 - 1, t + 5, hi), (x1, t + 5, hi), (x1 + 1, t + 5, mid),
        (x1 - 3, t + 6, lo), (x1 - 2, t + 6, mid), (x1 - 1, t + 6, hi), (x1, t + 6, hi), (x1 + 1, t + 6, mid),
        (x1 - 2, t + 7, lo), (x1 - 1, t + 7, mid), (x1, t + 7, hi),
        (x1 - 1, t + 8, lo), (x1, t + 8, mid),
    ]:
        f.set(x, y, k)


ANTLER = {'a': hx('8a5a30'), 'A': hx('c89058')}
ANTLERS = [
    'A.A...A.A',
    '.aA...aA.',
    '..a...a..',
]


def eye(f, h, c='120e14', dy=3, dx=-1):
    f.set(h['x1'] + dx, h['top'] + dy, hx(c))


def face_patch(f, h, c, rows=(2, 6), back=3):
    """the face: a patch of `c` at the front of the head"""
    for y in range(h['top'] + rows[0], h['top'] + rows[1]):
        for x in range(h['x1'] - back, h['x1'] + 1):
            if f.get(x, y)[3] and f.rgb(x, y) != OUTLINE:
                f.set(x, y, c)


EGGSHELL = {'w': hx('f4f0e4'), 'W': hx('ffffff'), 's': hx('c8c0ae')}
EGG_CAP = [
    '..wWWw..',
    '.wwWWwws',
    'swwwwwws',
    'w.ws.w.s',
]
BUNNY = {'w': hx('e8e4ee'), 'W': hx('ffffff'), 'p': hx('f0a0bc')}
BUNNY_EARS = [
    '.ww..ww',
    'wpw.wpw',
    'wpw.wpw',
    'wpw.wpw',
    '.w...w.',
]
FLOWERS = [hx('ffe040'), hx('ff80b0'), hx('70a8ff'), hx('ffffff'), hx('ff6a4a')]
LEAF = hx('4a9a3a')
STRAW = {'s': hx('c8a050'), 'S': hx('f0d080'), 'b': hx('2a6ad8'), 'y': hx('ffd030')}
STRAW_HAT = [
    '...SSSS...',
    '..sSSSSs..',
    '..bbbbby..',
    'ssSSSSSSss',
]
PUMPKIN = ramp('5a1e04', 'a04008', 'e06a10', 'ff9a30', 'ffc870')
GLOW = hx('fff060')
BONE = ramp('4a4438', '8a8270', 'c8c0a8', 'eee8d6', 'ffffff')
WITCH = {'m': hx('3a1a5a'), 'M': hx('5e2a8a'), 'g': hx('50c040'), 'y': hx('ffd030')}
WITCH_HAT = [
    'mM.........',
    '.mMM.......',
    '..mMM......',
    '..mMMM.....',
    '.mmMMMM....',
    '.ggggyg....',
    'mmmMMMMMMm.',
]


def santa(f, o, h, name):
    santa_hat(f, h)
    beard(f, h)


def reindeer(f, o, h, name):
    cx = (h['x0'] + h['x1']) // 2
    stamp(f, ANTLERS, ANTLER, cx - 4, h['top'] - 3)
    f.set(h['x1'] + 1, h['top'] + 4, hx('ff2020'))
    f.set(h['x1'] + 1, h['top'] + 3, hx('ff9080'))


def yeti(f, o, h, name):
    head_fill(f, o, h, ramp('6a7a96', 'a8b8d0', 'e4ecf6', 'ffffff'))
    face_patch(f, h, hx('5a6a8a'), rows=(3, 6), back=2)
    eye(f, h, '0a0a14', 3, -1)
    f.set(h['x1'], h['top'] + 5, hx('2a2030'))
    # little horns
    f.set(h['x0'] + 1, h['top'] - 1, hx('c8c0a8'))
    f.set(h['x0'] + 2, h['top'] - 1, hx('c8c0a8'))
    f.set(h['x0'] + 1, h['top'] - 2, hx('eee8d6'))


def grinch(f, o, h, name):
    head_fill(f, o, h, ramp('1e4a10', '3a7a1a', '6ab030', 'a0e050'))
    eye(f, h, 'ffe020', 3, -1)
    f.set(h['x1'] - 1, h['top'] + 5, hx('1a2a0a'))
    f.set(h['x1'], h['top'] + 5, hx('1a2a0a'))
    f.set(h['x1'] - 2, h['top'] + 4, hx('1a2a0a'))
    santa_hat(f, h)


def chick(f, o, h, name):
    head_fill(f, o, h, ramp('a07010', 'e0b020', 'ffe040', 'fff8a0'))
    eye(f, h, '120e14', 3, -1)
    f.set(h['x1'] + 1, h['top'] + 4, hx('ff8a10'))
    f.set(h['x1'] + 2, h['top'] + 4, hx('e06a00'))
    f.set(h['x1'] + 1, h['top'] + 5, hx('c05a00'))
    cx = (h['x0'] + h['x1']) // 2
    for dx, dy in ((0, -1), (1, -2), (-1, -2), (0, -3)):
        f.set(cx + dx, h['top'] + dy, hx('fff080'))


def egg(f, o, h, name):
    cx = (h['x0'] + h['x1']) // 2
    stamp(f, EGG_CAP, EGGSHELL, cx - 4, h['top'] - 2)


def bunny(f, o, h, name):
    head_fill(f, o, h, ramp('8a8496', 'c8c4d4', 'eceaf4', 'ffffff'))
    eye(f, h, '3a1a2a', 3, -1)
    f.set(h['x1'] + 1, h['top'] + 4, hx('ff80a8'))
    cx = (h['x0'] + h['x1']) // 2
    stamp(f, BUNNY_EARS, BUNNY, cx - 4, h['top'] - 5)


def flowercrown(f, o, h, name):
    for i, x in enumerate(range(h['x0'] - 1, h['x1'] + 2)):
        f.set(x, h['top'], LEAF)
        if i % 2 == 0:
            f.set(x, h['top'] - 1, FLOWERS[(i // 2) % len(FLOWERS)])


def folk(f, o, h, name):
    for x in range(h['x0'] - 1, h['x1'] + 2):
        f.set(x, h['top'] + 1, hx('d82020') if x % 2 else hx('ffd030'))
    for x in range(h['x0'], h['x1'] + 1):
        f.set(x, h['top'], hx('d82020'))


def midnightsun(f, o, h, name):
    cx = (h['x0'] + h['x1']) // 2
    stamp(f, STRAW_HAT, STRAW, cx - 5, h['top'] - 2)
    t, x1 = h['top'], h['x1']
    for x in range(x1 - 4, x1 + 1):
        f.set(x, t + 3, hx('0a0a10'))
    for x in (x1 - 1, x1):
        f.set(x, t + 4, hx('1a1a28'))
    f.set(x1, t + 3, hx('70e0ff'))


def pumpkin(f, o, h, name):
    head_fill(f, o, h, PUMPKIN, rows=7)
    t, x1 = h['top'], h['x1']
    for x, y in ((x1 - 1, t + 2), (x1 - 3, t + 2), (x1 - 2, t + 3), (x1 - 3, t + 4), (x1 - 2, t + 5), (x1 - 1, t + 5), (x1, t + 4)):
        f.set(x, y, GLOW)
    cx = (h['x0'] + h['x1']) // 2
    f.set(cx, t - 1, hx('3a7a1a'))
    f.set(cx - 1, t - 2, hx('4a9a2a'))


def skeleton(f, o, h, name):
    head_fill(f, o, h, BONE)
    t, x1 = h['top'], h['x1']
    for x, y in ((x1 - 1, t + 2), (x1 - 2, t + 2), (x1 - 1, t + 3), (x1 - 2, t + 3), (x1, t + 4)):
        f.set(x, y, hx('120e14'))
    for x in (x1 - 2, x1):
        f.set(x, t + 5, hx('5a5448'))
    # ribs down the chest
    cx = (h['x0'] + h['x1']) // 2
    for y in range(t + 8, t + 14, 2):
        for x in range(cx - 1, cx + 3):
            p = f.rgb(x, y)
            if p is not None and p != OUTLINE:
                f.set(x, y, BONE[3] if x > cx else BONE[2])


def vampire(f, o, h, name):
    head_fill(f, o, h, ramp('6a6478', 'b0aabe', 'e0dcea', 'f6f4fc'))
    t, x0, x1 = h['top'], h['x0'], h['x1']
    # slicked black hair with a widow's peak
    for x in range(x0 - 1, x1 + 1):
        f.set(x, t, hx('0e0a14'))
        if x < x1 - 1:
            f.set(x, t + 1, hx('1a1424'))
    f.set(x1 - 1, t + 2, hx('1a1424'))
    for y in range(t + 2, t + 6):
        f.set(x0 - 1, y, hx('0e0a14'))
    eye(f, h, 'ff1a2a', 3, -1)
    f.set(x1, t + 5, hx('ffffff'))
    # the collar standing up behind the head
    for y in range(t + 3, t + 8):
        f.set(x0 - 2, y, hx('a01020') if y > t + 4 else hx('1a0a10'))


def witch(f, o, h, name):
    head_fill(f, o, h, ramp('2a5a1e', '50902e', '86c050', 'b8e080'))
    eye(f, h, 'ffe020', 3, -1)
    f.set(h['x1'] + 1, h['top'] + 4, hx('6aa040'))
    for y in range(h['top'] + 1, h['top'] + 7):
        f.set(h['x0'] - 1, y, hx('2a0e3a'))
    cx = (h['x0'] + h['x1']) // 2
    stamp(f, WITCH_HAT, WITCH, cx - 4, h['top'] - 6)


# outfit id -> (base ramp, accent ramp, second ramp or None, skin ramp or None, head painter,
#               sparkle colors, bands of ramps by row or None)
OUTFITS = {
    # Christmas: white & red
    'santa': (ramp('3a0408', '7a0c14', 'b81a24', 'e03a3a', 'ff7a70'), ramp('c8ccd8', 'f0f2f8', 'ffffff'), ramp('1a1418', '2a2228', '3a3036', '4a3e44', '5e5056'), None, santa, None, None),
    'reindeer': (ramp('2a1408', '50280e', '7a4218', 'a86a30', 'd8a060'), ramp('c8b8a0', 'f0e6d4', 'ffffff'), ramp('8a1018', 'b81a24', 'e03a3a', 'ff7a70', 'ffb0a0'), None, reindeer, None, None),
    'yeti': (ramp('5a6a86', '8a9ab4', 'c0ccde', 'e8eef6', 'ffffff'), ramp('5ab0ff', 'a0e0ff', 'ffffff'), ramp('3a4660', '5a6a86', '8a9ab4', 'b8c4d8', 'dde4f0'), ramp('4a5670', '7a88a4', 'a8b4cc'), yeti, [hx('ffffff')], None),
    'grinch': (ramp('8a1018', 'b81a24', 'e03a3a', 'ff7a70', 'ffb0a0'), ramp('c8ccd8', 'f0f2f8', 'ffffff'), ramp('1e4a10', '2e6a18', '4a8a28', '6ab030', '9ad050'), ramp('2e6a18', '4a8a28', '7ab838'), grinch, None, None),
    # Easter: eggs & chickens
    'chick': (ramp('8a6008', 'c89a10', 'f0c820', 'ffe050', 'fff6a0'), ramp('c05a00', 'ff8a10', 'ffc060'), ramp('a07010', 'd0a020', 'f0d040', 'ffe878', 'fff8c0'), ramp('d09a10', 'f0c820', 'ffe050'), chick, None, None),
    'paintedegg': (None, ramp('a060c0', 'e0a0ff', 'ffffff'), None, None, egg, [hx('ffffff')], [
        ramp('6a3a5a', 'b070a0', 'f0a8d0', 'ffd8ec'), ramp('3a5a6a', '70a0c0', 'a8d8f0', 'd8f2ff'),
        ramp('5a6a3a', '98b070', 'd0f0a8', 'f0ffd8'), ramp('6a5a3a', 'c0a070', 'f8dca0', 'fff4d8'),
    ]),
    'easterbunny': (ramp('7a7488', 'b0aac0', 'dcd8e6', 'f4f2fa', 'ffffff'), ramp('e06a90', 'ffa0c0', 'ffe0ec'), ramp('6a3a5a', '9a5a80', 'd090b0', 'f0b8d0', 'ffe0ee'), ramp('b0aac0', 'dcd8e6', 'f4f2fa'), bunny, None, None),
    # Midsummer: dressed up for the pole
    'flowercrown': (ramp('7a7a72', 'b8b8ae', 'e4e4da', 'f8f8f0', 'ffffff'), ramp('1a5ad0', '4a8aff', 'b0d0ff'), ramp('2a4a1a', '3a6a2a', '5a9a3a', '8ac860', 'c0f090'), None, flowercrown, FLOWERS, None),
    'folkdrakt': (ramp('0a1a4a', '14307a', '2050b0', '4a7ad8', '90b8ff'), ramp('a01010', 'e02a2a', 'ffa090'), ramp('6a4a08', 'b08a10', 'e8c020', 'ffe050', 'fff4b0'), None, folk, None, None),
    'midnightsun': (ramp('5a1a14', 'a03a2a', 'e86a50', 'ff9a7a', 'ffd0b8'), ramp('d0a010', 'ffd030', 'fff4b0'), ramp('0a3a3a', '106060', '1a9090', '40c8c0', 'a0f0e8'), None, midnightsun, [hx('ffe040'), hx('ffffff')], None),
    # Halloween: scary
    'pumpkinhead': (ramp('0e0618', '24103a', '3e1a5c', '5e2a84', '8a4ab0'), ramp('208a30', '50ff60', 'd0ffd0'), ramp('3a1204', '6a2408', 'a04010', 'd06a20', 'f0a050'), None, pumpkin, None, None),
    'skeleton': (ramp('040304', '0c0a0e', '18141c', '2a242e', '403846'), ramp('8a8270', 'eee8d6', 'ffffff'), ramp('1a181e', '2a2830', '3c3a44', '56525e', '78747e'), BONE[1:4], skeleton, None, None),
    'vampire': (ramp('060406', '120a10', '22121c', '361c2a', '502a3c'), ramp('8a0a14', 'e01a2a', 'ff7a80'), ramp('3a0408', '6a0810', 'a01020', 'd0283a', 'f06070'), ramp('b0aabe', 'e0dcea', 'f6f4fc'), vampire, None, None),
    'witch': (ramp('100618', '24103a', '3a1a5a', '5a2a84', '8a50b8'), ramp('40a020', '80f040', 'e0ffb0'), ramp('0a1a0a', '1a3a14', '2a5a1e', '4a8a30', '80c050'), ramp('50902e', '86c050', 'b8e080'), witch, None, None),
}

SEASONS = {
    'xmas': ['santa', 'reindeer', 'yeti', 'grinch'],
    'easter': ['chick', 'paintedegg', 'easterbunny'],
    'midsummer': ['flowercrown', 'folkdrakt', 'midnightsun'],
    'halloween': ['pumpkinhead', 'skeleton', 'vampire', 'witch'],
}


def build(hero, sheet, outfit):
    base, accent, second, skin, paint, sparkle, bands = OUTFITS[outfit]
    src = Image.open(os.path.join(SPR, f'player-{sheet}.png')).convert('RGBA')
    meta = json.load(open(os.path.join(SPR, f'player-{sheet}.json')))
    table, trim, lo, hi = cloth_table(src, base or bands[0], accent, second)
    skin_map = {c: sample(skin, i / 2) for i, c in enumerate(SKIN_ORDER)} if skin else {}
    px = src.load()
    out = src.copy()
    op = out.load()
    rng = random.Random(f'{hero}-{outfit}')
    w, h = src.size
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if not p[3]:
                continue
            c = p[:3]
            if c in skin_map:
                op[x, y] = (*skin_map[c], p[3])
            elif c in table:
                n = table[c]
                if bands and c not in trim:
                    t = (lum(c) - lo) / ((hi - lo) or 1)
                    n = sample(bands[((y % 32) // 3) % len(bands)], t)
                if sparkle and c not in trim and lum(c) > lo + (hi - lo) * 0.3 and rng.random() < 0.03:
                    n = rng.choice(sparkle)
                op[x, y] = (*n, p[3])
    # dress the head, frame by frame
    for name, fr in meta['frames'].items():
        r = fr['frame']
        f = Frame(out, r['x'], r['y'], r['w'], r['h'])
        if name in NO_HEAD or name in LYING:
            continue
        orig = Frame(src, r['x'], r['y'], r['w'], r['h'])
        head = head_of(orig)
        if not head:
            continue
        before = f.mask()
        paint(f, orig, head, name)
        f.outline_new(before)
    name = f'skin-{hero}-{outfit}'
    out.save(os.path.join(SPR, f'{name}.png'), optimize=True)
    meta.setdefault('meta', {})['image'] = f'{name}.png'
    meta['meta']['app'] = 'tools/holiday.py'
    json.dump(meta, open(os.path.join(SPR, f'{name}.json'), 'w'), indent=1)


# ------------------------------------------------------------------ holiday weapons

# theme -> stripes (each a dark..light ramp), running out from the hand
STRIPES = {
    'candy': [ramp('8a0a14', 'd81e28', 'ff6a60'), ramp('b8bcc8', 'f4f4f8', 'ffffff')],
    'eggshell': [ramp('a0608a', 'f0a8d0', 'ffe0f0'), ramp('6088a8', 'a8d8f0', 'e8f8ff'), ramp('80a060', 'd0f0a8', 'f8ffe8'), ramp('b09060', 'f8dca0', 'fff8e8')],
    'maypole': [ramp('103a9a', '2a6ad8', '90b8ff'), ramp('b08a10', 'ffd030', 'fff4b0'), ramp('2a6a1a', '4a9a3a', 'a0e080')],
    'jack': [ramp('8a3008', 'ff7a10', 'ffc060'), ramp('0a0608', '1e1418', '3a2a30')],
}


def weapon_stripes(held, theme):
    src = Image.open(os.path.join(SPR, f'weapon-{held}.png')).convert('RGBA')
    px = src.load()
    w, h = src.size
    cols = {px[x, y][:3] for y in range(h) for x in range(w) if px[x, y][3] and px[x, y][:3] != OUTLINE}
    lo, hi = min(map(lum, cols)), max(map(lum, cols))
    n = w // 12
    st = STRIPES[theme]
    out = src.copy()
    op = out.load()
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if not p[3] or p[:3] == OUTLINE:
                continue
            t = (lum(p[:3]) - lo) / ((hi - lo) or 1)
            fx, fy = x % n - n // 2, y % n - n // 2
            d = (fx * fx + fy * fy) ** 0.5
            op[x, y] = (*sample(st[int(d / 2) % len(st)], t), p[3])
    name = f'wskin-{held}-{theme}'
    out.save(os.path.join(SPR, f'{name}.png'), optimize=True)
    meta = json.load(open(os.path.join(SPR, f'weapon-{held}.json')))
    meta.setdefault('meta', {})['image'] = f'{name}.png'
    meta['meta']['app'] = 'tools/holiday.py'
    json.dump(meta, open(os.path.join(SPR, f'{name}.json'), 'w'), indent=1)
    return name


if __name__ == '__main__':
    only = sys.argv[1:]
    n = 0
    for held in HELD:
        for theme in STRIPES:
            weapon_icon(weapon_stripes(held, theme))
            n += 1
    print('weapons', n)
    n = 0
    for hero, (sheet, _) in HEROES.items():
        for outfit in OUTFITS:
            if only and outfit not in only:
                continue
            build(hero, sheet, outfit)
            n += 1
    print('outfits', n)
