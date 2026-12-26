"""Photo-like test scenes of one player's area at the end of a game.

Synthetic: for finding bugs in the reader, never for claiming accuracy.
The card art belongs to the publisher and is not in this repo; point --cards
at a local checkout of github.com/lukesau/vckonline (its images/ folder).

    pip install pillow numpy opencv-python-headless
    node --experimental-strip-types scripts/scan-scenes/export-catalog.mjs catalog.json
    python3 scripts/scan-scenes/generate.py --cards .../images \
        --catalog catalog.json --out OUT --truth TRUTH [--seed 1] [--per-level 4]

Writes OUT/<id>.jpg (exactly what the app would send) and TRUTH/<id>.json.
The ids are random and in shuffled order: they say nothing about the scene.
"""
import argparse
import glob
import json
import math
import os
import random
import re

import cv2
import numpy as np

W, H = 396, 567  # one card on the flat table
AROUND = 800  # bare table outside the frame, which the tilted camera can still see
STARTERS = {'starter_01_peasant', 'starter_02_knight', 'alt_starter_01_peasant', 'alt_starter_02_knight'}
# worker, soldier, shadow, holy: the names missing from the catalog on purpose
NAMESAKES = {
    'citizen_05_peasant': (1, 0, 0, 0), 'citizen_06_knight': (0, 1, 0, 0),
    'citizen_23_peasant': (1, 0, 1, 0), 'citizen_24_knight': (0, 1, 0, 1),
    'citizen_33_peasant': (1, 0, 0, 1), 'citizen_34_knight': (0, 1, 1, 0),
    'citizen_43_peasant': (1, 0, 0, 0), 'citizen_44_knight': (0, 1, 0, 0),
}
# Where the parts are on a card (left, top, right, bottom), 0..1
REGIONS = {
    'symbols': (0.79, 0.02, 0.98, 0.13), 'symbols2': (0.79, 0.15, 0.98, 0.26),
    'number': (0.03, 0.03, 0.24, 0.17), 'name': (0.22, 0.68, 0.78, 0.79), 'points': (0.80, 0.68, 0.97, 0.80),
}
LEVELS = {
    #        citizen stacks, longest, strip, monsters, domains, tilt, blur, noise, dim, warm, glare, shadow
    'easy': dict(stacks=(4, 6), longest=5, strip=(.17, .24), monsters=(3, 6), domains=(2, 4), tilt=.05,
                 blur=(.6, .9), motion=0, noise=(2, 4), dim=(.85, 1.0), warm=.06, glare=(0, 1), shadow=.2,
                 jitter=(4, .8), tokens=(1, 5), others=0),
    'medium': dict(stacks=(6, 8), longest=7, strip=(.10, .17), monsters=(5, 9), domains=(3, 6), tilt=.11,
                   blur=(1.0, 1.6), motion=0, noise=(5, 8), dim=(.6, .8), warm=.14, glare=(1, 3), shadow=.4,
                   jitter=(9, 1.8), tokens=(2, 9), others=.5),
    'hard': dict(stacks=(7, 10), longest=8, strip=(.055, .11), monsters=(7, 12), domains=(4, 7), tilt=.18,
                 blur=(1.5, 2.3), motion=5, noise=(8, 13), dim=(.4, .6), warm=.22, glare=(2, 5), shadow=.55,
                 jitter=(14, 3.2), tokens=(3, 14), others=1),
}


def simple(text):
    return re.sub('[^a-z0-9]', '', text.lower())


def load_deck(root, catalog_file):
    """Every card image with its printed values from the app's catalog."""
    catalog = json.load(open(catalog_file))
    table = {}
    for card in catalog['cards']:
        table.setdefault((card['kind'], simple(card['name'])), card)
    fixed = {'drednaught': 'dreadnaught', 'darktideharbor': 'darktideharbour',
             'flametonguemountain': 'flametonguefountain', 'purrloinersperch': 'purloinersperch',
             'temperidgefortress': 'tepesridgefortress', 'tempesridgefortress': 'tepesridgefortress'}
    deck = {'citizen': [], 'starter': [], 'monster': [], 'domain': [], 'duke': []}
    skipped = []
    for folder, kind in (('citizens', 'citizen'), ('starters', 'starter'), ('monsters', 'monster'), ('domains', 'domain')):
        for path in sorted(glob.glob(f'{root}/{folder}/*.jp*g')):
            base = os.path.splitext(os.path.basename(path))[0]
            if base.endswith('_back') or (kind == 'monster' and base.startswith('alt_')):
                continue
            name = simple(re.sub(r'^(alt_)?(\d+_)?[a-z]+_\d+_', '', base))
            if kind == 'starter':
                if base in STARTERS:
                    deck['starter'].append(dict(file=path, name=name.title(), kind='citizen', points=None, type=None,
                                                symbols=[0, 0, 0, 0], starter=True))
                continue
            if base in NAMESAKES:
                entry = dict(name=name.title(), points=None, type=None, symbols=list(NAMESAKES[base]))
            else:
                found = table.get((kind, fixed.get(name, name)))
                if not found:
                    skipped.append(base)
                    continue
                s = found['symbols']
                entry = dict(name=found['name'], points=found['points'], type=found['monsterType'],
                             symbols=[s['hammer'], s['helmet'], s['key'], s['holy']])
            deck[kind].append(dict(entry, file=path, kind=kind, starter=False))
    for duke in catalog['dukes']:
        for path in glob.glob(f'{root}/dukes/duke_[0-9]*'):
            name = simple(re.sub(r'^duke_\d+_', '', os.path.splitext(os.path.basename(path))[0]))
            same = {'elisiumtheallsmith': 'elysiumtheallsmith', 'guriratheguardian': 'gurikatheguardian'}
            if same.get(name, name) == simple(duke['slug']):
                deck['duke'].append(dict(file=path, name=duke['name'], slug=duke['slug'], kind='duke', points=None,
                                         type=None, symbols=[0, 0, 0, 0], starter=False))
    return deck, skipped


class Table:
    """The table from straight above, with a map of which card shows where."""

    def __init__(self, width, height, rng):
        self.rng = rng
        self.image = background(width, height, rng)
        self.owner = np.zeros((height, width), np.int16)
        self.placed = []
        self.cache = {}

    def face(self, file):
        if file not in self.cache:
            image = cv2.resize(cv2.imread(file), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)
            mask = np.zeros((H, W), np.float32)
            r = 17
            cv2.rectangle(mask, (r, 0), (W - r, H), 1, -1)
            cv2.rectangle(mask, (0, r), (W, H - r), 1, -1)
            for x, y in ((r, r), (W - r - 1, r), (r, H - r - 1), (W - r - 1, H - r - 1)):
                cv2.circle(mask, (x, y), r, 1, -1, cv2.LINE_AA)
            # a thin light paper edge, as cut cards have
            inner = cv2.erode(np.pad(mask, 1), np.ones((3, 3)), iterations=1)[1:-1, 1:-1]
            image = image * inner[..., None] + (1 - inner[..., None]) * (image * .4 + 105)
            self.cache[file] = image, mask
        return self.cache[file]

    def put(self, card, cx, cy, angle, stack):
        """One card with its centre at cx, cy; a later card lies on top."""
        image, mask = self.face(card['file'])
        reach = int(math.hypot(W, H) / 2) + 24
        x0, y0 = int(cx) - reach, int(cy) - reach
        turn = cv2.getRotationMatrix2D((W / 2, H / 2), angle, 1)
        turn[0, 2] += cx - x0 - W / 2
        turn[1, 2] += cy - y0 - H / 2
        size = (2 * reach, 2 * reach)
        front = cv2.warpAffine(image, turn, size, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        alpha = cv2.warpAffine(mask, turn, size, flags=cv2.INTER_LINEAR)
        shade = cv2.GaussianBlur(np.roll(alpha, (5, 4), (0, 1)), (0, 0), 6) * .55
        ax, ay = max(0, x0), max(0, y0)
        bx, by = min(self.owner.shape[1], x0 + 2 * reach), min(self.owner.shape[0], y0 + 2 * reach)
        if bx <= ax or by <= ay:
            return None
        cut = np.s_[ay - y0:by - y0, ax - x0:bx - x0]
        here = np.s_[ay:by, ax:bx]
        a, s = alpha[cut][..., None], shade[cut][..., None]
        self.image[here] = self.image[here] * (1 - s) * (1 - a) + np.clip(front[cut], 0, 255) * a
        self.placed.append(dict(card=card, stack=stack, turn=turn, at=(x0, y0)))
        self.owner[here][alpha[cut] > .5] = len(self.placed)
        return len(self.placed)

    def shown(self, number):
        """Which share of each part of a placed card is not covered."""
        item = self.placed[number - 1]
        out = {}
        for part, (l, t, r, b) in dict(REGIONS, all=(0.02, 0.02, 0.98, 0.98)).items():
            xs, ys = np.meshgrid(np.linspace(l, r, 24) * W, np.linspace(t, b, 24) * H)
            pts = item['turn'] @ np.stack([xs.ravel(), ys.ravel(), np.ones(xs.size)])
            x, y = np.round(pts[0] + item['at'][0]).astype(int), np.round(pts[1] + item['at'][1]).astype(int)
            ok = (x >= 0) & (y >= 0) & (x < self.owner.shape[1]) & (y < self.owner.shape[0])
            out[part] = round(float((self.owner[y[ok], x[ok]] == number).sum() / xs.size), 2)
        return out


def background(width, height, rng):
    noise = np.random.default_rng(rng.randrange(1 << 30))
    kind = rng.choice(['wood', 'wood', 'cloth', 'mat'])
    if kind == 'wood':
        base = np.array(rng.choice([(60, 95, 140), (45, 66, 98), (110, 150, 185)]), np.float32)
        grain = cv2.resize(noise.normal(0, 1, (height // 4, width // 120)).astype(np.float32), (width, height), interpolation=cv2.INTER_CUBIC)
        grain = cv2.GaussianBlur(grain, (0, 0), 2) + .6 * cv2.resize(noise.normal(0, 1, (height // 60, width // 400 + 2)).astype(np.float32), (width, height), interpolation=cv2.INTER_CUBIC)
        out = base * (1 + .13 * grain[..., None])
        for y in range(0, height, 640):
            out[y:y + 4] *= .45
    else:
        base = np.array(rng.choice([(70, 60, 50), (60, 85, 45), (75, 45, 60), (150, 160, 165)]), np.float32)
        weave = noise.normal(0, 1, (height // 2 + 1, width // 2 + 1)).astype(np.float32)
        weave = cv2.resize(weave, (width, height)) * (.09 if kind == 'cloth' else .04)
        out = base * (1 + weave[..., None])
    return np.clip(out, 5, 250).astype(np.float32)


def draw_token(table, cx, cy, kind, value, rng, scale):
    r = int(78 * scale)
    size = 2 * r + 40
    tile = np.zeros((size, size, 4), np.float32)
    c = size // 2
    color = {'gold': (45, 165, 235), 'magic': (225, 175, 80), 'fight': (40, 45, 215), 'vp': (150, 60, 125)}[kind]
    color = tuple(v * rng.uniform(.9, 1.05) for v in color)

    def shape(points, fill, edge):
        pts = np.array([(c + x * r, c + y * r) for x, y in points], np.int32)
        for pad, col in ((edge, (245, 245, 245, 1)), (0, (*fill, 1))):
            layer = np.zeros((size, size), np.uint8)
            cv2.fillPoly(layer, [pts], 255, cv2.LINE_AA)
            if pad:
                layer = cv2.dilate(layer, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (pad * 2 + 1,) * 2))
            m = (layer / 255.)[..., None]
            tile[:] = tile * (1 - m) + np.array(col, np.float32) * m

    circle = [(math.cos(t) * .92, math.sin(t) * .92) for t in np.linspace(0, 2 * math.pi, 60)]
    if kind == 'gold':
        shape(circle, color, 6)
        for t in np.linspace(0, 2 * math.pi, 17)[:-1]:
            cv2.circle(tile, (int(c + math.cos(t) * r * .78), int(c + math.sin(t) * r * .78)), max(2, r // 18), (245, 245, 245, 1), -1, cv2.LINE_AA)
    elif kind == 'magic':
        shape([(math.cos(t) * (.86 - .22 * max(0, -math.sin(t))), math.sin(t) * .9) for t in np.linspace(0, 2 * math.pi, 60)], color, 6)
    elif kind == 'fight':
        shape([(-.8, -.6), (0, -.85), (.8, -.6), (.72, .2), (.4, .7), (0, .95), (-.4, .7), (-.72, .2)], color, 6)
    else:
        shape([(-.8, -.85), (-.4, -.55), (0, -.95), (.4, -.55), (.8, -.85), (.78, .1), (.45, .6), (0, .9), (-.45, .6), (-.78, .1)], color, 6)
    text = str(value)
    fs = r / 27
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_DUPLEX, fs, 5)
    at = (c - tw // 2, c + th // 2)
    for col, thick in (((20, 20, 20, 1), 16), ((250, 250, 250, 1), 6)):
        layer = np.zeros((size, size), np.uint8)
        cv2.putText(layer, text, at, cv2.FONT_HERSHEY_DUPLEX, fs, 255, thick, cv2.LINE_AA)
        m = (layer / 255.)[..., None]
        tile[:] = tile * (1 - m) + np.array(col, np.float32) * m
    turn = cv2.getRotationMatrix2D((c, c), rng.uniform(-50, 50), 1)
    tile = cv2.warpAffine(tile, turn, (size, size))
    x0, y0 = int(cx - c), int(cy - c)
    here = np.s_[y0:y0 + size, x0:x0 + size]
    a = tile[..., 3:]
    shade = cv2.GaussianBlur(np.roll(tile[..., 3], (6, 5), (0, 1)), (0, 0), 6)[..., None] * .5
    if table.image[here].shape[:2] != (size, size):
        raise ValueError('token off the table')
    # tile colours are already multiplied by the alpha where they fade out
    table.image[here] = table.image[here] * (1 - shade) * (1 - a) + tile[..., :3]
    table.owner[here][tile[..., 3] > .5] = -1


def plan_scene(deck, level, rng):
    """Which groups lie on the table: [(cards, fan style, strip)]."""
    p = LEVELS[level]
    groups = []
    citizens = rng.sample(deck['citizen'], rng.randint(*p['stacks']))
    if level != 'easy':  # a hired card next to the starting card of the same name
        hired = rng.choice([c for c in deck['citizen'] if c['name'] in ('Peasant', 'Knight')])
        citizens = [c for c in citizens if c['name'] != hired['name']] + [hired]
    styles = {'easy': ['top', 'top', 'side'], 'medium': ['top', 'top', 'side', 'sideR', 'bottom'],
              'hard': ['top', 'side', 'sideR', 'bottom', 'top']}[level]
    favourite = rng.choice(styles)
    long_one = rng.randrange(len(citizens))
    for i, card in enumerate(citizens):
        n = p['longest'] if i == long_one else min(p['longest'], rng.choice([1, 1, 2, 2, 3, 3, 4, 5, 6]))
        style = favourite if rng.random() < .6 else rng.choice(styles)
        groups.append(('citizen', [card] * n, style))
        if level != 'easy' and n >= 2 and rng.random() < .15:
            groups.append(('citizen', [card] * rng.randint(1, 2), style))
    starters = rng.sample(deck['starter'], 4)
    pair = [next(s for s in starters if s['name'] == name) for name in ('Peasant', 'Knight')]
    if level == 'easy' or rng.random() < .5:
        groups += [('starter', [s], 'top') for s in pair]
    else:
        groups.append(('starter', pair, 'top'))

    names, monsters = set(), []
    target = rng.randint(*p['monsters'])
    pool = deck['monster'][:]
    rng.shuffle(pool)
    for card in pool:
        if card['name'] in names or len(monsters) >= target:
            continue
        names.add(card['name'])
        twins = sum(c['name'] == card['name'] for c in deck['monster'])
        monsters += [card] * min(twins, target - len(monsters), rng.choice([1, 1, 2, 3]))
    per_fan = {'easy': 1, 'medium': 4, 'hard': 5}[level]
    at = 0
    while at < len(monsters):
        n = 1 if per_fan == 1 else rng.randint(2, per_fan)
        fan = monsters[at:at + n]
        at += n
        # Players fan monsters so that the points stay visible, but not always.
        style = 'points' if level != 'hard' or rng.random() < .7 else 'top'
        groups.append(('monster', fan, style))
    domains = rng.sample(deck['domain'], rng.randint(*p['domains']))
    at = 0
    while at < len(domains):
        n = 1 if level == 'easy' or rng.random() < .5 else rng.randint(2, 3)
        groups.append(('domain', domains[at:at + n], rng.choice(['points', 'domainTop'])))
        at += n
    duke = rng.choice(deck['duke'])
    groups.append(('duke', [duke], 'top'))
    return groups, duke


def offsets(kind, cards, style, p, rng):
    """Centre of each card in a fan, first card lowest, and its angle."""
    lo, hi = p['strip']
    slip, twist = p['jitter']
    fan_turn = rng.uniform(-1, 1) * twist * .8
    x = y = 0.0
    out = []
    even = rng.uniform(lo, hi)
    for i in range(len(cards)):
        if i:
            step = even * rng.uniform(.72, 1.35)
            if style == 'top':
                y += max(step, lo * .8) * H
            elif style == 'bottom':
                y -= step * H
            elif style == 'side':
                x += step * W * 1.15
            elif style == 'sideR':
                x -= step * W * 1.15
            elif style == 'points':  # name, points and reward stay visible
                y -= rng.uniform(.33, .40) * H
            elif style == 'domainTop':  # all symbols stay visible, not the points
                y += rng.uniform(.38, .50) * H
        out.append([x + rng.uniform(-slip, slip), y + rng.uniform(-slip, slip) * .5,
                    fan_turn + rng.uniform(-twist, twist)])
    xs, ys = [o[0] for o in out], [o[1] for o in out]
    pad = 14 + H * math.sin(math.radians(2 * twist)) / 2
    w, h = max(xs) - min(xs) + W + 2 * pad, max(ys) - min(ys) + H + 2 * pad
    return [(o[0] - min(xs) + pad + W / 2, o[1] - min(ys) + pad + H / 2, o[2]) for o in out], w, h


def pack(blocks, rng, aspect, gap):
    """Rows of blocks that together have about the shape of the photo."""
    order = {'domain': 0, 'monster': 1, 'duke': 1, 'tokens': 1, 'starter': 2, 'citizen': 2}
    blocks = sorted(blocks, key=lambda b: (order[b['kind']], rng.random()))
    best = None
    for width in range(1300, 7000, 80):
        x = y = tall = 0
        spots, rows = [], [[]]
        for b in blocks:
            if x and x + b['w'] > width:
                y, x, tall = y + tall + gap, 0, 0
                rows.append([])
            spots.append([x, y])
            rows[-1].append(len(spots) - 1)
            x, tall = x + b['w'] + gap, max(tall, b['h'])
        full_w = max(s[0] + b['w'] for s, b in zip(spots, blocks))
        full_h = y + tall
        side = max(full_w, full_h * aspect)
        if best is None or side < best[0]:
            best = side, spots, full_w, full_h
    return blocks, best[1], best[2], best[3]


def vision_size(width, height):
    """visionSize in supabase/functions/_shared/tableau/image.ts"""
    def fits(w, h):
        a, d = math.ceil(w / 28), math.ceil(h / 28)
        return a * 28 <= 2576 and d * 28 <= 2576 and a * d <= 4784
    if fits(width, height):
        return width, height
    if height > width:
        return vision_size(height, width)[::-1]
    lo, hi = 1, width
    while lo + 1 < hi:
        mid = (lo + hi) // 2
        if fits(mid, max(round(mid / (width / height)), 1)):
            lo = mid
        else:
            hi = mid
    return lo, max(round(lo / (width / height)), 1)


def photograph(table, level, rng, portrait, targets):
    p = LEVELS[level]
    noise = np.random.default_rng(rng.randrange(1 << 30))
    pw, ph = (3024, 4032) if portrait else (4032, 3024)
    th, tw = (n - 2 * AROUND for n in table.owner.shape)
    corners = np.float32([(0, 0), (tw, 0), (tw, th), (0, th)]) + AROUND
    t = p['tilt'] * rng.uniform(.6, 1)
    fit = max(tw / pw, th / ph)
    # seen from the player's side: the far edge is shorter; the table fills the frame
    left, right = rng.uniform(.6, 1.4) * t / 2, rng.uniform(.6, 1.4) * t / 2
    w, h = tw / fit, th / fit
    ox, oy = (pw - w) / 2, (ph - h) / 2
    lean = rng.uniform(-t, t) * .25
    quad = np.float32([(ox + w * left, oy + h * (t * .35 + lean * .3)), (ox + w * (1 - right), oy + h * (t * .35 - lean * .3)),
                       (ox + w, oy + h), (ox, oy + h)])
    roll = cv2.getRotationMatrix2D((pw / 2, ph / 2), rng.uniform(-3, 3) * t * 8, .985)
    m = np.vstack([roll, [0, 0, 1]]) @ cv2.getPerspectiveTransform(corners, quad)
    image = cv2.warpPerspective(table.image, m, (pw, ph), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REFLECT)

    yy, xx = np.mgrid[0:ph:16, 0:pw:16].astype(np.float32)
    big = lambda a: cv2.resize(a, (pw, ph), interpolation=cv2.INTER_LINEAR)
    # one lamp, somewhere: light falls off away from it
    lx, ly = rng.uniform(0, pw), rng.uniform(-.2, .6) * ph
    d = np.hypot(xx - lx, yy - ly) / math.hypot(pw, ph)
    light = rng.uniform(*p['dim']) * (1.12 - p['shadow'] * 1.0 * d)
    # the soft shadow of the person holding the phone
    ang = rng.uniform(0, math.pi)
    along = ((xx - rng.uniform(.2, .8) * pw) * math.cos(ang) + (yy - rng.uniform(.5, .9) * ph) * math.sin(ang)) / pw
    light = light * (1 - p['shadow'] * .7 / (1 + np.exp(-along * 22)))
    glare = np.zeros_like(xx)
    for _ in range(rng.randint(*p['glare'])):
        # on a card: the sleeves and the varnish shine, the table does not
        gx, gy = cv2.perspectiveTransform(np.float32([[rng.choice(targets)]]), m)[0, 0]
        gx, gy = gx + rng.uniform(-150, 150), gy + rng.uniform(-220, 220)
        sx, sy, a = rng.uniform(60, 190), rng.uniform(35, 90), rng.uniform(0, math.pi)
        u, v = (xx - gx) * math.cos(a) + (yy - gy) * math.sin(a), (yy - gy) * math.cos(a) - (xx - gx) * math.sin(a)
        blob = (u / sx) ** 2 + (v / sy) ** 2
        glare += rng.uniform(50, 170) * np.exp(-blob) + 22 * np.exp(-blob / 5)
    warm = np.array([1 - p['warm'] * 1.5, 1 - p['warm'] * .35, 1 + p['warm'] * .5], np.float32)
    linear = (image / 255) ** 2.2 * (big(light) ** 1.6)[..., None] * warm + (big(glare)[..., None] / 255)
    # a phone brightens a dark scene, which lifts the noise as well
    gain = min(2.6, .95 / max(float(np.percentile(linear, 97)), .05))
    linear = np.clip(linear * max(1, gain * .85), 0, 1.2)
    image = 255 * np.clip(linear, 0, 1) ** (1 / 2.2)

    image = cv2.GaussianBlur(image.astype(np.float32), (0, 0), rng.uniform(*p['blur']))
    if p['motion']:
        k = np.zeros((15, 15), np.float32)
        a, n = rng.uniform(0, math.pi), rng.uniform(2, p['motion'])
        cv2.line(k, (int(round(7 - n * math.cos(a) / 2)), int(round(7 - n * math.sin(a) / 2))),
                 (int(round(7 + n * math.cos(a) / 2)), int(round(7 + n * math.sin(a) / 2))), 1, 1)
        image = cv2.filter2D(image, -1, k / k.sum())
    s = rng.uniform(*p['noise'])
    luma = noise.normal(0, s, (ph, pw, 1)).astype(np.float32)
    chroma = cv2.resize(noise.normal(0, s * .8, (ph // 3, pw // 3, 3)).astype(np.float32), (pw, ph))
    image = image + (luma + chroma) * (1.25 - image / 400)
    image = np.clip(image, 0, 255).astype(np.uint8)
    # what phones do afterwards: some denoising and sharpening, then a JPEG
    if level != 'easy':
        image = cv2.bilateralFilter(image, 5, s * 2.2, 2)
    soft = cv2.GaussianBlur(image, (0, 0), 2)
    image = cv2.addWeighted(image, 1.4, soft, -.4, 0)
    _, data = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 88 if level != 'hard' else 80])
    image = cv2.imdecode(data, cv2.IMREAD_COLOR)

    size = vision_size(pw, ph)
    scale = np.diag([size[0] / pw, size[1] / ph, 1])
    return cv2.resize(image, size, interpolation=cv2.INTER_AREA), scale @ m


def build(deck, level, rng):
    p = LEVELS[level]
    groups, duke = plan_scene(deck, level, rng)
    blocks = []
    for kind, cards, style in groups:
        spots, w, h = offsets(kind, cards, style, p, rng)
        blocks.append(dict(kind=kind, cards=cards, style=style, spots=spots, w=w, h=h))
    tokens = {}
    for kind in ('gold', 'magic', 'fight', 'vp'):
        if level != 'easy' and rng.random() < .15:
            continue
        total, pieces = rng.randint(*p['tokens']), []
        while sum(pieces) < total:
            pieces.append(rng.choice([v for v in (1, 1, 1, 3, 5) if v <= total - sum(pieces)]))
        tokens[kind] = pieces
    tok = {'easy': 1.0, 'medium': .85, 'hard': .75}[level]
    cell = 178 * tok
    across = 5
    lines = [(k, v[i:i + across]) for k, v in tokens.items() for i in range(0, len(v), across)]
    blocks.append(dict(kind='tokens', lines=lines, w=across * cell + 50, h=len(lines) * cell + 60))

    portrait = rng.random() < .35
    gap = {'easy': 60, 'medium': 38, 'hard': 26}[level]
    blocks, spots, full_w, full_h = pack(blocks, rng, .75 if portrait else 4 / 3, gap)
    others = rng.random() < p['others']
    top = 420 if others else 110
    side = 110
    # keep the frame's shape so that the cards fill it
    tw, th = full_w + 2 * side, full_h + top + 110
    aspect = .75 if portrait else 4 / 3
    if tw / th < aspect:
        side += (th * aspect - tw) / 2
        tw = th * aspect
    else:
        top_extra = (tw / aspect - th)
        top += top_extra / 2
        th = tw / aspect
    table = Table(int(tw) + 2 * AROUND, int(th) + 2 * AROUND, rng)
    side, top = side + AROUND, top + AROUND

    stacks = []
    for b, (bx, by) in zip(blocks, spots):
        bx, by = bx + side + rng.uniform(-10, 10), by + top + rng.uniform(-10, 10)
        if b['kind'] == 'tokens':
            y = by + 30 + cell / 2
            for kind, values in b['lines']:
                for i, value in enumerate(values):
                    draw_token(table, bx + 25 + cell * (i + .5) + rng.uniform(-9, 9), y + rng.uniform(-9, 9), kind, value, rng, tok)
                y += cell
            continue
        numbers = [table.put(c, bx + x, by + y, a, len(stacks)) for c, (x, y, a) in zip(b['cards'], b['spots'])]
        stacks.append(dict(kind=b['kind'], style=b['style'], numbers=numbers, cards=b['cards']))
    if others:  # the player opposite, upside down, cut off by the edge of the photo
        x = AROUND + rng.uniform(0, 500)
        while x < AROUND + tw - 200:
            card = rng.choice(deck['citizen'] + deck['monster'])
            for i in range(rng.randint(1, 3)):
                table.put(card, x + W / 2, AROUND + 15 - i * 60 + rng.uniform(-20, 20), 180 + rng.uniform(-3, 3), -1)
            x += W + rng.uniform(60, 700)

    targets = [(q['at'][0] + float(q['turn'][0] @ (W / 2, H / 2, 1)), q['at'][1] + float(q['turn'][1] @ (W / 2, H / 2, 1)))
               for q in table.placed if q['stack'] >= 0]
    image, m = photograph(table, level, rng, portrait, targets)
    truth_cards = []
    for stack in stacks:
        by_name = {}
        for number, card in zip(stack['numbers'], stack['cards']):
            key = (card['name'], tuple(card['symbols']))
            by_name.setdefault(key, []).append((number, card))
        for items in by_name.values():
            card = items[0][1]
            ys, xs = np.nonzero(np.isin(table.owner, [n for n, _ in items]))
            pts = cv2.perspectiveTransform(np.float32([[(xs.min(), ys.min()), (xs.max(), ys.min()), (xs.max(), ys.max()), (xs.min(), ys.max())]]), m)[0]
            shown = [table.shown(n) for n, _ in items]
            truth_cards.append(dict(
                name=card['name'], kind=card['kind'], starter=card['starter'], count=len(items), points=card['points'],
                type=card['type'], symbols=dict(zip(('worker', 'soldier', 'shadow', 'holy'), card['symbols'])),
                fan=stack['style'] if len(stack['cards']) > 1 else 'single', stack=stacks.index(stack), shown=shown,
                least_shown=min(s['all'] for s in shown),
                box=[int(pts[:, 0].min()), int(pts[:, 1].min()), int(pts[:, 0].max()), int(pts[:, 1].max())]))
    return image, dict(level=level, duke=duke['slug'], width=image.shape[1], height=image.shape[0], others=others,
                       card_width=int(cv2.norm(*[cv2.perspectiveTransform(np.float32([[(AROUND + tw / 2 + dx, AROUND + th / 2)]]), m)[0, 0] for dx in (0, W)])),
                       tokens={k: sum(v) for k, v in tokens.items()}, token_pieces=tokens, cards=truth_cards)


def main():
    ap = argparse.ArgumentParser()
    for name in ('cards', 'catalog', 'out', 'truth'):
        ap.add_argument(f'--{name}', required=True)
    ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--per-level', type=int, default=4)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    os.makedirs(args.truth, exist_ok=True)
    deck, skipped = load_deck(args.cards, args.catalog)
    print('deck', {k: len(v) for k, v in deck.items()}, 'not in the catalog:', skipped)
    jobs = [level for level in LEVELS for _ in range(args.per_level)]
    seeds = random.Random(args.seed)
    seeds.shuffle(jobs)
    for level in jobs:
        ident = f'{seeds.randrange(16 ** 6):06x}'
        image, truth = build(deck, level, random.Random(seeds.randrange(1 << 40)))
        cv2.imwrite(f'{args.out}/{ident}.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 85])
        json.dump(truth, open(f'{args.truth}/{ident}.json', 'w'), indent=1)
        print(ident, level, truth['width'], truth['height'], 'card', truth['card_width'], 'px, entries', len(truth['cards']),
              'cards', sum(c['count'] for c in truth['cards']), 'least shown', min(c['least_shown'] for c in truth['cards']))


if __name__ == '__main__':
    main()
