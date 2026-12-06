"""
The Ashen Deep's outfits: miners and the things that live down there, each in a helmet whose lamp
burns. Earned with the Deep's achievements, worn by every hero.

Built like the holiday outfits (tools/holiday.py): the hero's own sheet gradient-mapped to new cloth,
then a helmet drawn on the head frame by frame, wherever the head is in that frame. The lamp sits on
the helmet's front; the game draws its glow (src/game/core/Player.ts), these sheets only the lamp.

    python tools/miners.py

Writes public/assets/sprites/skin-<hero>-<outfit>.png/.json for every hero. The ids here must match
src/game/cosmetics.ts (DEEP_OUTFITS).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import holiday  # noqa: E402
from holiday import eye, face_patch, stamp  # noqa: E402
from skins import HEROES, OUTLINE, hx, ramp  # noqa: E402


# ------------------------------------------------------------------ helmets

def helmet(f, h, rows, pal, lift=2):
    """a helmet over the top of the head, its brim on the head's top row + 1, the lamp to the front"""
    cx = (h['x0'] + h['x1']) // 2
    stamp(f, rows, pal, cx - 5, h['top'] - lift)


# a brass miner's helmet, the lamp a bright disc on a steel rim
BRASS = {
    'd': hx('7a5418'), 'b': hx('c89430'), 'B': hx('f0c860'), 'h': hx('fff0b0'),
    's': hx('6a6e78'), 'L': hx('fff6c8'), 'W': hx('ffffff'), 'Y': hx('ffd040'), 'o': OUTLINE,
}
MINER_HELMET = [
    '...dbbbd...',
    '..dbbBhbd..',
    '.dbbbbBBsL.',
    '.dbbbbbbsWY',
    'ddddddddssY',
]

# a dented iron pot with a stub of candle burning on its front
IRON = {
    'd': hx('2a2a30'), 'b': hx('4a4a54'), 'B': hx('6e6e7a'), 'h': hx('9a9aa8'), 'r': hx('7a3a20'),
    'c': hx('e8dcc0'), 'L': hx('ffb040'), 'W': hx('fff2a0'), 'Y': hx('ff7a20'), 'o': OUTLINE,
}
DWELLER_HELMET = [
    '.......W...',
    '...dbbbLY..',
    '..dbBhbcd..',
    '.dbrbbBcb..',
    'dddddrddd..',
]

# black crystal-iron, a shard of titanite set in its brow that burns pale blue
CRYSTAL = {
    'd': hx('101420'), 'b': hx('222a3e'), 'B': hx('3a4866'), 'h': hx('5a6e98'),
    'c': hx('5ab0ff'), 'L': hx('a8e0ff'), 'W': hx('ffffff'), 'Y': hx('70c8ff'), 'o': OUTLINE,
}
DELVER_HELMET = [
    '....c......',
    '...dLbd....',
    '..dbcBhd...',
    '.dbbbbBhLW.',
    'dddddddbLWY',
]


def soot(f, h):
    """smudges of coal dust on the face"""
    t, x1 = h['top'], h['x1']
    for x, y in ((x1 - 2, t + 5), (x1, t + 6), (x1 - 3, t + 4)):
        c = f.rgb(x, y)
        if c is not None and c != OUTLINE:
            r, g, b = c
            f.set(x, y, (r * 3 // 5, g * 3 // 5, b * 3 // 5))


def miner(f, o, h, name):
    helmet(f, h, MINER_HELMET, BRASS)
    soot(f, h)


def cavedweller(f, o, h, name):
    # pale, long in the dark, with eyes that catch the light
    face_patch(f, h, hx('b8bcc8'), rows=(3, 7), back=3)
    eye(f, h, 'ffe060', 4, -1)
    f.set(h['x1'] - 3, h['top'] + 4, hx('ffe060'))
    f.set(h['x1'] - 1, h['top'] + 6, hx('5a5e6a'))
    helmet(f, h, DWELLER_HELMET, IRON)


def deepdelver(f, o, h, name):
    face_patch(f, h, hx('1a1e2a'), rows=(3, 7), back=3)
    eye(f, h, '70c8ff', 4, -1)
    f.set(h['x1'] - 2, h['top'] + 4, hx('70c8ff'))
    helmet(f, h, DELVER_HELMET, CRYSTAL)


# outfit id -> (base ramp, accent ramp, second ramp or None, skin ramp or None, head painter,
#               sparkle colors, bands of ramps by row or None), as in holiday.OUTFITS
DEEP = {
    # a miner's work clothes: tan canvas, leather and brass
    'miner': (ramp('2a1a0c', '4a3018', '74502a', 'a07a44', 'd0b078'), ramp('8a6418', 'd8a838', 'fff0a0'), ramp('141c2a', '22304a', '34486a', '4a6488', '7a94b4'), None, miner, None, None),
    # rags gone grey in the dark, skin that has not seen the sun
    'cavedweller': (ramp('12140e', '22261a', '363a28', '4e5238', '6e7050'), ramp('a04010', 'ff8a30', 'ffe0a0'), ramp('1a1418', '2e2428', '443840', '5e5058', '807078'), ramp('8a8e9a', 'b8bcc8', 'dde0e8'), cavedweller, None, None),
    # crystal-iron plate, titanite glinting all over it
    'deepdelver': (ramp('06080e', '101420', '1e2638', '323e58', '4e5e82'), ramp('2a70c0', '70c8ff', 'e8f8ff'), ramp('0a0c14', '161a28', '262c40', '3a4260', '586488'), None, deepdelver, [hx('a8e0ff'), hx('ffffff')], None),
}


if __name__ == '__main__':
    holiday.OUTFITS.update(DEEP)
    only = sys.argv[1:]
    n = 0
    for hero, (sheet, _) in HEROES.items():
        for outfit in DEEP:
            if only and outfit not in only:
                continue
            holiday.build(hero, sheet, outfit)
            n += 1
    print('outfits', n)
