"""
The Ember Bearer's own sheet, built from the Hollow's: a charred husk with glowing cracks and a
flame burning on its head (it carries the Ember Shard). Same frames and layout as hollow.png.

    python tools/bearer.py
"""
import json
import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SPR = ROOT / 'public' / 'assets' / 'sprites'
OUTLINE = (0x11, 0x0D, 0x16)
FW, FH = 48, 32


def hexc(s):
    return tuple(int(s[i:i + 2], 16) for i in (1, 3, 5))


# hollow colour -> charred / glowing colour
MAP = {
    # deep shadows and boots: soot
    '#2a1c12': '#1a1214', '#2a2420': '#1c1618', '#2e261c': '#1e1719', '#2e2620': '#1e1719',
    # rags and the body's mid tones: charcoal
    '#4a3422': '#2c2022', '#4a3e32': '#30262a', '#4e4436': '#342a2c', '#54442f': '#3a2a28',
    '#655546': '#42302c', '#6a5c48': '#483430', '#6e6250': '#4c3832', '#7a5a40': '#5a3826',
    # the lit skin: hot cracks
    '#8c7e68': '#6a3a24', '#9a8a70': '#a8461e', '#a08060': '#c05a1c',
    '#bcac8c': '#ff9a30', '#c0a080': '#ffb040',
    # the belt buckle and the eye: white-hot
    '#a07828': '#ff7a1a', '#e0b850': '#ffe070', '#ff4a30': '#fff2a0',
}
MAP = {hexc(k): hexc(v) for k, v in MAP.items()}

# a flame on the head, two shapes to flicker between: (dx, dy, colour) with dy going up from the head
Y, O, R, D = hexc('#fff2a0'), hexc('#ffa030'), hexc('#e0501c'), hexc('#6a1a10')
FLAMES = [
    [(0, 1, Y), (-1, 1, O), (1, 1, O), (0, 2, Y), (-1, 2, O), (1, 2, R), (0, 3, O), (1, 3, R), (0, 4, R), (1, 5, R)],
    [(0, 1, Y), (-1, 1, O), (1, 1, O), (0, 2, Y), (-1, 2, R), (1, 2, O), (0, 3, O), (-1, 3, R), (0, 4, R), (-1, 5, R)],
]


EYE = hexc('#ff4a30')


def flame(img, src, ox, oy, k):
    """draw flame k standing on the head top of the frame at (ox, oy)"""
    px = img.load()
    sp = src.load()
    # the head is found from the eye, so a raised club is not mistaken for it
    eye = next(((x, y) for y in range(FH) for x in range(FW) if sp[ox + x, oy + y][:3] == EYE), None)
    cols = range(FW) if eye is None else range(max(0, eye[0] - 4), min(FW, eye[0] + 2))
    top = None
    for y in range(FH):
        xs = [x for x in cols if px[ox + x, oy + y][3] > 0]
        if xs:
            top = (y, xs)
            break
    if top is None:
        return
    y0, xs = top
    cx = round(sum(xs) / len(xs))
    pts = {(cx + dx, y0 - dy): c for dx, dy, c in FLAMES[k]}
    # a dark-red rim where the flame meets the air, in the sheet's outlined style
    rim = set()
    for (x, y) in pts:
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1)):
            if (nx, ny) not in pts and 0 <= nx < FW and 0 <= ny < FH and px[ox + nx, oy + ny][3] == 0:
                rim.add((nx, ny))
    for (x, y) in rim:
        px[ox + x, oy + y] = D + (255,)
    for (x, y), c in pts.items():
        if 0 <= y < FH:
            px[ox + x, oy + y] = c + (255,)


def main():
    src = Image.open(SPR / 'hollow.png').convert('RGBA')
    meta = json.loads((SPR / 'hollow.json').read_text())
    out = src.copy()
    px = out.load()
    miss = set()
    for y in range(out.height):
        for x in range(out.width):
            p = px[x, y]
            if p[3] == 0 or p[:3] == OUTLINE:
                continue
            c = MAP.get(p[:3])
            if c is None:
                miss.add(p[:3])
                continue
            px[x, y] = c + (p[3],)
    if miss:
        print('unmapped colours:', ['#%02x%02x%02x' % m for m in miss])
    for i, (name, f) in enumerate(meta['frames'].items()):
        if name == 'dead':
            continue  # snuffed out
        r = f['frame']
        flame(out, src, r['x'], r['y'], i % 2)
    out.save(SPR / 'bearer.png')
    shutil.copy(SPR / 'hollow.json', SPR / 'bearer.json')
    j = json.loads((SPR / 'bearer.json').read_text())
    if 'meta' in j and 'image' in j['meta']:
        j['meta']['image'] = 'bearer.png'
        (SPR / 'bearer.json').write_text(json.dumps(j, indent=1))
    print('wrote bearer.png / bearer.json')


if __name__ == '__main__':
    main()
