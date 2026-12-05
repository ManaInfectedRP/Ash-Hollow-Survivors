"""
Builds the cosmetic outfits (skins) for every hero from the hero's own sheet.

Every frame is gradient-mapped: the outline and the skin stay, the cloth is repainted along a
"base" ramp by its brightness, and the bright, saturated trim (gold, fire, gems) along an "accent"
ramp. Animations stay exactly in step with the hero's sheet and player.bones.json.

    python tools/skins.py

Writes public/assets/sprites/skin-<hero>-<skin>.png/.json. The ids here must match
src/game/cosmetics.ts.

Weapon skins the same way: the held weapon's 72-step rotation sheet gradient-mapped along a weapon
theme (wskin-<weapon>-<theme>.png/.json), and a small icon of every held weapon and weapon skin for
the Skins page (wicon-<sheet>.png).
"""
import colorsys
import json
import os
import random

from PIL import Image

SPR = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'sprites')

OUTLINE = (0x11, 0x0D, 0x16)
SKIN = {(0x8A, 0x5E, 0x4A), (0xC4, 0x8E, 0x6E), (0xE0, 0xB0, 0x90)}


def hx(s):
    s = s.lstrip('#')
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def ramp(*cols):
    return [hx(c) for c in cols]


# name -> (base ramp dark..light, accent ramp dark..light, sparkle color or None)
THEMES = {
    'crimson': (ramp('1a0a0e', '4a0f18', '8a1c24', 'c8383a', 'f08070'), ramp('8a6a20', 'e0b850', 'fff0a0'), None),
    'obsidian': (ramp('0c0a10', '1c1a24', '302c3a', '4c4658', '7a7488'), ramp('a07828', 'f0c850', 'fff4c0'), None),
    'frostfire': (ramp('0a1a2a', '1a3a5a', '2a6a9a', '6ab8e8', 'd8f4ff'), ramp('c04010', 'ff8a30', 'ffe0a0'), None),
    'voidcinder': (ramp('0e0818', '2a1240', '4a2070', '7a40b0', 'c090f0'), ramp('6a20a0', 'd060ff', 'ffd0ff'), None),
    'winterbane': (ramp('080c1a', '141e3a', '243458', '465a80', '8ea4c8'), ramp('8a96aa', 'd8e0ee', 'ffffff'), None),
    'aurora': (ramp('061a1a', '0e3a36', '1a6a5a', '3aa88a', '9af0c8'), ramp('a03080', 'ff70c0', 'ffd0f0'), None),
    'nightstalker': (ramp('08060c', '16121e', '261e34', '3c3050', '5e4c78'), ramp('5a1a7a', 'b050e0', 'f0c0ff'), None),
    'autumnfang': (ramp('1e0e06', '4a2010', '8a4018', 'c8702a', 'f0b060'), ramp('8a2a10', 'e05a20', 'ffc080'), None),
    'sakura': (ramp('2a1020', '6a2a4a', 'b0507a', 'e890b0', 'fff0f6'), ramp('a06090', 'ffb0d8', 'ffffff'), None),
    'mourning': (ramp('060608', '121216', '22222a', '3a3a46', '62626e'), ramp('707884', 'c8ccd8', 'ffffff'), None),
    'bonewhite': (ramp('3a3428', '6e6650', 'a89e86', 'd8d0b8', 'f6f2e4'), ramp('5a8a4a', '9ad070', 'e0ffc0'), None),
    'plaguerot': (ramp('0e140a', '1e2e12', '3a5420', '6a8a30', 'b0c860'), ramp('5a8a10', 'b0ff30', 'f0ffb0'), None),
    'thunderhead': (ramp('101218', '242a36', '3e4658', '687488', 'a8b4c8'), ramp('c09010', 'ffe040', 'ffffc0'), None),
    'abyssal': (ramp('020c14', '06222e', '0e4250', '1a7480', '50c0c0'), ramp('108a8a', '40f0e0', 'd0fff8'), None),
    'sunforged': (ramp('3a2a0c', '7a5a18', 'c09030', 'f0d070', 'fff8d8'), ramp('e0a020', 'ffffff', 'ffffff'), None),
    'usurper': (ramp('0c0a0a', '241e1e', '3e3434', '5e4e4e', '8a7474'), ramp('8a1010', 'e03020', 'ff9a80'), None),
    'inquisitor': (ramp('4a4440', '8a8480', 'c8c4bc', 'ece8e0', 'ffffff'), ramp('6a0a10', 'c01a20', 'ff6050'), None),
    'hexbound': (ramp('0e0618', '24103a', '3e1a5c', '5e2a84', '8a4ab0'), ramp('208a30', '50ff60', 'd0ffd0'), None),
    'moonwood': (ramp('0e121e', '1e2840', '34446a', '5a72a0', 'a8c0e8'), ramp('8a96b0', 'e0e8ff', 'ffffff'), None),
    'emberleaf': (ramp('1a0806', '481410', '8a2a16', 'c85a24', 'f0a050'), ramp('c09020', 'ffd040', 'fff4c0'), None),
    'blackdeath': (ramp('040304', '0c0a0c', '201a20', '362c36', '584c58'), ramp('6a0008', 'd01020', 'ff6060'), None),
    'alchemist': (ramp('1a1206', '4a3010', '8a6024', 'c09040', 'f0d090'), ramp('108a80', '30e0d0', 'c0fff8'), None),
    'lich': (ramp('060e1a', '102438', '1e4462', '4a7ea0', 'b0e0f8'), ramp('40a0e0', '9af0ff', 'ffffff'), None),
    'bloodrite': (ramp('100406', '320a10', '5e1018', '8e1a22', 'c0383a'), ramp('a01010', 'ff2a2a', 'ffb0a0'), None),
    # achievement outfits: every hero gets these
    'blooddrowned': (ramp('0a0204', '2a0408', '5a0810', '9a1018', 'e02a2a'), ramp('ff2020', 'ff8060', 'fff0e0'), None),
    'starless': (ramp('020208', '080a1e', '1a1e48', '2a3270', '4a56a8'), ramp('4a6aff', 'a0c0ff', 'ffffff'), hx('e8f0ff')),
    'gildedflame': (ramp('4a2a06', '8a5a10', 'd09a20', 'f8d050', 'fffae0'), ramp('ff6a10', 'ffc040', 'ffffff'), hx('fff8d0')),
}

# hero id -> base sheet, its two Store outfits (skin id, theme). Order matches CHARACTERS.
HEROES = {
    'knight': ('knight_armor', [('crimson', 'crimson'), ('obsidian', 'obsidian')]),
    'adept': ('ember_robes', [('frostfire', 'frostfire'), ('voidcinder', 'voidcinder')]),
    'warden': ('frostbound_mantle', [('winterbane', 'winterbane'), ('aurora', 'aurora')]),
    'hunter': ('hunter_leathers', [('nightstalker', 'nightstalker'), ('autumnfang', 'autumnfang')]),
    'pilgrim': ('white_kimono', [('sakura', 'sakura'), ('mourning', 'mourning')]),
    'reaper': ('warden_plate', [('bonewhite', 'bonewhite'), ('plaguerot', 'plaguerot')]),
    'tempest': ('whale_scale', [('thunderhead', 'thunderhead'), ('abyssal', 'abyssal')]),
    'regent': ('ashen_regalia', [('sunforged', 'sunforged'), ('usurper', 'usurper')]),
    'witchhunter': ('witch_hunter_coat', [('inquisitor', 'inquisitor'), ('hexbound', 'hexbound')]),
    'ranger': ('elven_leathers', [('moonwood', 'moonwood'), ('emberleaf', 'emberleaf')]),
    'plague': ('plague_doctor', [('blackdeath', 'blackdeath'), ('alchemist', 'alchemist')]),
    'necro': ('necromancer_robes', [('lich', 'lich'), ('bloodrite', 'bloodrite')]),
}
ACH_SKINS = ['blooddrowned', 'starless', 'gildedflame']


def lum(c):
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255


def sample(r, t):
    """a ramp at 0..1, linearly between its stops"""
    t = min(1.0, max(0.0, t)) * (len(r) - 1)
    i = min(len(r) - 2, int(t))
    k = t - i
    a, b = r[i], r[i + 1]
    return tuple(round(a[j] + (b[j] - a[j]) * k) for j in range(3))


def is_accent(c):
    h, l, s = colorsys.rgb_to_hls(*(v / 255 for v in c))
    return s > 0.5 and l > 0.4


def cloth_table(src, base, accent, second=None):
    """
    color -> new color for a whole player sheet: the cloth along `base` (or, for the parts in
    another hue than the main one, along `second`: by default a darker, greyer `base`), the bright
    trim along `accent`. Outline and skin are left out. Returns (table, trim colors, lo, hi).
    """
    px = src.load()
    w, h = src.size
    # the cloth's brightness range over the whole sheet, so each ramp is used end to end
    cols = {px[x, y][:3] for y in range(h) for x in range(w) if px[x, y][3] and px[x, y][:3] != OUTLINE and px[x, y][:3] not in SKIN}
    cloth = [c for c in cols if not is_accent(c)] or list(cols)
    trim = [c for c in cols if is_accent(c)]
    lo, hi = min(map(lum, cloth)), max(map(lum, cloth))
    tlo, thi = (min(map(lum, trim)), max(map(lum, trim))) if trim else (0, 1)
    # the cloth's main hue (most pixels): it takes the base ramp; the other parts (belts, boots,
    # a cape of another color) take the second ramp, so the outfit stays two-tone
    count = {}
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if p[3] and p[:3] in cols and p[:3] not in trim:
                count[p[:3]] = count.get(p[:3], 0) + 1
    hues = {}
    for c, k in count.items():
        hh, ll, ss = colorsys.rgb_to_hls(*(v / 255 for v in c))
        if ss > 0.12:
            b = int(hh * 12) % 12
            hues[b] = hues.get(b, 0) + k
    main = max(hues, key=hues.get) if hues else None
    if second is None:
        second = [tuple(round(a * 0.55 + g * 0.45) for a, g in zip(col, (lum(col) * 200,) * 3)) for col in base]
        second = [tuple(round(v * 0.8) for v in col) for col in second]

    def is_main(c):
        hh, ll, ss = colorsys.rgb_to_hls(*(v / 255 for v in c))
        if main is None or ss <= 0.12:
            return main is None
        d = abs(int(hh * 12) % 12 - main)
        return min(d, 12 - d) <= 1

    table = {}
    for c in cols:
        if c in trim:
            t = (lum(c) - tlo) / ((thi - tlo) or 1)
            table[c] = sample(accent, 0.15 + 0.85 * t)
        else:
            t = (lum(c) - lo) / ((hi - lo) or 1)
            table[c] = sample(base if is_main(c) else second, t)
    return table, set(trim), lo, hi


def build(hero, sheet, skin, theme):
    base, accent, sparkle = THEMES[theme]
    src = Image.open(os.path.join(SPR, f'player-{sheet}.png')).convert('RGBA')
    px = src.load()
    w, h = src.size
    table, trim, lo, hi = cloth_table(src, base, accent)
    out = src.copy()
    op = out.load()
    rng = random.Random(f'{hero}-{skin}')
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if not p[3]:
                continue
            c = p[:3]
            if c in table:
                n = table[c]
                # a starry or gilded fleck here and there on the brighter cloth
                if sparkle and c not in trim and lum(c) > lo + (hi - lo) * 0.3 and rng.random() < 0.035:
                    n = sparkle
                op[x, y] = (*n, p[3])
    name = f'skin-{hero}-{skin}'
    out.save(os.path.join(SPR, f'{name}.png'), optimize=True)
    meta = json.load(open(os.path.join(SPR, f'player-{sheet}.json')))
    meta.setdefault('meta', {})['image'] = f'{name}.png'
    meta['meta']['app'] = 'tools/skins.py'
    json.dump(meta, open(os.path.join(SPR, f'{name}.json'), 'w'), indent=1)


# ------------------------------------------------------------------ weapon skins

WTHEMES = {
    'ember': ramp('3a0a04', '8a2008', 'e05a10', 'ffa030', 'fff0b0'),
    'frost': ramp('0a2a4a', '1a5a9a', '4aa0e0', 'a0e0ff', 'ffffff'),
    'venom': ramp('0a2a08', '1e5a10', '40a020', '90f040', 'e0ffb0'),
    'void': ramp('0e0418', '3a1060', '7020c0', 'b060ff', 'f0d0ff'),
    'soul': ramp('0a1a3a', '1a4a8a', '3a8ae0', '8ad0ff', 'e8f8ff'),
    'holy': ramp('5a3a08', 'a07818', 'e0b840', 'fff0a0', 'ffffff'),
    'blood': ramp('1a0204', '5a0810', 'a01020', 'e03040', 'ffb0a0'),
    'storm': ramp('1a1e2a', '3a4258', '7a88a8', 'ffe040', 'ffffd0'),
    'sakura': ramp('3a1028', '8a3060', 'd070a0', 'ffb0d0', 'ffffff'),
    'tide': ramp('02141e', '0a3a4a', '1a7a80', '40e0d0', 'd0fff8'),
    # black iron with white-hot edges
    'ash': ramp('080608', '1e1a1e', '3a3034', 'ff5a10', 'ffd080'),
    'blaze': ramp('6a2a08', 'e07a18', 'ffc850', 'fff6d8', 'ffffff'),
    'prism': None,
}

# held weapon -> its two Store weapon themes (None: an existing Ash & Hollow sheet is used instead)
HELD = {
    'longsword': [], 'flame_shortsword': ['void'], 'frost_spear': ['ember', 'soul'], 'dagger': ['venom', 'void'],
    'bridal_knife': ['sakura', 'soul'], 'bone_scythe': ['ember', 'venom'], 'cloudbreaker': ['storm', 'tide'],
    'ashen_greatsword': ['holy', 'blood'], 'crossbow': ['holy', 'void'], 'elven_bow': ['frost', 'ember'],
    'censer': ['ember', 'venom'], 'bone_staff': ['frost', 'blood'],
}
# every hero's achievement weapons
ACH_WEAPONS = ['ash', 'blaze', 'prism']
# held weapons that already have Ash & Hollow variants used as skins (they need icons too)
EXISTING = ['flame_longsword', 'frost_longsword', 'frost_shortsword']


def weapon_skin(held, theme):
    src = Image.open(os.path.join(SPR, f'weapon-{held}.png')).convert('RGBA')
    px = src.load()
    w, h = src.size
    cols = {px[x, y][:3] for y in range(h) for x in range(w) if px[x, y][3] and px[x, y][:3] != OUTLINE}
    lo, hi = min(map(lum, cols)), max(map(lum, cols))
    r = WTHEMES[theme]
    n = w // 12
    out = src.copy()
    op = out.load()
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if not p[3] or p[:3] == OUTLINE:
                continue
            t = (lum(p[:3]) - lo) / ((hi - lo) or 1)
            if r is None:
                # a rainbow running along the blade (the same in every frame: by distance from the hand)
                fx, fy = x % n - n // 2, y % n - n // 2
                hue = ((fx * fx + fy * fy) ** 0.5 / (n / 2)) % 1
                c = tuple(round(v * 255) for v in colorsys.hls_to_rgb(hue, 0.35 + 0.5 * t, 0.9))
            else:
                c = sample(r, t)
            op[x, y] = (*c, p[3])
    name = f'wskin-{held}-{theme}'
    out.save(os.path.join(SPR, f'{name}.png'), optimize=True)
    meta = json.load(open(os.path.join(SPR, f'weapon-{held}.json')))
    meta.setdefault('meta', {})['image'] = f'{name}.png'
    meta['meta']['app'] = 'tools/skins.py'
    json.dump(meta, open(os.path.join(SPR, f'{name}.json'), 'w'), indent=1)
    return name


def weapon_icon(key):
    """r63 (pointing up and right) of a weapon sheet, for the Skins page"""
    meta = json.load(open(os.path.join(SPR, f'{key}.json')))
    f = meta['frames']['r63']['frame']
    im = Image.open(os.path.join(SPR, f'{key}.png')).convert('RGBA').crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
    im = im.crop(im.getbbox() or (0, 0, f['w'], f['h']))
    im.save(os.path.join(SPR, f'wicon-{key}.png'), optimize=True)


if __name__ == '__main__':
    n = 0
    for held, themes in HELD.items():
        weapon_icon(f'weapon-{held}')
        for theme in themes + ACH_WEAPONS:
            weapon_icon(weapon_skin(held, theme))
            n += 1
    for key in EXISTING:
        weapon_icon(f'weapon-{key}')
    print('weapons', n)
    n = 0
    for hero, (sheet, skins) in HEROES.items():
        for skin, theme in skins:
            build(hero, sheet, skin, theme)
            n += 1
        for skin in ACH_SKINS:
            build(hero, sheet, skin, skin)
            n += 1
    print('ok', n)
