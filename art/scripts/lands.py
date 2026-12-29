"""Ten more places for the running game. Each one gets its own file with hazards in its own costume, and with things to run past.
Red and white bands always mean: do something."""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import craft
import dash
import nature
import studio as st
from craft import Mesh
from dash import YELLOW, paint, post_pair, puff, smile, toy, warning, whitewood
from nature import box_uv, painted, tube_uv
from sculpt import Field, V, ball, box, cone, disc, egg, noise, ring, tube

C = st.linear


# --- short words -------------------------------------------------------------------------------------------------
def field(*shapes, step=None, cut=(), bumps=None):
    """A shape, or (shape, soft seam). The grid finds its own size."""
    items = [s if isinstance(s[0], tuple) else (s, 0.0) for s in shapes]
    low = np.min([s[1] for s, _ in items], 0) - 0.06
    high = np.max([s[2] for s, _ in items], 0) + 0.06
    f = Field(low, high, step or max(0.008, float((high - low).max()) / 74))
    for s, k in items:
        f.add(s, k)
    for s in cut:
        f.cut(*(s if isinstance(s[0], tuple) else (s, 0.01)))
    if bumps:
        f.displace(bumps)
    return f


def tint(colour, f=None, shade=0.72):
    """'#colour' gets darker towards the ground. ('#low', '#high') is a gradient."""
    if callable(colour):
        return colour
    low, high = float(f.axes[2][0]), float(f.axes[2][-1])
    return painted(low, high, *colour) if isinstance(colour, tuple) else paint(colour, low, high, shade)


def solid(name, f, colour, tris=400, mat=None, uv=None):
    return st.sculpted(name, f, mat or toy(), tris, tint(colour, f), uv)


def glow(name, colour, strength=2.0):
    return st.bpy.data.materials.get(name) or st.material(name, colour, 0.4, glow=colour, glow_strength=strength, vertex_colours=False)


def shiny(roughness=0.22):
    return toy('toyShiny', roughness)


def lathe(name, profile, n=16, colour='#ffffff', mat=None, wob=None, double=False):
    """Turned around Z. `colour(i, j)` names the colour of each field, so that stripes get sharp edges."""
    p = np.array(profile, np.float32)
    v, no, c, f = [], [], [], []
    d = np.diff(p, axis=0)
    side = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    for i in range(n):
        for j in range(len(p) - 1):
            k = len(v)
            col = C(colour(i, j) if callable(colour) else colour)
            for a, q in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                t = a / n * 2 * np.pi
                r = p[q, 0] * (wob(t, q) if wob else 1)
                v.append((np.cos(t) * r, np.sin(t) * r, p[q, 1]))
                near = [side[m] for m in (q - 1, q) if 0 <= m < len(side) and side[m] @ side[j] > 0.55]
                s = np.mean(near, 0) / max(np.linalg.norm(np.mean(near, 0)), 1e-6)
                no.append((np.cos(t) * s[0], np.sin(t) * s[0], s[1]))
                c.append(col * (0.8 + 0.2 * q / (len(p) - 1)))
            f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    return st.add_mesh(name, np.array(v, np.float32), f, mat or toy(), np.array(no), np.array(c))


def move(o, x=0, y=0, z=0, size=1.0, turn=0.0):
    """Moves the points themselves, because parts of a model have no place of their own."""
    a = np.radians(turn)
    m = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]], np.float32)
    n = np.empty(len(o.data.loops) * 3, np.float32)
    o.data.corner_normals.foreach_get('vector', n)
    v = st.positions(o) * size @ m.T + V(x, y, z)
    o.data.vertices.foreach_set('co', v.astype(np.float32).ravel())
    o.data.update()
    o.data.normals_split_custom_set([tuple(map(float, q)) for q in n.reshape(-1, 3) @ m.T])
    return o


def cuffs(name, xs, z, r, y=0.0, wide=0.17):
    """Bands of the warning colour around a beam that runs along X."""
    out = []
    for i, x in enumerate(xs):
        f = field(disc((x, y, z), r, wide, 0.03, (0, 90, 0)))
        out.append(st.sculpted(f'{name}_cuff{i}', f, warning(), 220, lambda v: np.ones((len(v), 3)), lambda v, z=z, y=y: np.stack([np.arctan2(v[:, 1] - y, v[:, 2] - z) / np.pi, v[:, 0] / 0.56 + 0.1], 1)))
    return out


def flat(name, points, faces, colours, normals, mat='petals'):
    v = np.array(points, np.float32)
    n = np.array(normals, np.float32)
    m = st.bpy.data.materials.get(mat) or st.material(mat, roughness=0.8, double=True)
    return st.add_mesh(name, v, st.facing(v, faces, n), m, n / np.linalg.norm(n, axis=1, keepdims=True), np.array(colours))


def crystal(name, seed, count, colours, size=1.0, spread=0.55, mat=None, down=False, places=None):
    """Six-sided crystals with flat faces."""
    rng = np.random.default_rng(seed)
    m = Mesh()
    places = places or [(np.cos(i * 2.4) * spread * (i / count) ** 0.6 * size, np.sin(i * 2.4) * spread * (i / count) ** 0.6 * size, rng.uniform(0.75, 1.2) * (1.25 if i == 0 else 0.85 - 0.45 * i / count), None) for i in range(count)]
    for i, (x, y, h, lean) in enumerate(places):
        h = h * size
        r = h * rng.uniform(0.15, 0.21)
        d = V(x * 0.55 / size, y * 0.55 / size, 1.0) if lean is None else V(*lean)
        d = d / np.linalg.norm(d) * V(1, 1, -1 if down else 1)
        a = np.cross(d, V(0.3, 1, 0))
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        root = V(x, y, 0.12 * h if down else -0.12 * h)
        rings = []
        for t, k in ((0, 0.72), (0.72, 1.0)):
            rings.append([root + d * h * t + (a * np.cos(q) + b * np.sin(q)) * r * k for q in np.arange(6) * np.pi / 3 + i])
        tip = root + d * h * rng.uniform(1.0, 1.12) + a * r * 0.2
        base = C(colours[i % len(colours)])
        for k in range(6):
            j = (k + 1) % 6
            light = 0.62 + 0.5 * ((k * 2 + i) % 5) / 4
            m.patch([rings[0][k], rings[0][j], rings[1][j], rings[1][k]], [(0, 1, 2, 3)], np.zeros((4, 2)), np.array([base * light * 0.55] * 2 + [base * light] * 2))
            m.patch([rings[1][k], rings[1][j], tip], [(0, 1, 2)], np.zeros((3, 2)), np.array([base * light * 1.1] * 2 + [base * 0.4 + 0.6]))
    return m.build(name, mat or st.bpy.data.materials.get('glowCrystal') or st.material('glowCrystal', roughness=0.12, glow='#6a5cff', glow_strength=0.18))


def picture(name, draw, size=512, **more):
    """A material with a drawn picture. `draw(d, k)` gets a canvas that is k pixels wide."""
    found = st.bpy.data.materials.get(name)
    if found:
        return found
    img = Image.new('RGB', (size * 3, size * 3), '#ffffff')
    draw(ImageDraw.Draw(img), size * 3)
    path = st.CACHE / f'{name}.png'
    img.resize((size, size), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6)).save(path)
    return st.material(name, image=path, **{'roughness': 0.5, **more})


def rocky(name, f, tris, surface, size=1.6, colour=None):
    """Stone with a painted surface."""
    mat = st.bpy.data.materials.get(surface) or st.material(surface, image=craft.TEX / f'{surface}.png', normal=craft.TEX / 'rock_n.png', roughness=0.95)
    return box_uv(st.sculpted(name, f, mat, tris, colour or painted(float(f.axes[2][0]), float(f.axes[2][-1]), '#9a8fb0')), size)


def boulder(name, seed, surface, size=(0.7, 0.55, 0.5), tris=420, colour=None):
    """Like the stones of the forest, in the stone of the place and without moss."""
    rng = np.random.default_rng(seed)
    m = max(size) * 1.35
    f = Field((-m, -m, -0.25), (m, m, size[2] * 1.7), m / 36)
    f.add(egg((0, 0, size[2] * 0.42), size))
    for _ in range(4):
        a = rng.uniform(0, 6.28)
        f.add(egg((np.cos(a) * size[0] * 0.55, np.sin(a) * size[1] * 0.55, size[2] * rng.uniform(0.05, 0.35)), V(*size) * rng.uniform(0.35, 0.6)), 0.05)
    for _ in range(10):
        d = rng.normal(size=3)
        d[2] = abs(d[2]) * 0.8
        d = (d / np.linalg.norm(d)).astype(np.float32)
        far = np.linalg.norm(d * V(*size)) * rng.uniform(0.74, 0.93)
        f.cut((lambda p, d=d, far=far: far - (p - V(0, 0, size[2] * 0.42)) @ d, V(-m, -m, -1), V(m, m, m * 2)), 0.025 * m)
    f.displace(lambda p: 0.022 * m * noise(p, 7 / m, seed))
    return [rocky(name, f, tris, surface, 1.4, colour)]


def fronds(name, top, count, length, wide, colours, seed=1, droop=0.75, rise=0.5):
    """Palm leaves and ferns: a spine with single long leaflets."""
    rng = np.random.default_rng(seed)
    v, f, c, n = [], [], [], []
    a, b = C(colours[0]), C(colours[1])
    for i in range(count):
        t = i * 2.39996
        d, q = V(np.cos(t), np.sin(t), 0), V(-np.sin(t), np.cos(t), 0)
        long = length * rng.uniform(0.85, 1.15)
        up = rise * rng.uniform(0.6, 1.3)
        spine = [V(*top) + d * long * s + V(0, 0, (up * s - droop * s * s) * long) for s in np.linspace(0, 1, 10)]
        for k in range(9):
            s = k / 9
            w = wide * np.sin(np.pi * min(1, 0.12 + s * 0.88)) ** 0.7
            for side in (-1, 1):
                m = len(v)
                tip = spine[k] + (spine[k + 1] - spine[k]) * 1.7 + q * side * w + V(0, 0, -0.32 * w)
                v += [spine[k], spine[k + 1], tip]
                col = a + (b - a) * (0.25 + 0.75 * s) * rng.uniform(0.8, 1.1)
                c += [col * 0.8, col * 0.9, col * 1.15]
                n += [V(0, 0, 1) + q * side * 0.25 + d * 0.2] * 3
                f.append((m, m + 1, m + 2))
    return flat(name, v, f, c, n)


def stars(at, r, thick, lean=0.0):
    """Five soft points in the plane of X and Z."""
    x, y, z = at
    return [(cone((x, y, z), (x + np.cos(a) * r, y, z + np.sin(a) * r), thick, thick * 0.35), 0.03) for a in np.pi / 2 + lean + np.arange(5) * 2 * np.pi / 5]


def flags(name, x0, x1, z, colours, count=9, y=-0.12, size=0.17, sag=0.12):
    """Bunting."""
    v, f, c, n = [], [], [], []
    for i in range(count):
        s = (i + 0.5) / count
        x, top = x0 + (x1 - x0) * s, z - sag * 4 * s * (1 - s)
        k = len(v)
        v += [V(x - size * 0.8, y, top), V(x + size * 0.8, y, top), V(x, y - 0.05, top - size * 1.9)]
        c += [C(colours[i % len(colours)])] * 3
        n += [V(0, -1, 0.2)] * 3
        f.append((k, k + 1, k + 2))
    return flat(name, v, f, c, n)


def snowcap(name, shapes, tris=260, lift=0.0):
    f = field(*shapes, bumps=lambda p: 0.012 * noise(p, 9, 4))
    return solid(name, f, ('#a9c6ef', '#ffffff'), tris, toy('snowy', 0.75))


def palebark():
    """Bark that takes the colour it is given: driftwood, or wood in moonlight."""
    return dash.derived('palebark', 'bark', lambda p: np.repeat(0.80 + (p.mean(-1, keepdims=True) - p.mean()) * 1.5, 3, -1))


def lying(o, z, y=0.0):
    """Something turned around Z is laid down along X."""
    v, n = st.positions(o), np.empty(len(o.data.loops) * 3, np.float32)
    o.data.corner_normals.foreach_get('vector', n)
    turn = lambda p: np.stack([p[:, 2], p[:, 1], -p[:, 0]], 1)
    o.data.vertices.foreach_set('co', (turn(v) + V(0, y, z)).astype(np.float32).ravel())
    o.data.update()
    o.data.normals_split_custom_set([tuple(map(float, q)) for q in turn(n.reshape(-1, 3))])
    return o


def wood(name, points, radii, tris=700, tone=('#8f84a8', '#ffffff'), mat=None):
    f = field(tube(points, radii, 8), bumps=lambda p: 0.012 * np.sin(np.arctan2(p[:, 1], p[:, 2] - points[0][2]) * 9 + p[:, 0] * 2))
    z = points[0][2]
    return st.sculpted(name, f, mat or nature.bark_mat(), tris, tint(tone, f), lambda v: np.stack([np.arctan2(v[:, 1], v[:, 2] - z) / np.pi, v[:, 0] / 1.1], 1))


def beam(name, z, r, colour, tris=420, x=2.02, sag=0.05, mat=None):
    return solid(f'{name}_beam', field(tube([(-x, 0, z + sag), (0, 0, z), (x, 0, z + sag)], [r * 1.08, r, r * 1.08], 9)), colour, tris, mat)


def ends(name, x, r, z, colour, tris=200):
    return [solid(f'{name}_end{s}', field(disc((s * x, 0, z), r, 0.035, 0.015, (0, 90, 0))), colour, tris) for s in (-1, 1)]


# --- beach -------------------------------------------------------------------------------------------------------
def palm(name, seed, height=4.6, lean=0.9, far=False):
    f = field(tube([(0, 0, -0.2), (lean * 0.12, 0, height * 0.3), (lean * 0.5, 0, height * 0.7), (lean, 0, height)], [0.24, 0.16, 0.135, 0.13], 8), step=0.03,
              bumps=lambda p: 0.022 * np.abs(np.sin(p[:, 2] * 9)))
    parts = [solid(f'{name}_trunk', f, ('#8a5f58', '#e8c08a'), 180 if far else 480)]
    nuts = field(*[ball((lean + np.cos(a) * 0.17, np.sin(a) * 0.17, height - 0.08), 0.13) for a in (0.5, 2.6, 4.7)])
    if not far:
        parts.append(solid(f'{name}_nuts', nuts, '#8a5236', 210))
    return [*parts, fronds(f'{name}_leaves', (lean, 0, height + 0.02), 7 if far else 11, 2.3, 0.55, ('#1f8a52', '#b5e060'), seed)]


def crab(name):
    f = field(egg((0, 0, 0.72), (0.70, 0.46, 0.42)), (egg((0, 0.05, 0.92), (0.50, 0.36, 0.30)), 0.1), step=0.022, bumps=lambda p: 0.006 * noise(p, 16, 2))
    legs = field(*[cone((s * 0.5, y, 0.55), (s * 0.86, y * 1.5, 0.42), 0.075, 0.06) for s in (-1, 1) for y in (-0.2, 0.05, 0.28)], *[(cone((s * 0.86, y * 1.5, 0.42), (s * 0.98, y * 1.6, 0.02), 0.06, 0.03), 0.03) for s in (-1, 1) for y in (-0.2, 0.05, 0.28)], step=0.022)
    claws = []
    for s in (-1, 1):
        claws += [cone((s * 0.55, -0.1, 0.80), (s * 0.80, -0.22, 1.16), 0.09, 0.08), (egg((s * 0.84, -0.25, 1.40), (0.24, 0.15, 0.27)), 0.05)]
    g = field(*claws, step=0.02, cut=[(cone((s * 0.90, -0.25, 1.80), (s * 0.85, -0.25, 1.42), 0.13, 0.02), 0.02) for s in (-1, 1)])
    red = lambda v: np.where(v[:, 2:] < 0.56, C('#ffd9b0'), C('#ff6a48')) * (0.7 + 0.3 * np.clip(v[:, 2:] / 1.1, 0, 1))
    return [st.sculpted(f'{name}_body', f, toy(), 800, red), solid(f'{name}_legs', legs, '#f2583c', 560), solid(f'{name}_claws', g, '#ff7450', 620), *smile(name, f, (0, 0, 0.84), 0.40)]


def sandcastle(name):
    towers = [(-0.82, 0.1, 0.40, 1.15), (0.82, 0.1, 0.40, 1.15), (0.0, 0.25, 0.46, 1.62)]
    f = field(box((0, 0.1, 0.32), (1.0, 0.42, 0.36), 0.05), *[(cone((x, y, 0), (x, y, h - r * 0.7), r * 1.05, r * 0.86), 0.03) for x, y, r, h in towers], *[(disc((x, y, h + 0.02), r * 1.02, 0.10, 0.03), 0.03) for x, y, r, h in towers], step=0.03,
              cut=[(box((x + np.cos(a) * r, y + np.sin(a) * r, h + 0.14), (0.08, 0.08, 0.12), 0.01, (0, 0, np.degrees(a))), 0.01) for x, y, r, h in towers for a in np.arange(6) * np.pi / 3 + 0.3]
              + [(disc((0, -0.32, 0.22), 0.22, 0.12, 0.02, (90, 0, 0)), 0.02)], bumps=lambda p: 0.010 * noise(p, 22, 3))
    parts = [solid(f'{name}_sand', f, ('#d99a55', '#ffe2a6'), 1500, toy('straw', 0.95))]
    poles = field(*[cone((x, y, h + 0.1), (x, y, h + 0.62), 0.022, 0.018) for x, y, r, h in towers], step=0.014)
    cloth = [V(x + dx, y, h + dz) for x, y, r, h in towers for dx, dz in ((0.02, 0.60), (0.36, 0.50), (0.02, 0.38))]
    return [*parts, solid(f'{name}_poles', poles, '#fff3dd', 150), flat(f'{name}_flags', cloth, [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(3)], [C(c) for c in ('#ff5a36', '#4d9de8', '#ffc928') for _ in range(3)], [V(0, -1, 0)] * 9),
            solid(f'{name}_shells', field(*[egg((x, -0.36, z), (0.10, 0.05, 0.09)) for x, z in ((-0.5, 0.45), (0.5, 0.42), (-0.78, 0.7), (0.80, 0.66))]), '#ff9fb0', 160)]


def curl(name):
    """A small wave that rolls over the path."""
    line = [(0.95, 0.0), (0.62, 0.20), (0.28, 0.46), (-0.06, 0.64), (-0.38, 0.68), (-0.62, 0.55), (-0.66, 0.38), (-0.50, 0.44), (-0.30, 0.42), (-0.18, 0.26), (-0.28, 0.08), (-0.55, 0.0)]
    n = 26
    v, c, f = [], [], []
    for i in range(n + 1):
        s = i / n
        x = -2.7 + 5.4 * s
        k = (0.55 + 0.45 * np.sin(np.pi * s) ** 0.5) * (1 + 0.10 * np.sin(s * 17))
        for j, (y, z) in enumerate(line):
            v.append(V(x, y * k + 0.10 * np.sin(s * 9), z * k))
            c.append(C(['#1f9fc4', '#27afcf', '#45c6da', '#8fe6ea', '#ffffff', '#ffffff', '#ffffff', '#a4ecee', '#3cb9d2', '#1c93bb', '#1c93bb', '#e9fbff'][j]))
    m = len(line)
    for i in range(n):
        for j in range(m - 1):
            a = i * m + j
            f += [(a, a + 1, a + m + 1), (a, a + m + 1, a + m)]
    v = np.array(v, np.float32)
    f = np.array(f)
    nn = np.zeros_like(v)
    for t in f:
        q = np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]])
        nn[t] += q
    body = st.add_mesh(f'{name}_water', v, f, st.material('wave', roughness=0.12, double=True), nn / np.linalg.norm(nn, axis=1, keepdims=True), np.array(c))
    rng = np.random.default_rng(3)
    foam = field(*[(ball((x, -0.58 + 0.10 * np.sin((x + 2.7) / 5.4 * 9) + rng.uniform(-0.04, 0.04), 0.50 + rng.uniform(-0.06, 0.06)), rng.uniform(0.07, 0.13)), 0.05) for x in np.linspace(-2.45, 2.45, 27)],
                 *[(ball((x, -0.66 + rng.uniform(-0.1, 0.1), 0.02), rng.uniform(0.06, 0.12)), 0.05) for x in np.linspace(-2.6, 2.6, 24)], step=0.03)
    return [body, solid(f'{name}_foam', foam, ('#cdeffa', '#ffffff'), 900)]


def parasol(name, a='#ff5a4e', b='#fff6ea'):
    top = lathe(f'{name}_top', [(1.55, 1.82), (1.30, 2.06), (0.9, 2.30), (0.45, 2.45), (0.02, 2.50)], 16, lambda i, j: a if i % 4 < 2 else b, toy('cloth', 0.85), lambda t, q: 1 + (0.05 * np.cos(t * 8) if q == 0 else 0))
    under = lathe(f'{name}_under', [(0.02, 2.44), (0.9, 2.24), (1.5, 1.80)], 16, '#d8c4c4', toy('cloth', 0.85))
    pole = field(cone((0, 0, -0.1), (0, 0, 2.62), 0.035, 0.030), ball((0, 0, 2.6), 0.07), step=0.02)
    towel = field(box((1.0, -0.25, 0.03), (0.45, 0.95, 0.035), 0.03, (0, 0, 8)), step=0.03, bumps=lambda p: 0.02 * np.sin(p[:, 1] * 6))
    return [top, under, solid(f'{name}_pole', pole, '#fff3dd', 120), solid(f'{name}_towel', towel, lambda v: np.where((np.sin(v[:, 1:2] * 16) > 0), C('#4db8e8'), C('#fff6ea')), 420)]


def hut(name, a='#4db8e8', b='#fff6ea'):
    m = Mesh()
    for i in range(9):
        x = -0.96 + i * 0.24
        h = 1.95 + (0.96 - abs(x)) * 0.75
        for y in (-0.8, 0.8):
            if y < 0 and abs(x) < 0.4:
                m.timber((x, y, 1.72), (x, y, h), 0.23, 0.06, a if i % 2 else b, (0, np.sign(y), 0), pieces=1)
            else:
                m.timber((x, y, 0.1), (x, y, h), 0.23, 0.06, a if i % 2 else b, (0, np.sign(y), 0), pieces=1)
    for i in range(7):
        for s in (-1, 1):
            m.timber((s * 1.05, -0.72 + i * 0.24, 0.1), (s * 1.05, -0.72 + i * 0.24, 1.9), 0.23, 0.06, a if i % 2 else b, (s, 0, 0), pieces=1)
    for s in (-1, 1):
        for i in range(5):
            t = i / 5
            m.timber((s * (1.3 - 1.25 * t), -1.05, 1.76 + 0.94 * t), (s * (1.3 - 1.25 * t), 1.05, 1.76 + 0.94 * t), 0.36, 0.06, '#ff7d5a', (s * 0.6, 0, 0.8), pieces=1)
    for i in range(3):
        m.timber((-0.27 + i * 0.27, -0.72, 0.1), (-0.27 + i * 0.27, -0.72, 1.7), 0.26, 0.05, '#ffc928', pieces=1)
    m.timber((-1.2, -0.95, 0.06), (1.2, -0.95, 0.06), 0.5, 0.10, '#e9c79a', (0, 0, 1), pieces=1)
    m.timber((0, -1.08, 2.70), (0, 1.08, 2.70), 0.26, 0.12, '#ffb08a', (0, 0, 1), pieces=1)
    return [m.build(f'{name}_wood', whitewood())]


def boat(name):
    hull = field(egg((0, 0, 0.35), (1.7, 0.62, 0.62)), step=0.05, cut=[(box((0, 0, 1.05), (3, 3, 0.55), 0.02), 0.02), (egg((0, 0, 0.62), (1.45, 0.45, 0.42)), 0.03)])
    mast = field(cone((0.1, 0, 0.3), (0.1, 0, 3.7), 0.05, 0.035), cone((0.1, 0, 0.75), (-1.35, 0, 0.82), 0.035, 0.03), step=0.05)
    pts = [V(0.02, 0, 3.5), V(-1.3, 0, 0.95), V(0.02, 0, 0.95), V(-0.35, 0.18, 1.9), V(0.2, 0, 3.4), V(1.45, 0, 0.75), V(0.2, 0, 0.9), V(0.55, 0.14, 1.5)]
    tri = [(0, 1, 3), (1, 2, 3), (2, 0, 3), (4, 5, 7), (5, 6, 7), (6, 4, 7)]
    return [solid(f'{name}_hull', hull, lambda v: np.where(v[:, 2:] > 0.38, C('#fff6ea'), C('#ff5a4e')), 420), solid(f'{name}_mast', mast, '#e9b877', 120),
            flat(f'{name}_sails', pts, tri, [C('#ffffff')] * 4 + [C('#ffd23e')] * 4, [V(0, -1, 0.1)] * 8)]


def beach():
    drift = wood('log_wood', [(-2.0, 0, 0.25), (-0.7, 0.05, 0.31), (0.8, -0.04, 0.25), (2.0, 0.03, 0.29)], [0.20, 0.25, 0.23, 0.18], 900, ('#b08a80', '#f6d8b0'), palebark())
    twig = wood('log_twig', [(1.1, 0, 0.35), (1.3, -0.1, 0.62), (1.62, -0.12, 0.78)], [0.10, 0.07, 0.03], 160, ('#b08a80', '#f6d8b0'), palebark())
    star = solid('log_star', field(*stars((-0.1, -0.27, 0.36), 0.24, 0.075), step=0.012), '#ff8a4a', 320)
    nets = flags('bar_flags', -1.8, 1.8, 1.24, ['#ff5a4e', '#ffffff', '#4db8e8', '#ffffff', '#ffd23e'], 9, size=0.19)
    ringed = solid('bar_ring', field(ring((0, -0.24, 1.36), 0.27, 0.095, (90, 0, 0))), lambda v: np.where(np.sin(np.arctan2(v[:, 2] - 1.36, v[:, 0]) * 4)[:, None] > 0, C('#ff5a36'), C('#ffffff')), 520)
    boards = lambda name, c1, c2: [solid(name, field(egg((0, 0, 0.92), (0.28, 0.05, 1.08)), step=0.03), lambda v: np.where(np.abs(v[:, :1]) < 0.045, C(c2), C(c1)), 300, shiny())]
    beachball = lathe('ball', [(0.36 * np.sin(a), 0.34 - 0.36 * np.cos(a)) for a in np.linspace(0.02, 3.12, 9)], 12, lambda i, j: ['#ff5a4e', '#ffffff', '#ffd23e', '#ffffff', '#4db8e8', '#ffffff'][i // 2], shiny())
    shell = field(*[(cone((0, 0, 0.02), (np.sin(a) * 0.2, -np.cos(a) * 0.2, 0.07), 0.03, 0.05), 0.02) for a in np.linspace(-1.1, 1.1, 6)], step=0.012)
    return {
        'log': [drift, twig, star, *cuffs('log', (-1.15, 0.62), 0.27, 0.285)],
        'bar': [*post_pair('bar', 2.1, 1.62), beam('bar', 1.34, 0.10, '#e9c79a'), nets, ringed, *cuffs('bar', (-1.2, 1.2), 1.35, 0.15)],
        'bonker': crab('bonker'), 'cart': sandcastle('cart'), 'wave': curl('wave'),
        'palm-a': palm('palm-a', 2), 'palm-a-far': palm('palm-a-far', 2, far=True), 'palm-b': palm('palm-b', 5, 3.6, -0.7), 'palm-b-far': palm('palm-b-far', 5, 3.6, -0.7, True),
        'parasol-a': parasol('parasol-a'), 'parasol-b': parasol('parasol-b', '#ffc928', '#ffffff'), 'hut-a': hut('hut-a'), 'hut-b': hut('hut-b', '#ff8fb0'), 'boat': boat('boat'),
        'board-a': boards('board-a', '#ffd23e', '#ff5a4e'), 'board-b': boards('board-b', '#58d0c0', '#ffffff'), 'ball': [beachball], 'shell': [solid('shell', shell, ('#ff9fb0', '#fff0e4'), 200)],
        'starfish': [solid('starfish', field(*[(cone((0, 0, 0.03), (np.cos(a) * 0.2, np.sin(a) * 0.2, 0.02), 0.06, 0.025), 0.03) for a in np.arange(5) * 1.2566], step=0.012), '#ff8a4a', 220)],
        'stone-a': boulder('stone-a', 4, 'sand', (0.8, 0.6, 0.5), 340), 'stone-b': boulder('stone-b', 9, 'sand', (1.3, 1.0, 0.7), 420),
    }


# --- snow --------------------------------------------------------------------------------------------------------
def pine(name, seed, height=4.4, tiers=4, far=False):
    rng = np.random.default_rng(seed)
    shapes = [cone((0, 0, -0.2), (0, 0, height * 0.5), 0.17, 0.12)]
    f = field(*shapes, step=0.05)
    trunk = solid(f'{name}_trunk', f, ('#5f4a63', '#a87a5c'), 60 if far else 120)
    g = Field((-1.7, -1.7, 0.3), (1.7, 1.7, height + 0.2), 0.055)
    for i in range(tiers):
        t = i / tiers
        z, r = height * (0.24 + 0.62 * t), (1.42 - 0.98 * t) * height / 4.4
        turn = rng.uniform(0, 6)
        def skirt(p, z=z, r=r, h=height * 0.36, turn=turn):
            a = np.arctan2(p[..., 1], p[..., 0])
            u = np.clip((p[..., 2] - z + 0.16) / h, 0, 1)
            edge = r * (1 + 0.13 * np.cos(a * 7 + turn)) * (1 - u) ** 0.82 + 0.02
            return np.maximum((np.hypot(p[..., 0], p[..., 1]) - edge) * 0.62, np.maximum(z - 0.10 + 0.10 * np.cos(a * 7 + turn) - p[..., 2], p[..., 2] - z - h))
        g.add((skirt, V(-r * 1.2, -r * 1.2, z - 0.3), V(r * 1.2, r * 1.2, z + height * 0.36)), 0.04)
    def colour(v):
        up = np.clip((g.normals(v, 2)[:, 2:] - 0.30) * 4.0 + 0.5 * noise(v, 5, seed)[:, None], 0, 1)
        green = C('#1f6a63') * (0.75 + 0.5 * np.clip(v[:, 2:] / height, 0, 1))
        return green * (1 - up) + C('#ffffff') * (0.86 + 0.14 * np.clip(v[:, 2:] / height, 0, 1)) * up
    return [trunk, st.sculpted(f'{name}_needles', g, toy('snowy', 0.75), 260 if far else 1100, colour)]


def snowman(name):
    f = field(ball((0, 0, 0.55), 0.62), (ball((0, 0, 1.28), 0.44), 0.07), step=0.026, bumps=lambda p: 0.008 * noise(p, 12, 3))
    hat = field(disc((0, 0.02, 1.64), 0.40, 0.03, 0.02), (cone((0, 0.02, 1.66), (0.03, 0.04, 1.94), 0.27, 0.24), 0.02), step=0.018)
    scarf = field(ring((0, 0, 1.00), 0.40, 0.095, squash=0.8), (cone((0.24, -0.34, 0.96), (0.34, -0.50, 0.55), 0.09, 0.10), 0.03), step=0.02)
    arms = field(*[s for q in (-1, 1) for s in (cone((q * 0.45, 0, 0.95), (q * 0.98, -0.08, 1.30), 0.035, 0.028), cone((q * 0.84, -0.06, 1.2), (q * 0.88, -0.1, 1.42), 0.024, 0.018))], step=0.018)
    nose = field(cone((0, -0.40, 1.28), (0.02, -0.78, 1.24), 0.075, 0.018), step=0.012)
    buttons = field(*[ball((0, -np.sqrt(max(0, 0.62**2 - (z - 0.55) ** 2)) - 0.0, z), 0.045) for z in (0.45, 0.70)], step=0.012)
    band = lambda v: np.where(np.sin(np.arctan2(v[:, 1], v[:, 0]) * 7 + v[:, 2] * 14)[:, None] > 0, C('#ff5a36'), C('#fff6ea'))
    return [solid(f'{name}_body', f, ('#9fbfee', '#ffffff'), 900, toy('snowy', 0.75)), solid(f'{name}_hat', hat, '#4d5fae', 360), solid(f'{name}_scarf', scarf, band, 560), solid(f'{name}_arms', arms, '#8a5a48', 220),
            solid(f'{name}_nose', nose, '#ff8a2a', 120), solid(f'{name}_buttons', buttons, '#3a2f5a', 90), *[o for o in smile(name, f, (0, 0, 1.24), 0.34)]]


def gifts(name):
    boxes = [(-0.72, 0, 0.42, 0.44, '#ff5a4e', '#ffe9a8'), (0.10, 0.05, 0.36, 0.36, '#4db8e8', '#ffffff'), (0.82, 0, 0.44, 0.42, '#ffc928', '#ff5a4e'), (-0.32, 0.05, 1.08, 0.32, '#8a6fe0', '#ffe9a8'), (0.42, 0.02, 1.06, 0.34, '#5fc46a', '#ffffff')]
    out = []
    for i, (x, y, z, r, a, b) in enumerate(boxes):
        f = field(box((x, y, z), (r, r, r), 0.05), step=0.034)
        rib = field(box((x, y, z), (r * 0.20, r * 1.03, r * 1.03), 0.02), box((x, y, z), (r * 1.03, r * 0.20, r * 1.03), 0.02), *[(ring((x + s * r * 0.28, y, z + r * 1.18), r * 0.24, r * 0.09, (90, 0, 0)), 0.02) for s in (-1, 1)], step=0.026)
        out += [solid(f'{name}_box{i}', f, a, 130), solid(f'{name}_ribbon{i}', rib, b, 320)]
    return [*out, snowcap(f'{name}_snow', [egg((0, 0, 0.0), (1.35, 0.75, 0.16))], 160)]


def sledge(name):
    m = Mesh()
    for i in range(4):
        m.timber((-0.27 + i * 0.18, -0.02 - 0.66, 0.27), (-0.27 + i * 0.18, 0.62, 0.27), 0.16, 0.045, '#ff7a4e' if i % 3 else '#ffd23e', (0, 0, 1), pieces=1)
    for y in (-0.4, 0.35):
        m.timber((-0.36, y, 0.22), (0.36, y, 0.22), 0.09, 0.05, '#ffe2b0', (0, 0, 1), pieces=1)
    run = field(*[tube([(s * 0.30, -0.70, 0.05), (s * 0.30, 0.2, 0.04), (s * 0.30, 0.78, 0.07), (s * 0.30, 1.0, 0.26), (s * 0.30, 0.86, 0.40)], [0.035, 0.035, 0.035, 0.035, 0.03], 6) for s in (-1, 1)], *[cone((s * 0.30, y, 0.05), (s * 0.29, y, 0.24), 0.028, 0.028) for s in (-1, 1) for y in (-0.4, 0.35)], step=0.02)
    return [m.build(f'{name}_wood', whitewood()), solid(f'{name}_runners', run, '#5b6fc0', 460, shiny())]


def cabin(name):
    m = Mesh()
    for z in np.arange(0.12, 2.0, 0.24):
        for y in (-1.3, 1.3):
            for x0, x1 in (((-1.75, -0.45), (0.45, 1.75)) if y < 0 and z < 1.6 else ((-1.75, 1.75),)):
                m.timber((x0, y, z), (x1, y, z), 0.25, 0.20, '#c98a5c', (0, np.sign(y), 0), pieces=1)
        for x in (-1.6, 1.6):
            m.timber((x, -1.5, z + 0.1), (x, 1.5, z + 0.1), 0.25, 0.20, '#b97c52', (np.sign(x), 0, 0), pieces=1)
    for i in range(5):
        for y in (-1.28, 1.28):
            m.timber((-1.55 + i * 0.33, y, 2.1 + i * 0.24), (1.55 - i * 0.33, y, 2.1 + i * 0.24), 0.25, 0.18, '#c98a5c', (0, np.sign(y), 0), pieces=1)
    for i in range(3):
        m.timber((-0.27 + i * 0.27, -1.22, 0.0), (-0.27 + i * 0.27, -1.22, 1.62), 0.26, 0.06, '#ff7a5a', pieces=1)
    roof = field(*[(box((s * 0.98, 0, 2.62), (1.32, 1.85, 0.15), 0.10, (0, s * 38, 0)), 0.12) for s in (-1, 1)], step=0.07, bumps=lambda p: 0.045 * noise(p, 4, 6) - 0.03)
    chimney = field(box((0.9, 0.5, 3.1), (0.25, 0.25, 0.7), 0.04), step=0.05)
    panes = [solid(f'{name}_pane{s}', field(box((s * 1.08, -1.42, 1.05), (0.26, 0.05, 0.28), 0.03), step=0.03), '#ffffff', 60, glow('glowWindow', '#ffc25a', 1.6)) for s in (-1, 1)]
    return [m.build(f'{name}_logs', whitewood()), solid(f'{name}_roof', roof, ('#b9d2f5', '#ffffff'), 520, toy('snowy', 0.75)), solid(f'{name}_chimney', chimney, '#a86a5c', 80), *panes]


def lamp(name, colour='#ffc25a', pole='#4d5fae', high=1.9):
    f = field(cone((0, 0, -0.1), (0, 0, high), 0.05, 0.035), (cone((0, 0, high), (0.34, 0, high + 0.12), 0.035, 0.03), 0.03), step=0.026)
    cage = field(disc((0.36, 0, high - 0.12), 0.13, 0.02, 0.01), cone((0.36, 0, high + 0.12), (0.36, 0, high + 0.20), 0.13, 0.02), *[cone((0.36 + np.cos(a) * 0.1, np.sin(a) * 0.1, high - 0.12), (0.36 + np.cos(a) * 0.1, np.sin(a) * 0.1, high + 0.1), 0.012, 0.012) for a in np.arange(4) * np.pi / 2], step=0.014)
    return [solid(f'{name}_pole', f, pole, 150), solid(f'{name}_cage', cage, pole, 260), solid(f'{name}_light', field(ball((0.36, 0, high), 0.085)), '#ffffff', 90, glow('glowLamp', colour, 3.2))]


def snow():
    log = wood('log_wood', [(-2.0, 0, 0.26), (0, 0, 0.28), (2.0, 0, 0.26)], [0.24, 0.23, 0.25], 700)
    cap = snowcap('log_snow', [(tube([(-1.95, 0.02, 0.44), (-0.5, 0.0, 0.47), (0.6, 0.02, 0.43), (1.95, 0, 0.45)], [0.13, 0.17, 0.14, 0.16], 8), 0)], 420)
    ice = [cone((x, -0.02, 1.24), (x + 0.01, -0.02, 1.24 - h), 0.055, 0.008) for x, h in zip(np.linspace(-1.75, 1.75, 15), [0.3, 0.42, 0.26, 0.38, 0.22, 0.4, 0.3, 0.36, 0.24, 0.42, 0.28, 0.38, 0.24, 0.34, 0.3])]
    white = snowcap('bar_snow', [tube([(-2.05, 0, 1.52), (0, 0, 1.47), (2.05, 0, 1.52)], [0.13, 0.11, 0.13], 8)], 320)
    drift = snowcap('drift', [egg((0, 0, 0), (1.1, 0.8, 0.45)), (egg((0.7, 0.2, 0), (0.8, 0.6, 0.3)), 0.2)], 200)
    icemat = lambda: st.bpy.data.materials.get('ice') or st.material('ice', roughness=0.08, glow='#6fd0ff', glow_strength=0.12)
    return {
        'log': [log, cap, *cuffs('log', (-1.0, 1.0), 0.27, 0.29)],
        'bar': [*post_pair('bar', 2.1, 1.62), wood('bar_wood', [(-2.0, 0, 1.36), (0, 0, 1.32), (2.0, 0, 1.36)], [0.13, 0.12, 0.13], 420), white, solid('bar_ice', field(*ice, step=0.02), ('#ffffff', '#9fdcff'), 620, icemat()), *cuffs('bar', (-1.1, 1.1), 1.33, 0.17)],
        'bonker': snowman('bonker'), 'cart': gifts('cart'), 'sledge': sledge('sledge'),
        'pine-a': pine('pine-a', 1), 'pine-a-far': pine('pine-a-far', 1, far=True), 'pine-b': pine('pine-b', 4, 3.0, 3), 'pine-b-far': pine('pine-b-far', 4, 3.0, 3, True),
        'cabin': cabin('cabin'), 'lamp': lamp('lamp'), 'drift': [drift], 'ice-a': [crystal('ice-a', 3, 6, ['#9fe0ff', '#d8f4ff', '#6fc2f5'], 1.2, mat=icemat())],
        'stone-a': [*boulder('stone-a', 2, 'rock', (0.8, 0.6, 0.5), 300), snowcap('stone-a_snow', [egg((0, 0, 0.52), (0.6, 0.46, 0.17))], 140)],
    }


# --- candy -------------------------------------------------------------------------------------------------------
def spiral(name, a, b):
    def draw(d, k):
        d.rectangle([0, 0, k, k], fill=a)
        for arm in range(4):
            pts = lambda off: [(k / 2 + np.cos(t * 5.2 + arm * np.pi / 2 + off) * t * k * 0.5, k / 2 + np.sin(t * 5.2 + arm * np.pi / 2 + off) * t * k * 0.5) for t in np.linspace(0, 1.05, 60)]
            d.polygon(pts(0) + pts(0.78)[::-1], fill=b)
    return picture(name, draw, 256, roughness=0.2)


def lolly(name, a, b, height=2.6, r=0.85, far=False):
    stick = field(cone((0, 0, -0.2), (0, 0, height), 0.075, 0.07), step=0.05)
    f = field(disc((0, 0, height + r * 0.8), r, 0.15, 0.12, (90, 0, 0)), step=r / 18)
    z = height + r * 0.8
    face = st.sculpted(f'{name}_sweet', f, spiral(f'lolly{a[1:]}', a, b), 160 if far else 460, painted(height, z + r, '#d8b8e8'), lambda v: np.stack([v[:, 0] / r * 0.49 + 0.5, (v[:, 2] - z) / r * 0.49 + 0.5], 1))
    bow = field(*[(egg((s * 0.20, -0.02, height - 0.02), (0.20, 0.07, 0.13), (0, s * 20, 0)), 0.02) for s in (-1, 1)], ball((0, -0.04, height - 0.02), 0.08), step=0.02)
    return [solid(f'{name}_stick', stick, '#fff6ea', 60), face, *([] if far else [solid(f'{name}_bow', bow, b, 260)])]


def pudding(name):
    f = field((lambda p: (np.linalg.norm(p[..., :2], axis=-1) - (0.70 - 0.20 * p[..., 2]) * (1 + 0.035 * np.cos(np.arctan2(p[..., 1], p[..., 0]) * 10))) * 0.9, V(-0.8, -0.8, 0.05), V(0.8, 0.8, 1.35)), step=0.028)
    f.keep(box((0, 0, 0.66), (2, 2, 0.60), 0.12), 0.06)
    top = field(disc((0, 0, 1.26), 0.44, 0.07, 0.06), *[(cone((np.cos(a) * 0.45, np.sin(a) * 0.45, 1.24), (np.cos(a) * 0.50, np.sin(a) * 0.50, 1.24 - h), 0.085, 0.07), 0.05) for a, h in zip(np.arange(8) * 0.785 + 0.2, (0.2, 0.32, 0.14, 0.28, 0.2, 0.34, 0.16, 0.26))], step=0.022)
    cream = field(*[(ball((np.cos(a) * r, np.sin(a) * r, z), s), 0.04) for a, r, z, s in [(k * 1.05, 0.17, 1.38, 0.13) for k in range(6)] + [(0, 0, 1.50, 0.15), (0, 0, 1.62, 0.08)]], step=0.02)
    plate = lathe(f'{name}_plate', [(0.02, 0.0), (0.55, 0.0), (0.92, 0.10), (0.94, 0.13), (0.55, 0.06), (0.02, 0.06)], 24, lambda i, j: '#ffffff' if i % 2 else '#ff8fb0', shiny())
    return [solid(f'{name}_body', f, ('#f0a63c', '#ffe08a'), 760, shiny()), solid(f'{name}_sauce', top, '#8a3f22', 520, shiny()), solid(f'{name}_cream', cream, '#fff8ec', 420), solid(f'{name}_cherry', field(ball((0, 0, 1.74), 0.11)), '#e8283c', 110, shiny()), plate, *smile(name, f, (0, 0, 0.72), 0.36)]


def cake(name):
    def wedge(z0, z1, grow=0.0):
        return box((0, 0, (z0 + z1) / 2), (1.18 + grow, 0.52 + grow, (z1 - z0) / 2), 0.05)
    out = []
    for i, (z0, z1, c, g) in enumerate([(0.06, 0.40, '#ffd792', 0), (0.36, 0.52, '#fff4e6', 0.03), (0.48, 0.82, '#ffb6c8', 0), (0.78, 0.94, '#fff4e6', 0.03), (0.90, 1.22, '#ffd792', 0)]):
        out.append(solid(f'{name}_layer{i}', field(wedge(z0, z1, g), step=0.04, bumps=lambda p: 0.008 * noise(p, 24, i)), c, 180))
    icing = field(wedge(1.18, 1.34, 0.05), *[(cone((x, -0.56, 1.24), (x, -0.59, 1.24 - h), 0.10, 0.08), 0.06) for x, h in zip(np.linspace(-1.1, 1.1, 10), [0.2, 0.4, 0.28, 0.5, 0.22, 0.42, 0.3, 0.46, 0.2, 0.36])], step=0.034)
    berries = field(*[(egg((x, -0.05, 1.50), (0.17, 0.17, 0.21)), 0) for x in (-0.8, 0, 0.8)], step=0.02, bumps=lambda p: 0.008 * np.sin(p[:, 0] * 50) * np.sin(p[:, 2] * 50))
    leaves = field(*[egg((x + np.cos(a) * 0.08, -0.05 + np.sin(a) * 0.08, 1.70), (0.10, 0.05, 0.025), (0, 0, np.degrees(a))) for x in (-0.8, 0, 0.8) for a in (0.2, 1.8, 3.4, 5.0)], step=0.016)
    bands = [st.sculpted(f'{name}_flag', field(box((0, -0.63, 0.62), (0.17, 0.04, 0.5), 0.02), step=0.02), warning(), 40, lambda v: np.ones((len(v), 3)), lambda v: v[:, [0, 2]] / 0.5)]
    return [*out, solid(f'{name}_icing', icing, '#ff8fb8', 700, shiny()), solid(f'{name}_berries', berries, '#f0364a', 420, shiny()), solid(f'{name}_leaves', leaves, '#5fb84a', 260), *bands]


def cupcake(name, icing='#ff9dc4', wrap=('#58c8e8', '#fff6ea')):
    paper = lathe(f'{name}_paper', [(1.15, 0.0), (1.28, 0.5), (1.45, 1.1), (1.58, 1.55)], 40, lambda i, j: wrap[i % 2], toy('cloth', 0.85), lambda t, q: 1 + 0.025 * np.cos(t * 20))
    f = field(*[(ring((0, 0, 1.62 + i * 0.44), 1.02 - i * 0.27, 0.46 - i * 0.05), 0.12) for i in range(4)], (ball((0, 0, 1.7), 1.1), 0.1), (cone((0, 0, 3.0), (0.08, 0, 3.45), 0.22, 0.05), 0.1), step=0.075,
              bumps=lambda p: 0.05 * np.sin(np.arctan2(p[:, 1], p[:, 0]) * 3 + p[:, 2] * 5))
    rng = np.random.default_rng(3)
    v, n, sp = None, None, []
    for i in range(34):
        a, z = rng.uniform(0, 6.28), rng.uniform(1.7, 2.9)
        r = 1.46 - (z - 1.7) * 0.86
        c = V(np.cos(a) * r, np.sin(a) * r, z)
        d = V(rng.normal(), rng.normal(), rng.normal() * 0.5) * 0.10
        sp.append((cone(c - d, c + d, 0.045, 0.045), 0))
    colours = np.array([C(x) for x in ('#ffd23e', '#ffffff', '#58c8e8', '#8fd14f', '#ff5a4e')])
    dots = lambda v: colours[(np.abs(np.floor(np.arctan2(v[:, 1], v[:, 0]) * 5) + np.floor(v[:, 2] * 3)) % 5).astype(int)]
    door = field(box((0, -1.36, 0.52), (0.36, 0.14, 0.52), 0.05), (disc((0, -1.40, 1.02), 0.36, 0.14, 0.04, (90, 0, 0)), 0.03), step=0.035)
    panes = [solid(f'{name}_pane{s}', field(disc((s * 0.80, -1.20, 0.92), 0.20, 0.08, 0.02, (90, 0, s * 34)), step=0.02), '#ffffff', 90, glow('glowWindow', '#ffd27a', 1.0)) for s in (-1, 1)]
    return [paper, solid(f'{name}_icing', f, ('#e07fb8', icing), 1000, toy('icingToy', 0.4)), solid(f'{name}_sprinkles', field(*sp, step=0.045), dots, 620, shiny()), solid(f'{name}_cherry', field(ball((0.05, 0, 3.62), 0.30), step=0.04), '#e8283c', 180, shiny()), solid(f'{name}_door', door, '#a8623c', 160), *panes]


def scoops(name, colours, far=False):
    waffle = picture('waffle', lambda d, k: (d.rectangle([0, 0, k, k], fill='#eeb066'), [d.line([(i * k / 4 + s * q, 0), (i * k / 4 + k * q - s * q, k)], fill='#c47d3c', width=k // 26) for i in range(-4, 8) for q in (-1, 1) for s in (0,)]), 256, roughness=0.8)
    cone_f = field(cone((0, 0, 0.1), (0, 0, 1.35), 0.16, 0.62), step=0.05)
    cone_f.keep(box((0, 0, 0.3), (2, 2, 1.12), 0.05), 0.03)
    out = [st.sculpted(f'{name}_cone', cone_f, waffle, 90 if far else 200, painted(-0.2, 1.4, '#b894b0'), lambda v: np.stack([np.arctan2(v[:, 1], v[:, 0]) / np.pi * 2, v[:, 2] * 1.2], 1))]
    for i, c in enumerate(colours):
        z, r = 1.78 + i * 0.82, 0.82 - i * 0.13
        f = field(ball((0, 0, z), r), *[(ball((np.cos(a) * r * 0.86, np.sin(a) * r * 0.86, z - r * 0.45), r * 0.27), 0.06) for a in np.arange(8) * 0.785 + i], step=0.06, bumps=lambda p: 0.018 * noise(p, 13, 2))
        out.append(solid(f'{name}_scoop{i}', f, c, 90 if far else 380, toy('icingToy', 0.4)))
    return out


def jelly(name):
    f = field((lambda p: (np.linalg.norm(p[..., :2] / V(1.9, 0.95), axis=-1) - 1 + 0.16 * p[..., 2]) * 0.7, V(-2.1, -1.1, -0.1), V(2.1, 1.1, 0.7)), step=0.05, bumps=lambda p: 0.03 * np.cos(np.arctan2(p[:, 1] * 2, p[:, 0]) * 14))
    f.keep(box((0, 0, 0.25), (3, 3, 0.33), 0.14), 0.08)
    mat = st.material('jelly', roughness=0.06, glow='#ff3d8a', glow_strength=0.16)
    arrows = [flat(f'{name}_arrow{i}', [V(-0.42, -0.35 + i * 0.36, 0.592), V(0, -0.02 + i * 0.36, 0.592), V(0.42, -0.35 + i * 0.36, 0.592), V(0.42, -0.17 + i * 0.36, 0.592), V(0, 0.16 + i * 0.36, 0.592), V(-0.42, -0.17 + i * 0.36, 0.592)], [(0, 1, 4), (0, 4, 5), (1, 2, 3), (1, 3, 4)], [C('#ffffff')] * 6, [V(0, 0, 1)] * 6) for i in range(2)]
    return [solid(f'{name}_body', f, ('#e02a78', '#ff86b8'), 700, mat), *arrows]


def cane(name, height=1.5, a=None):
    f = field(tube([(0, 0, -0.1), (0, 0, height * 0.7), (0.05, 0, height), (0.30, 0, height + 0.18), (0.52, 0, height), (0.54, 0, height - 0.18)], [0.09] * 6, 8), step=0.03)
    return [st.sculpted(name, f, warning(), 300, lambda v: np.ones((len(v), 3)), lambda v: np.stack([np.arctan2(v[:, 1], v[:, 0]) / np.pi, v[:, 2] / 0.5 + np.arctan2(v[:, 1], v[:, 0] - (v[:, 0] > 0.28) * 0.54) / np.pi * 0.5], 1))]


def candy():
    roll = st.sculpted('log_roll', field(disc((0, 0, 0.27), 0.27, 2.05, 0.05, (0, 90, 0)), step=0.035), warning(), 700, painted(-0.05, 0.5, '#c8a8d8'), lambda v: np.stack([np.arctan2(v[:, 1], v[:, 2] - 0.27) / np.pi, v[:, 0] / 0.9 + np.arctan2(v[:, 1], v[:, 2] - 0.27) / np.pi * 0.5], 1))
    canes = [move(o, s * 2.1 - (0.0 if s > 0 else 0.0), 0, 0, 1.05, 180 if s > 0 else 0) for s in (-1, 1) for o in cane(f'bar_cane{s}', 1.55)]
    drops = field(*[(egg((x, -0.02, 1.08 - 0.05 * (i % 2)), (0.13, 0.11, 0.17)), 0) for i, x in enumerate(np.linspace(-1.35, 1.35, 9))], *[cone((x, -0.02, 1.2), (x, -0.02, 1.36), 0.018, 0.018) for x in np.linspace(-1.35, 1.35, 9)], step=0.022)
    five = np.array([C(x) for x in ('#ff5a4e', '#ffd23e', '#8fd14f', '#58c8e8', '#b58cf0')])
    gum = lambda v: five[np.clip(np.round((v[:, 0] + 1.35) / 0.3375).astype(int), 0, 8) % 5] * (0.8 + 0.2 * np.clip((v[:, 2:] - 0.8) / 0.4, 0, 1))
    drop = lambda name, c: [solid(name, field(egg((0, 0, 0.10), (0.36, 0.36, 0.44)), step=0.03, cut=[(box((0, 0, -0.35), (1, 1, 0.33), 0.02), 0.03)]), c, 200, shiny())]
    donut = [solid('donut_dough', field(ring((0, 0, 0.85), 0.62, 0.30, (90, 0, 0))), '#eeb066', 420), solid('donut_icing', field(ring((0, -0.07, 0.85), 0.62, 0.29, (90, 0, 0)), step=0.035, bumps=lambda p: 0.03 * np.sin(np.arctan2(p[:, 2] - 0.85, p[:, 0]) * 9) * (np.abs(np.hypot(p[:, 0], p[:, 2] - 0.85) - 0.62) > 0.2)), '#ff8fb8', 460, shiny())]
    return {
        'log': [roll], 'bar': [*canes, beam('bar', 1.40, 0.085, '#8a3f22', x=1.62, mat=shiny()), solid('bar_drops', drops, gum, 820, shiny())],
        'bonker': pudding('bonker'), 'cart': cake('cart'), 'jelly': jelly('jelly'),
        'lolly-a': lolly('lolly-a', '#ff5a7e', '#fff6ea'), 'lolly-a-far': lolly('lolly-a-far', '#ff5a7e', '#fff6ea', far=True), 'lolly-b': lolly('lolly-b', '#58c8e8', '#fff3a0', 3.3, 1.05), 'lolly-b-far': lolly('lolly-b-far', '#58c8e8', '#fff3a0', 3.3, 1.05, True),
        'scoops-a': scoops('scoops-a', ['#ffb6c8', '#fff0c8', '#a8e0b0']), 'scoops-a-far': scoops('scoops-a-far', ['#ffb6c8', '#fff0c8', '#a8e0b0'], True), 'scoops-b': scoops('scoops-b', ['#c9a4f2', '#ffd9e6']), 'scoops-b-far': scoops('scoops-b-far', ['#c9a4f2', '#ffd9e6'], True),
        'cupcake-a': cupcake('cupcake-a'), 'cupcake-b': cupcake('cupcake-b', '#b9f0d8', ('#ffb0c8', '#fff6ea')), 'cane': cane('cane'), 'donut': donut,
        'drop-a': drop('drop-a', '#ff6a6a'), 'drop-b': drop('drop-b', '#8fd14f'), 'drop-c': drop('drop-c', '#ffc928'), 'drop-d': drop('drop-d', '#b58cf0'),
    }


# --- forest at night ---------------------------------------------------------------------------------------------
nature.LEAVES.update({'night': ('#1b5566', '#2f8488', '#5fbfa8', '#a8f0d0', 'round', 21), 'dusk': ('#3c3c88', '#665cc0', '#9c90e4', '#d4c8ff', 'round', 22)})
dash.CORES.update({'night': ('#184a5a', '#2b7478'), 'dusk': ('#34347a', '#5a50ac')})
SHROOM = {'teal': ('#1fc8c0', '#3df0dc'), 'violet': ('#8a5cf0', '#b48cff'), 'rose': ('#f05c9c', '#ff8cc0')}


def shroom(name, places, tone, tris=520):
    """Mushrooms that shine from within."""
    a, b = SHROOM[tone]
    caps, stems, dots = [], [], []
    rng = np.random.default_rng(len(name))
    for x, y, h, r in places:
        stems.append((tube([(x, y, -0.1), (x + 0.05 * h, y, h * 0.5), (x, y, h)], [r * 0.32, r * 0.20, r * 0.24], 6), 0.01))
        caps.append((egg((x, y, h), (r, r, r * 0.70)), 0))
        for _ in range(7):
            t, e = rng.uniform(0, 6.28), rng.uniform(0.3, 1.3)
            dots.append((ball((x + np.cos(t) * np.cos(e) * r, y + np.sin(t) * np.cos(e) * r, h + np.sin(e) * r * 0.70), r * rng.uniform(0.08, 0.15)), 0))
    f = field(*caps, step=max(p[3] for p in places) / 13, cut=[(egg((x, y, h - r * 0.55), (r * 0.96, r * 0.96, r * 0.62)), 0.02) for x, y, h, r in places])
    gills = field(*[(egg((x, y, h - r * 0.03), (r * 0.82, r * 0.82, r * 0.10)), 0) for x, y, h, r in places], step=max(p[3] for p in places) / 11)
    cap_mat = st.bpy.data.materials.get(f'cap{tone}') or st.material(f'cap{tone}', roughness=0.35, glow=a, glow_strength=0.35)
    return [solid(f'{name}_cap', f, (a, b), tris, cap_mat), solid(f'{name}_stem', field(*stems, step=0.035), ('#5a6fb0', '#d8e8ff'), tris // 2), solid(f'{name}_gills', gills, '#ffffff', tris // 3, glow(f'glowGill{tone}', b, 2.0)), solid(f'{name}_dots', field(*dots, step=0.03), '#ffffff', tris // 2, glow('glowDots', '#d8fff4', 1.5))]


def mushling(name):
    f = field(egg((0, 0, 0.52), (0.50, 0.46, 0.60)), step=0.024)
    cap = field(egg((0, 0, 1.06), (0.82, 0.80, 0.56)), step=0.03, cut=[(egg((0, 0, 0.66), (0.80, 0.78, 0.44)), 0.03)])
    dots = field(*[(egg((np.cos(t) * np.cos(e) * 0.80, np.sin(t) * np.cos(e) * 0.78, 1.06 + np.sin(e) * 0.55), (0.12, 0.12, 0.10)), 0) for t, e in ((-1.57, 0.55), (-0.6, 0.35), (-2.5, 0.4), (-1.1, 1.0), (-2.2, 1.05), (0.5, 0.6), (2.4, 0.6), (1.5, 0.5))], step=0.02)
    band = st.sculpted(f'{name}_band', field(ring((0, 0, 0.20), 0.45, 0.075)), warning(), 320, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], np.arctan2(v[:, 1], v[:, 0]) / np.pi * 3], 1))
    feet = field(*[egg((s * 0.24, -0.16, 0.04), (0.20, 0.26, 0.12)) for s in (-1, 1)], step=0.026)
    return [solid(f'{name}_body', f, ('#8fa0d8', '#eef4ff'), 520), solid(f'{name}_cap', cap, ('#6a3fd0', '#a87cff'), 620, st.bpy.data.materials.get('capviolet') or st.material('capviolet', roughness=0.35, glow='#8a5cf0', glow_strength=0.35)), solid(f'{name}_dots', dots, '#ffffff', 360, glow('glowDots', '#d8fff4', 1.5)), band, solid(f'{name}_feet', feet, '#6f7fc4', 160), *smile(name, f, (0, 0, 0.56), 0.34)]


def night():
    log = wood('log_wood', [(-2.0, 0, 0.26), (-0.4, 0.03, 0.29), (2.0, 0, 0.26)], [0.26, 0.24, 0.27], 800, ('#3f4a86', '#9a92cc'), palebark())
    moss = solid('log_moss', field(tube([(-1.6, 0.04, 0.42), (-0.3, 0.02, 0.46), (1.7, 0.02, 0.42)], [0.12, 0.15, 0.10], 8), bumps=lambda p: 0.02 * noise(p, 16, 3)), ('#1f6a63', '#5fc09a'), 420, toy('straw', 0.95))
    arch = wood('bar_wood', [(-2.0, 0, 1.40), (-0.7, 0, 1.30), (0.6, 0, 1.34), (2.0, 0, 1.42)], [0.16, 0.12, 0.11, 0.15], 620, ('#3f4a86', '#9a92cc'), palebark())
    legs = [st.sculpted(f'bar_leg{s}', field(tube([(s * 2.25, 0, -0.2), (s * 2.12, 0, 0.6), (s * 2.02, 0, 1.45), (s * 2.2, 0, 1.9)], [0.24, 0.17, 0.16, 0.05], 8), step=0.04), palebark(), 260, painted(-0.2, 1.9, '#3f4a86', '#9a92cc'), lambda v: np.stack([np.arctan2(v[:, 1], v[:, 0] - np.sign(v[:, 0]) * 2.1) / np.pi, v[:, 2] / 1.1], 1)) for s in (-1, 1)]
    bells = [x for i, x in enumerate(np.linspace(-1.5, 1.5, 8))]
    vines = solid('bar_vines', field(*[cone((x, -0.05, 1.3), (x, -0.05, 1.02 - 0.05 * (i % 3)), 0.018, 0.018) for i, x in enumerate(bells)], step=0.02), '#3f9088', 160)
    lights = solid('bar_bells', field(*[egg((x, -0.05, 0.98 - 0.05 * (i % 3)), (0.075, 0.075, 0.10)) for i, x in enumerate(bells)], step=0.02), '#ffffff', 420, glow('glowBell', '#ffe08a', 2.4))
    stump = field(tube([(0, 0, -0.1), (0, 0, 0.95)], [1.0, 0.84], 3), *[(tube([(np.cos(a) * 0.7, np.sin(a) * 0.55, 0.5), (np.cos(a) * 1.05, np.sin(a) * 0.75, 0.16), (np.cos(a) * 1.32, np.sin(a) * 0.9, -0.05)], [0.24, 0.17, 0.05], 6), 0.14) for a in np.arange(7) * 0.9 + 0.2], step=0.04,
                  cut=[(box((0, 0, 1.5), (3, 3, 0.62), 0.02, (6, 3, 0)), 0.03)], bumps=lambda p: 0.025 * np.sin(np.arctan2(p[:, 1], p[:, 0]) * 17) * (p[:, 2] < 0.84))
    def rings(v):
        top = (stump.normals(v)[:, 2:] > 0.75) & (v[:, 2:] > 0.6)
        return np.where(top, C('#e8d0f0') * (0.8 + 0.2 * np.sin(np.hypot(v[:, 0], v[:, 1]) * 42))[:, None], painted(-0.1, 0.9, '#3f4a86', '#9a92cc')(v))
    fern = lambda name, a, b: [fronds(name, (0, 0, 0.02), 9, 0.8, 0.16, (a, b), 3, 0.9, 1.1)]
    glowflower = [flat('glowflower_petals', [p for i in range(5) for p in (V(0, 0, 0.42), V(np.cos(i * 1.257 - 0.4) * 0.13, np.sin(i * 1.257 - 0.4) * 0.13, 0.50), V(np.cos(i * 1.257) * 0.20, np.sin(i * 1.257) * 0.20, 0.46), V(np.cos(i * 1.257 + 0.4) * 0.13, np.sin(i * 1.257 + 0.4) * 0.13, 0.50))],
                       [t for i in range(5) for t in ((i * 4, i * 4 + 1, i * 4 + 2), (i * 4, i * 4 + 2, i * 4 + 3))], [C('#9fd8ff') * k for i in range(5) for k in (0.6, 1, 1.2, 1)], [V(0, -0.4, 1)] * 20), solid('glowflower_core', field(ball((0, 0, 0.45), 0.05)), '#ffffff', 60, glow('glowBell', '#ffe08a', 2.4)), solid('glowflower_stem', field(cone((0, 0, -0.05), (0, 0, 0.42), 0.02, 0.015)), '#2f7f78', 40)]
    out = {
        'log': [log, moss, *cuffs('log', (-1.25, 0.75), 0.27, 0.30), *shroom('log_shroom', [(-0.35, -0.12, 0.62, 0.15), (-0.08, -0.16, 0.55, 0.10), (1.4, -0.1, 0.60, 0.13)], 'teal', 260)],
        'bar': [arch, *legs, vines, lights, *cuffs('bar', (-1.0, 1.0), 1.32, 0.17)], 'bonker': mushling('bonker'),
        'cart': [tube_uv(st.sculpted('cart_stump', stump, palebark(), 1100, rings), 1.0), *shroom('cart_shroom', [(-0.75, -0.62, 0.52, 0.26), (-0.40, -0.78, 0.34, 0.17), (0.72, -0.6, 0.60, 0.28), (0.98, -0.72, 0.36, 0.16)], 'rose', 420)],
        'shroom-a': shroom('shroom-a', [(0, 0, 2.3, 0.95), (0.95, -0.3, 1.2, 0.48), (-0.75, -0.4, 0.8, 0.36)], 'teal'), 'shroom-b': shroom('shroom-b', [(0, 0, 1.7, 0.75), (-0.8, -0.2, 1.05, 0.42)], 'violet'),
        'shroom-c': shroom('shroom-c', [(0, 0, 0.42, 0.20), (0.26, -0.1, 0.27, 0.13), (-0.2, -0.12, 0.2, 0.10)], 'rose', 260), 'fern': fern('fern', '#1f5a6a', '#6fd0b8'), 'glowflower': glowflower, 'lamp': lamp('lamp', '#ffd27a', '#5a4f94'),
    }
    for key, args in {'tree-a': (5, 'night', 5.0, 2), 'tree-b': (6, 'dusk', 4.2)}.items():
        out[key], out[f'{key}-far'] = puff(key, *args), puff(f'{key}-far', *args, far=True)
    return out


# --- crystal mine ------------------------------------------------------------------------------------------------
def mole(name):
    f = field(egg((0, 0, 0.72), (0.56, 0.50, 0.72)), step=0.026, bumps=lambda p: 0.006 * noise(p, 26, 3))
    snout = field(egg((0, -0.52, 0.74), (0.20, 0.17, 0.14)), step=0.018)
    nose = field(egg((0, -0.68, 0.80), (0.09, 0.07, 0.075)), step=0.01)
    paws = field(*[s for q in (-1, 1) for s in ((egg((q * 0.52, -0.38, 0.52), (0.17, 0.10, 0.20)), 0.03), *[(cone((q * 0.52 + d, -0.44, 0.40), (q * 0.52 + d * 1.4, -0.48, 0.26), 0.045, 0.02), 0.02) for d in (-0.09, 0, 0.09)])], step=0.018)
    helmet = field(egg((0, 0.05, 1.27), (0.50, 0.48, 0.36)), (disc((0, 0.02, 1.25), 0.59, 0.035, 0.03), 0.04), step=0.026, cut=[(box((0, 0, 0.97), (1, 1, 0.25), 0.02), 0.02)])
    light = field(disc((0, -0.44, 1.42), 0.12, 0.06, 0.02, (78, 0, 0)), step=0.016)
    heap = field(egg((0, 0, 0.0), (0.92, 0.80, 0.30)), step=0.035, bumps=lambda p: 0.05 * noise(p, 9, 7))
    band = st.sculpted(f'{name}_band', field(ring((0, 0.05, 1.30), 0.485, 0.045)), warning(), 260, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], np.arctan2(v[:, 1], v[:, 0]) / np.pi * 3], 1))
    face = [o for o in smile(name, f, (0, 0, 0.84), 0.36) if 'grin' not in o.name]
    return [solid(f'{name}_body', f, ('#4a3a6a', '#8f78b8'), 700), solid(f'{name}_snout', snout, '#ffc0b0', 200), solid(f'{name}_nose', nose, '#ff6a8a', 90, shiny()), solid(f'{name}_paws', paws, '#ffb8a8', 420), solid(f'{name}_helmet', helmet, YELLOW, 420, shiny()), solid(f'{name}_lamp', light, '#ffffff', 90, glow('glowLamp', '#ffe08a', 3.2)), band, rocky(f'{name}_heap', heap, 320, 'caverock', 1.2), *face]


GEMS = ['#58e0f0', '#a87cff', '#ff7ac0', '#6f9cff']


def tub(name, x=1.15, y=0.62):
    f = field((lambda p: np.maximum(np.maximum(np.abs(p[..., 0]) - x - 0.22 * (p[..., 2] - 0.9), np.abs(p[..., 1]) - y - 0.20 * (p[..., 2] - 0.9)), np.abs(p[..., 2] - 0.72) - 0.42) * 0.95, V(-x - 0.2, -y - 0.2, 0.25), V(x + 0.2, y + 0.2, 1.2)), (box((0, 0, 1.12), (x + 0.10, y + 0.10, 0.06), 0.03), 0.02), step=0.036,
              cut=[(box((0, 0, 1.12), (x - 0.06, y - 0.06, 0.30), 0.03), 0.01)])
    wheels = field(*[s for a in (-x * 0.62, x * 0.62) for b in (-y * 0.8, y * 0.8) for s in (disc((a, b, 0.24), 0.24, 0.05, 0.02, (90, 0, 0)), disc((a, b * 1.08, 0.24), 0.09, 0.07, 0.02, (90, 0, 0)))], step=0.026)
    return [solid(f'{name}_tub', f, ('#4a5a9c', '#8fa8e0'), 520, toy('steel', 0.42)), solid(f'{name}_wheels', wheels, '#e8a03c', 420, toy('steel', 0.42)), *cuffs_flat(name, x, y)]


def cuffs_flat(name, x, y):
    f = field(box((0, -y - 0.03, 0.72), (x * 0.9, 0.03, 0.10), 0.02, (4, 0, 0)), step=0.026)
    return [st.sculpted(f'{name}_stripe', f, warning(), 60, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], v[:, 0] / 0.5 + v[:, 2] * 1.4], 1))]


def frame(name, x=3.1, high=4.0):
    craft.rng = np.random.default_rng(4)
    m = Mesh()
    for s in (-1, 1):
        m.timber((s * x, 0, -0.3), (s * (x - 0.35), 0, high), 0.42, 0.38, '#b98a66', pieces=3, wobble=0.02)
        m.timber((s * (x - 0.28), -0.02, high - 1.1), (s * (x - 1.25), -0.02, high - 0.05), 0.22, 0.20, '#a87a58', pieces=1)
    m.timber((-x - 0.1, 0, high + 0.1), (x + 0.1, 0, high + 0.1), 0.44, 0.40, '#c4966e', (0, -1, 0), pieces=4, wobble=0.02)
    light = field(egg((0, -0.1, high - 0.55), (0.13, 0.13, 0.17)), step=0.022)
    cage = field(cone((0, -0.1, high - 0.1), (0, -0.1, high - 0.4), 0.02, 0.02), cone((0, -0.1, high - 0.42), (0, -0.1, high - 0.32), 0.17, 0.03), disc((0, -0.1, high - 0.74), 0.14, 0.025, 0.01), step=0.02)
    return [m.build(f'{name}_wood', craft.surface('oak')), solid(f'{name}_light', light, '#ffffff', 90, glow('glowLamp', '#ffc25a', 3.2)), solid(f'{name}_cage', cage, '#4a4470', 160)]


def spike(name, seed, h, r, down=False):
    s = -1 if down else 1
    f = field(cone((0, 0, -0.3 * s), (r * 0.15, 0, h * s), r, r * 0.12), (cone((r * 0.9, 0.1, -0.3 * s), (r * 0.95, 0.1, h * 0.55 * s), r * 0.6, r * 0.10), 0.1), (cone((-r * 0.8, -0.15, -0.3 * s), (-r * 0.8, -0.15, h * 0.4 * s), r * 0.55, r * 0.10), 0.1), step=h / 34, bumps=lambda p: 0.04 * noise(p, 5, seed) + 0.03 * np.sin(p[:, 2] * 8))
    return [rocky(name, f, 360, 'caverock', 1.6)]


def mine():
    m = Mesh()
    for i, (y, z) in enumerate(((-0.14, 0.17), (0.18, 0.17), (0.02, 0.44))):
        m.timber((-2.05, y, z), (2.05, y, z), 0.30, 0.28, '#c4966e', pieces=3, wobble=0.01)
    walls = {}
    rng = np.random.default_rng(8)
    for k in range(6):
        x0 = -2.15 + k * 0.86
        places = [(x0 + rng.uniform(-0.12, 0.12) + i * 0.30 - 0.3, rng.uniform(-0.18, 0.22), rng.uniform(1.5, 2.35) * (1 - 0.18 * (i % 2)), (rng.uniform(-0.22, 0.22), rng.uniform(-0.15, 0.1), 1)) for i in range(4)] + [(x0 + rng.uniform(-0.3, 0.3), -0.35, rng.uniform(0.6, 0.95), (rng.uniform(-0.5, 0.5), -0.35, 1))]
        walls[f'wall-{k}'] = [crystal(f'wall-{k}', k, 5, [GEMS[k % 4], GEMS[(k + 1) % 4], '#d8f4ff'], places=places)]
    rail = Mesh()
    for i in range(6):
        rail.timber((-0.62, -1.75 + i * 0.7, 0.03), (0.62, -1.75 + i * 0.7, 0.03), 0.24, 0.10, '#8f6a58', (0, 0, 1), pieces=1)
    iron = field(*[box((s * 0.42, 0, 0.13), (0.035, 2.1, 0.05), 0.01) for s in (-1, 1)], step=0.05)
    return {
        'log': [m.build('log_wood', craft.surface('oak')), *cuffs('log', (-1.2, 1.2), 0.30, 0.36, 0.02)],
        'bar': [o for o in frame('bar', 2.35, 1.42) if 'light' not in o.name and 'cage' not in o.name] + cuffs('bar', (-1.0, 1.0), 1.52, 0.27) + [solid('bar_lights', field(*[egg((x, -0.05, 1.10), (0.07, 0.07, 0.09)) for x in np.linspace(-1.3, 1.3, 7)], step=0.018), '#ffffff', 280, glow('glowLamp', '#ffc25a', 3.2)), solid('bar_wire', field(tube([(-1.5, -0.05, 1.22), (0, -0.05, 1.17), (1.5, -0.05, 1.22)], [0.018] * 3)), '#4a4470', 80)],
        'bonker': mole('bonker'), 'cart': [*tub('cart'), move(crystal('cart_gems', 6, 9, GEMS, 1.0, places=[(x, y, h, (x * 0.3, y * 0.3 - 0.1, 1)) for x, y, h in ((-0.75, 0, 0.7), (-0.4, 0.15, 0.95), (-0.05, -0.1, 0.8), (0.3, 0.1, 1.05), (0.7, 0, 0.75), (-0.6, -0.2, 0.5), (0.15, -0.25, 0.5), (0.55, -0.2, 0.55), (0.9, 0.1, 0.5))]), 0, 0, 0.78)], **walls,
        'gem-a': [crystal('gem-a', 1, 7, ['#58e0f0', '#8ff0ff', '#6f9cff'], 1.5)], 'gem-b': [crystal('gem-b', 2, 6, ['#a87cff', '#d0a8ff', '#ff7ac0'], 1.2)], 'gem-c': [crystal('gem-c', 5, 5, ['#ff7ac0', '#ffb0dc'], 0.7)],
        'gem-top': [crystal('gem-top', 3, 6, ['#58e0f0', '#a87cff', '#8ff0ff'], 1.4, down=True)], 'frame': frame('frame'), 'spike-a': spike('spike-a', 2, 2.0, 0.55), 'spike-top': spike('spike-top', 5, 1.9, 0.5, True),
        'rail': [rail.build('rail_wood', craft.surface('oak')), solid('rail_iron', iron, '#a8b4e0', 80, toy('steel', 0.42))], 'tub': tub('tub', 0.62, 0.46), 'stone-a': boulder('stone-a', 3, 'caverock', (0.9, 0.7, 0.6), 340), 'lamp': lamp('lamp', '#ffc25a', '#5a4f94'),
    }


# --- canyon ------------------------------------------------------------------------------------------------------
STRATA = ['#b2482c', '#e08a4c', '#c9603a', '#f2b878', '#d9743f', '#b85234', '#eda060']


def strata(v, step=0.55, seed=0):
    k = (v[:, 2] + 0.10 * noise(v, 1.4, seed)) / step
    a = np.array([C(c) for c in STRATA])
    return a[np.floor(k).astype(int) % len(a)] * (0.86 + 0.28 * (k % 1))[:, None]


def mesa(name, seed, r, high, far=False):
    """A table mountain in layers."""
    rng = np.random.default_rng(seed)
    turn = rng.uniform(0, 6, 4)
    steps = np.sort(rng.uniform(0.15, 0.95, 5)) * high
    def shape(p):
        a = np.arctan2(p[..., 1], p[..., 0])
        z = p[..., 2]
        edge = r * (1 + 0.13 * np.sin(a * 2 + turn[0]) + 0.08 * np.sin(a * 5 + turn[1]) + 0.05 * np.sin(a * 9 + turn[2]))
        for s in steps:
            edge = edge - r * 0.055 * (z > s) - r * 0.03 * np.clip((z - s + 0.4) / 0.4, 0, 1)
        return np.maximum((np.hypot(p[..., 0], p[..., 1]) - edge * (1.16 - 0.16 * np.clip(z / high, 0, 1))) * 0.7, z - high)
    f = Field((-r * 1.6, -r * 1.6, -0.6), (r * 1.6, r * 1.6, high + 0.4), max(r * 3.2, high) / 58)
    f.add((shape, V(-r * 1.5, -r * 1.5, -0.6), V(r * 1.5, r * 1.5, high)))
    f.displace(lambda p: 0.03 * r * noise(p, 5 / r, seed))
    return [rocky(name, f, 260 if far else 760, 'redrock', 3.2, lambda v: strata(v, 0.7, seed) ** 0.45)]


def cactus(name, h=1.9, arms=((-1, 0.55, 0.75), (1, 0.8, 0.55)), face=False, far=False):
    ribs = lambda p: 0.022 * np.abs(np.cos(np.arctan2(p[:, 1], p[:, 0]) * 5))
    r = 0.36 if face else 0.24
    shapes = [cone((0, 0, -0.1), (0, 0, h - r), r * 1.05, r)]
    for s, z, up in arms:
        shapes += [(tube([(0, 0, z), (s * (r + 0.26), 0, z), (s * (r + 0.34), 0, z + 0.18), (s * (r + 0.34), 0, z + up)], [r * 0.52, r * 0.52, r * 0.52, r * 0.48], 6), 0.05)]
    f = field(*shapes, step=h / 60, bumps=ribs)
    flower = field(*[(egg((np.cos(a) * 0.11, np.sin(a) * 0.11, h + 0.02), (0.11, 0.07, 0.05), (0, 0, np.degrees(a))), 0.01) for a in np.arange(6) * 1.047], step=0.016)
    out = [solid(f'{name}_body', f, ('#2f7a55', '#8fd06a'), 180 if far else 640), solid(f'{name}_flower', flower, '#ff6a9c', 60 if far else 220)]
    if face:
        out += [st.sculpted(f'{name}_band', field(ring((0, 0, 0.26), r * 1.04, 0.075)), warning(), 300, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], np.arctan2(v[:, 1], v[:, 0]) / np.pi * 3], 1)), *smile(name, f, (0, 0, 1.12), 0.34)]
    return out


def pots(name):
    out = []
    def pattern(seq):
        return lambda i, j: seq[j % len(seq)] if j % 3 != 1 else (seq[j % len(seq)] if i % 2 else '#fff0d2')
    for k, (x, y, s, seq) in enumerate(((-0.72, 0, 1.0, ['#d9643a', '#3aa8a0', '#ffc05a']), (0.12, 0.12, 1.22, ['#3aa8a0', '#d9643a', '#ffd792']), (0.88, 0, 0.88, ['#ffb03e', '#b8452c', '#5cc0b0']))):
        p = [(0.24, 0), (0.42, 0.18), (0.52, 0.42), (0.52, 0.62), (0.44, 0.82), (0.28, 0.98), (0.24, 1.08), (0.33, 1.18), (0.30, 1.20), (0.20, 1.08), (0.05, 1.0)]
        out.append(move(lathe(f'{name}_pot{k}', p, 20, pattern(seq), toy('clay', 0.6)), x, y, 0, s))
    return out


def roller(name):
    """The boulder that chases you. It is not angry, it only wants to play."""
    f = field(ball((0, 0, 0), 1.5), step=0.055, bumps=lambda p: 0.10 * noise(p, 1.9, 3) + 0.03 * noise(p, 7, 5))
    for d in np.random.default_rng(5).normal(size=(9, 3)):
        d = (d / np.linalg.norm(d)).astype(np.float32)
        f.cut((lambda p, d=d: 1.40 - p @ d, V(-2, -2, -2), V(2, 2, 2)), 0.08)
    return [rocky(f'{name}_rock', f, 1100, 'redrock', 1.8), *smile(name, f, (0, 0, 0.05), 0.78)]


def arch(name):
    f = field(tube([(-4.9, 0, -0.5), (-4.4, 0, 2.6), (-2.9, 0, 4.9), (0, 0, 5.7), (2.9, 0, 4.9), (4.5, 0, 2.6), (5.0, 0, -0.5)], [1.35, 1.1, 0.95, 0.85, 0.95, 1.15, 1.4], 7), step=0.16, bumps=lambda p: 0.14 * noise(p, 1.6, 2) + 0.07 * np.sin(p[:, 2] * 5.5 + noise(p, 1.2, 4)))
    return [rocky(name, f, 1300, 'redrock', 3.0, lambda v: strata(v, 0.7, 3) ** 0.45)]


def canyon():
    column = rocky('log_rock', field(tube([(-2.05, 0, 0.26), (0, 0, 0.29), (2.05, 0, 0.26)], [0.27, 0.25, 0.28], 9), step=0.034, bumps=lambda p: 0.02 * noise(p, 6, 2) + 0.012 * np.sin(p[:, 0] * 16)), 700, 'redrock', 1.2)
    pillars = [rocky(f'bar_pillar{s}', field(*[(box((s * (2.2 + 0.04 * np.sin(i * 4)), 0, 0.1 + i * 0.36), (0.36 - 0.015 * i, 0.34, 0.19), 0.06, (0, 0, i * 23)), 0.02) for i in range(5)], step=0.04), 380, 'redrock', 1.4) for s in (-1, 1)]
    bird = field(egg((0.55, 0, 1.72), (0.16, 0.22, 0.17)), (ball((0.55, -0.18, 1.92), 0.12), 0.05), (cone((0.55, 0.2, 1.72), (0.55, 0.44, 1.80), 0.08, 0.03), 0.04), step=0.018)
    beak = field(cone((0.55, -0.29, 1.91), (0.55, -0.40, 1.88), 0.045, 0.012), step=0.01)
    eyes = field(*[ball((0.55 + s * 0.055, -0.275, 1.95), 0.022) for s in (-1, 1)], step=0.006)
    weed = field(*[ring((0, 0, 0.42), 0.36 + 0.02 * (i % 3), 0.022, (i * 37, i * 53, 0)) for i in range(11)], step=0.026)
    return {
        'log': [column, *cuffs('log', (-1.05, 1.05), 0.275, 0.32)],
        'bar': [*pillars, wood('bar_wood', [(-2.2, 0, 1.40), (0, 0, 1.33), (2.2, 0, 1.40)], [0.14, 0.12, 0.14], 480, ('#b98a80', '#ffe2c0')), flags('bar_flags', -1.7, 1.7, 1.24, ['#3aa8a0', '#ffc05a', '#d9643a', '#fff0d2'], 9, size=0.18), solid('bar_bird', bird, ('#3a6fb0', '#7fc0f0'), 320), solid('bar_beak', beak, '#ffb03e', 60), solid('bar_eyes', eyes, '#2a2140', 60, shiny()), *cuffs('bar', (-1.15, 1.15), 1.35, 0.17)],
        'bonker': cactus('bonker', 1.95, ((-1, 0.72, 0.5), (1, 0.85, 0.6)), True), 'cart': pots('cart'), 'boulder': roller('boulder'), 'arch': arch('arch'),
        'mesa-a': mesa('mesa-a', 1, 2.6, 6.5), 'mesa-a-far': mesa('mesa-a-far', 1, 2.6, 6.5, True), 'mesa-b': mesa('mesa-b', 2, 1.7, 3.6), 'mesa-b-far': mesa('mesa-b-far', 2, 1.7, 3.6, True), 'mesa-c': mesa('mesa-c', 5, 4.6, 9.5), 'mesa-c-far': mesa('mesa-c-far', 5, 4.6, 9.5, True),
        'cactus-a': cactus('cactus-a', 2.6, ((-1, 0.9, 0.9), (1, 1.3, 0.7))), 'cactus-a-far': cactus('cactus-a-far', 2.6, ((-1, 0.9, 0.9), (1, 1.3, 0.7)), far=True), 'cactus-b': cactus('cactus-b', 1.4, ((1, 0.6, 0.5),)),
        'weed': [solid('weed', weed, '#d9a25a', 620)], 'stone-a': boulder('stone-a', 6, 'redrock', (0.8, 0.6, 0.5), 320, lambda v: strata(v, 0.22, 2) ** 0.45), 'grass': [fronds('grass', (0, 0, 0), 11, 0.55, 0.05, ('#a88a3c', '#f2d67a'), 4, 0.5, 1.6)],
    }


# --- roofs -------------------------------------------------------------------------------------------------------
def tilemat():
    return st.bpy.data.materials.get('rooftile') or st.material('rooftile', image=craft.TEX / 'rooftile.png', normal=craft.TEX / 'rooftile_n.png', roughness=0.8)


def quadmesh(name, quads, mat):
    """`quads` = (four corners, colour, texture size). Flat shaded, texture runs along the first edge."""
    m = Mesh()
    for corners, colour, size in quads:
        p = np.array(corners, np.float32)
        along = p[1] - p[0]
        a = along / np.linalg.norm(along)
        n = np.cross(p[1] - p[0], p[-1] - p[0])
        b = np.cross(n / np.linalg.norm(n), a)
        uv = np.stack([(p - p[0]) @ a, (p - p[0]) @ b], 1) / size
        m.patch(p, [tuple(range(len(p)))], uv, C(colour))
    return m.build(name, mat)


def town(name, wall, w=3.0, d=3.2, h=5.0, top=1.9, roof='#ffffff', far=False, seed=1):
    """A narrow town house. Its origin is at the ridge of the roof, because we run up there."""
    rng = np.random.default_rng(seed)
    x, y, e = w / 2, d / 2, 0.28
    z1, z0 = -top, -top - h
    q = [([(-x, -y, z0), (x, -y, z0), (x, -y, z1), (0, -y, 0), (-x, -y, z1)], wall, 3.0), ([(x, y, z0), (-x, y, z0), (-x, y, z1), (0, y, 0), (x, y, z1)], wall, 3.0),
         ([(x, -y, z0), (x, y, z0), (x, y, z1), (x, -y, z1)], wall, 3.0), ([(-x, y, z0), (-x, -y, z0), (-x, -y, z1), (-x, y, z1)], wall, 3.0)]
    k = top / x
    r = []
    for s in (-1, 1):
        a, b = (-y - e, y + e) if s > 0 else (y + e, -y - e)
        low = (x + e) * s
        r.append(([(low, a, -top - k * e + 0.10), (low, b, -top - k * e + 0.10), (0, b, 0.12), (0, a, 0.12)], roof, 2.2))
        r.append(([(low, b, -top - k * e - 0.02), (low, a, -top - k * e - 0.02), (0, a, -0.02), (0, b, -0.02)], '#8a4a4c', 2.2))
        for yy, t in ((a, 1), (b, -1)):
            face = [(low, yy, -top - k * e - 0.02), (low, yy, -top - k * e + 0.10), (0, yy, 0.12), (0, yy, -0.02)]
            r.append((face if s * t * (1 if s > 0 else 1) > 0 else face[::-1], '#c46a50', 2.2))
    out = [quadmesh(f'{name}_walls', q, dash.limewash()), quadmesh(f'{name}_roof', r, tilemat())]
    if far:
        return out
    panes, frames = [], []
    def window(xx, zz, a, b, front):
        for out_, k, dest, tone in ((0.03, 1.0, frames, '#fff3e4'), (0.05, 0.76, panes, '#ffffff')):
            yy = (y + out_) * (-1 if front else 1)
            c = [(xx - a * k, yy, zz - b * k), (xx + a * k, yy, zz - b * k), (xx + a * k, yy, zz + b * k * 0.7), (xx, yy, zz + b * k * 1.05), (xx - a * k, yy, zz + b * k * 0.7)]
            dest.append((c if front else c[::-1], tone, 1.0))
    for zz in np.arange(z1 - 0.7, z0 + 0.5, -1.5):
        for xx in (-x * 0.45, x * 0.45):
            window(xx, zz, 0.36, 0.50, True), window(xx, zz, 0.36, 0.50, False)
    window(0, -top * 0.62, 0.28, 0.34, True)
    out += [quadmesh(f'{name}_frames', frames, whitewood()), quadmesh(f'{name}_panes', panes, glow('glowWindow', '#ffc25a', 1.6))]
    side = rng.choice([-1, 1])
    ch = field(box((side * x * 0.5, y * 0.3, -0.2), (0.24, 0.24, 0.85), 0.03), box((side * x * 0.5, y * 0.3, 0.62), (0.30, 0.30, 0.07), 0.03), disc((side * x * 0.5, y * 0.3, 0.78), 0.13, 0.14, 0.02), step=0.05)
    out.append(solid(f'{name}_chimney', ch, '#c46a50', 220))
    return out


def cat(name):
    f = field(egg((0, 0.06, 0.52), (0.52, 0.48, 0.58)), (egg((0, -0.10, 1.20), (0.44, 0.38, 0.37)), 0.08), *[(cone((s * 0.26, -0.08, 1.42), (s * 0.36, -0.06, 1.72), 0.15, 0.03), 0.04) for s in (-1, 1)], *[(egg((s * 0.24, -0.40, 0.10), (0.15, 0.20, 0.11)), 0.03) for s in (-1, 1)],
              (tube([(0.35, 0.35, 0.12), (0.75, 0.25, 0.12), (0.98, -0.05, 0.22), (0.90, -0.12, 0.50)], [0.12, 0.12, 0.11, 0.09], 7), 0.05), step=0.026)
    def fur(v):
        base = np.where((v[:, 1:2] < -0.12) & (np.abs(v[:, :1]) < 0.26) & (v[:, 2:] < 0.86), C('#fff3dc'), C('#ff9f4a'))
        stripe = (np.sin(v[:, 2:] * 21 + np.abs(v[:, :1]) * 5) > 0.45) & (np.abs(v[:, :1]) + v[:, 1:2] > 0.12)
        return np.where(stripe, C('#e8702c'), base) * (0.78 + 0.22 * np.clip(v[:, 2:] / 1.5, 0, 1))
    collar = st.sculpted(f'{name}_collar', field(ring((0, -0.04, 0.88), 0.35, 0.06)), warning(), 280, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], np.arctan2(v[:, 1], v[:, 0]) / np.pi * 3], 1))
    bell = solid(f'{name}_bell', field(ball((0, -0.42, 0.80), 0.09)), YELLOW, 90, shiny())
    whiskers = solid(f'{name}_whiskers', field(*[cone((s * 0.18, -0.46, 1.10 + d), (s * 0.58, -0.44, 1.12 + d * 3), 0.010, 0.006) for s in (-1, 1) for d in (-0.03, 0.03)], step=0.008), '#ffffff', 160)
    nose = solid(f'{name}_nose', field(egg((0, -0.49, 1.16), (0.055, 0.04, 0.04)), step=0.007), '#ff6a8a', 60, shiny())
    return [st.sculpted(f'{name}_body', f, toy(), 1300, fur), collar, bell, whiskers, nose, *smile(name, f, (0, 0, 1.13), 0.33)]


def bricks(name, shape, tris, colour=('#a84f42', '#e08a62')):
    def draw(d, k):
        d.rectangle([0, 0, k, k], fill='#f2c8a0')
        rng = np.random.default_rng(2)
        for row in range(8):
            for i in range(-1, 5):
                x0 = (i + 0.5 * (row % 2)) * k / 4
                t = rng.uniform(0.86, 1.12) if 0 <= i < 3 else 1.0
                d.rounded_rectangle([x0 + k * 0.012, row * k / 8 + k * 0.010, x0 + k * 0.238, (row + 1) * k / 8 - k * 0.010], k * 0.012, fill=tuple(int(min(255, c * t)) for c in (214, 108, 82)))
    f = field(*shape, step=0.032)
    return box_uv(st.sculpted(name, f, picture('bricks', draw, 256, roughness=0.85), tris, painted(0, 1.2, '#b8a0b8')), 1.1)


def laundry(name):
    v, f, c, n = [], [], [], []
    def cloth(points, colour):
        k = len(v)
        v.extend(points), n.extend([V(0, -1, 0.1)] * len(points))
        c.extend([C(colour) * s for s in np.linspace(1.05, 0.82, len(points))])
        f.extend([(k, k + i, k + i + 1) for i in range(1, len(points) - 1)])
    z = 1.36
    for x, colour in ((-1.35, '#4db8e8'), (0.62, '#ff7a5a')):  # shirts
        cloth([V(x - 0.2, -0.05, z), V(x + 0.2, -0.05, z), V(x + 0.42, -0.06, z - 0.16), V(x + 0.32, -0.08, z - 0.28), V(x + 0.20, -0.10, z - 0.19), V(x + 0.20, -0.12, z - 0.52), V(x - 0.20, -0.12, z - 0.52), V(x - 0.20, -0.10, z - 0.19), V(x - 0.32, -0.08, z - 0.28), V(x - 0.42, -0.06, z - 0.16)], colour)
    cloth([V(-0.72, -0.05, z - 0.02), V(0.05, -0.05, z - 0.03), V(0.06, -0.13, z - 0.50), V(-0.33, -0.09, z - 0.47), V(-0.73, -0.13, z - 0.50)], '#ffffff')
    for x, colour in ((1.24, '#ffd23e'), (1.52, '#8fd14f')):  # socks
        cloth([V(x - 0.07, -0.05, z), V(x + 0.07, -0.05, z), V(x + 0.07, -0.09, z - 0.26), V(x + 0.20, -0.1, z - 0.34), V(x + 0.18, -0.1, z - 0.42), V(x - 0.05, -0.1, z - 0.40), V(x - 0.07, -0.09, z - 0.28)], colour)
    rope = solid(f'{name}_rope', field(tube([(-2.05, 0, 1.44), (0, -0.02, 1.36), (2.05, 0, 1.44)], [0.025] * 3), step=0.02), '#fff0d2', 160)
    pins = solid(f'{name}_pins', field(*[box((x, -0.05, z + 0.03), (0.022, 0.035, 0.075), 0.01) for x in (-1.52, -1.18, -0.68, 0.0, 0.45, 0.79, 1.24, 1.52)], step=0.014), '#ff5a36', 220)
    return [flat(f'{name}_cloth', v, f, c, n), rope, pins]


def tower(name):
    h = 7.0
    body = field(box((0, 0, h / 2 - 3), (1.35, 1.35, h / 2 + 3), 0.06), box((0, 0, h - 0.1), (1.55, 1.55, 0.14), 0.05), box((0, 0, h - 3.0), (1.48, 1.48, 0.10), 0.05), step=0.13)
    cap = lathe(f'{name}_cap', [(1.95, h), (1.35, h + 1.0), (0.8, h + 2.2), (0.3, h + 3.2), (0.04, h + 3.9)], 4, '#ffffff', tilemat())
    move(cap, turn=45)
    dial = [solid(f'{name}_dial{i}', field(disc((0, -1.40, 0), 0.82, 0.05, 0.02, (90, 0, 0)), step=0.05), '#fff6e0', 160, glow('glowWindow', '#ffc25a', 1.6)) for i in range(4)]
    ringf = [solid(f'{name}_rim{i}', field(ring((0, -1.42, 0), 0.86, 0.09, (90, 0, 0)), cone((0, -1.50, 0), (0, -1.50, 0.58), 0.045, 0.03), cone((0, -1.50, 0), (0.36, -1.50, 0.18), 0.05, 0.035), step=0.04), '#5a4a94', 320) for i in range(4)]
    for i in range(4):
        for o in (dial[i], ringf[i]):
            move(o, 0, 0, h - 1.45, turn=i * 90)
    vane = solid(f'{name}_vane', field(cone((0, 0, h + 3.8), (0, 0, h + 4.6), 0.04, 0.03), ball((0, 0, h + 4.6), 0.14), cone((-0.5, 0, h + 4.3), (0.5, 0, h + 4.3), 0.035, 0.035), step=0.04), YELLOW, 200, shiny())
    return [solid(f'{name}_body', body, ('#c9849a', '#ffe0c4'), 260, dash.limewash()), cap, *dial, *ringf, vane]


def roofs():
    wall = bricks('log_bricks', [box((0, 0, 0.18), (2.05, 0.24, 0.24), 0.02)], 900)
    lid = solid('log_lid', field(box((0, 0, 0.47), (2.12, 0.31, 0.06), 0.03), step=0.034), '#ffd9b0', 160)
    stack = bricks('cart_bricks', [box((0, 0.05, 0.62), (1.12, 0.46, 0.72), 0.03)], 1000)
    top = solid('cart_top', field(box((0, 0.05, 1.40), (1.24, 0.58, 0.08), 0.03), *[disc((x, 0.05, 1.66), 0.21, 0.22, 0.03) for x in (-0.7, 0, 0.7)], *[ring((x, 0.05, 1.86), 0.20, 0.045) for x in (-0.7, 0, 0.7)], step=0.034), '#ffb48a', 620)
    stripe = [st.sculpted('cart_stripe', field(box((0, -0.44, 0.95), (1.14, 0.03, 0.12), 0.02), step=0.026), warning(), 60, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], v[:, 0] / 0.5 + v[:, 2] * 1.4], 1))]
    dove = [solid('dove_body', field(egg((0, 0, 0.16), (0.10, 0.17, 0.11), (-14, 0, 0)), (ball((0, -0.14, 0.30), 0.075), 0.04), (cone((0, 0.12, 0.14), (0, 0.28, 0.13), 0.06, 0.03), 0.03), step=0.014), ('#7f8fc8', '#e8eeff'), 260), solid('dove_beak', field(cone((0, -0.21, 0.30), (0, -0.27, 0.28), 0.02, 0.006), *[cone((s * 0.04, 0, 0.08), (s * 0.04, -0.02, 0), 0.012, 0.012) for s in (-1, 1)], step=0.008), '#ff9a3c', 60)]
    pot = [solid('pot_clay', field(cone((0, 0, 0.05), (0, 0, 0.3), 0.16, 0.22), step=0.03), '#d9643a', 120), *nature.flowers('pot_flowers', 3, '#ff7aa8', count=9, height=0.4)]
    move(pot[1], 0, 0, 0.32, 1.3)
    aerial = [solid('aerial', field(cone((0, 0, -0.4), (0, 0, 1.9), 0.035, 0.028), *[cone((-w, 0, z), (w, 0, z), 0.02, 0.02) for w, z in ((0.5, 1.8), (0.38, 1.55), (0.26, 1.3))], step=0.026), '#8f86c0', 200)]
    colours = {'house-a': ('#ffd98a', 3.0, 3.2, 5.0, 1.9), 'house-b': ('#ff9f8a', 2.6, 3.0, 6.0, 2.1), 'house-c': ('#8fd0d8', 3.4, 3.4, 5.0, 1.7), 'house-d': ('#c9a8ec', 2.8, 3.6, 5.6, 2.0)}
    out = {
        'log': [wall, lid, *[st.sculpted(f'log_stripe{s}', field(box((s * 1.1, 0, 0.24), (0.17, 0.27, 0.24), 0.02), step=0.026), warning(), 90, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], v[:, 0] / 0.56 + 0.1], 1)) for s in (-1, 1)]],
        'bar': [*post_pair('bar', 2.1, 1.62), *laundry('bar')], 'bonker': cat('bonker'), 'cart': [stack, top, *stripe], 'tower': tower('tower'), 'dove': dove, 'pot': pot, 'aerial': aerial, 'lamp': lamp('lamp', '#ffc25a', '#5a4a94'),
    }
    for i, (key, args) in enumerate(colours.items()):
        out[key], out[f'{key}-far'] = town(key, *args, seed=i), town(f'{key}-far', *args, far=True, seed=i)
    return out


# --- sky ---------------------------------------------------------------------------------------------------------
def fluff(name, balls, tris, colour=('#b9c6f4', '#ffffff'), step=None):
    f = field(*[(ball(c, r), 0.10) for c, r in balls], step=step, bumps=lambda p: 0.012 * noise(p, 7, 3))
    return solid(name, f, colour, tris, toy('snowy', 0.75))


def puffcloud(name, seed, r, tris=520):
    rng = np.random.default_rng(seed)
    balls = [((0, 0, 0), r)] + [((np.cos(a) * r * rng.uniform(0.9, 1.5), np.sin(a) * r * 0.55, rng.uniform(-0.18, 0.25) * r), r * rng.uniform(0.45, 0.75)) for a in np.arange(7) * 0.9]
    return [fluff(name, balls, tris, step=r * 3.6 / 60)]


def storm(name):
    balls = [((0, 0, 0.95), 0.52), ((-0.48, 0.05, 0.86), 0.36), ((0.50, 0.05, 0.88), 0.37), ((-0.24, 0.05, 1.32), 0.34), ((0.26, 0.08, 1.30), 0.32), ((0, 0.1, 0.72), 0.44)]
    f = field(*[(ball(c, r), 0.08) for c, r in balls], step=0.028)
    bolt = lambda s: flat(f'{name}_bolt{s}', [V(s * 0.28 + a, -0.12, z) for a, z in ((0.10, 0.62), (-0.10, 0.62), (-0.18, 0.30), (-0.05, 0.32), (-0.14, 0.02), (0.14, 0.38), (0.01, 0.36))], [(0, 1, 2), (0, 2, 3), (0, 3, 6), (6, 3, 4), (6, 4, 5)], [C('#ffffff')] * 7, [V(0, -1, 0)] * 7, 'glowBolt')
    glow('glowBolt', '#ffd23e', 1.6).use_backface_culling = False
    brows = solid(f'{name}_brows', field(*[cone((s * 0.10, -0.52, 1.27), (s * 0.30, -0.49, 1.36), 0.035, 0.03) for s in (-1, 1)], step=0.012), '#3a3f78', 120)
    return [solid(f'{name}_cloud', f, ('#4f5aa0', '#a4b0e8'), 900, toy('snowy', 0.75)), bolt(-1), bolt(1), brows, *smile(name, f, (0, 0, 0.98), 0.34)]


def sheep(name):
    rng = np.random.default_rng(4)
    balls = [((x, 0.05, 0.60), 0.50) for x in (-0.55, 0.0, 0.5)] + [((rng.uniform(-0.9, 0.85), rng.uniform(-0.36, 0.42), rng.uniform(0.45, 1.05)), rng.uniform(0.22, 0.32)) for _ in range(20)]
    head = field(egg((-1.0, -0.22, 0.80), (0.27, 0.27, 0.30)), *[(egg((-1.0 + s * 0.30, -0.16, 0.90), (0.15, 0.06, 0.08), (0, s * 22, 0)), 0.03) for s in (-1, 1)], step=0.022)
    legs = field(*[cone((x, y, 0.3), (x, y - 0.02, 0.0), 0.09, 0.08) for x in (-0.6, 0.55) for y in (-0.25, 0.3)], step=0.03)
    ribbon = st.sculpted(f'{name}_ribbon', field(ring((-0.86, -0.12, 0.62), 0.28, 0.07, (0, 35, 0))), warning(), 260, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], np.arctan2(v[:, 1], v[:, 0] + 0.86) / np.pi * 3], 1))
    return [fluff(f'{name}_wool', balls, 1100, ('#c4cef6', '#ffffff'), 0.04), solid(f'{name}_head', head, '#5a5488', 380), fluff(f'{name}_curl', [((-1.0, -0.16, 1.10), 0.15), ((-1.12, -0.14, 1.04), 0.11), ((-0.88, -0.14, 1.04), 0.11)], 160), solid(f'{name}_legs', legs, '#5a5488', 140), ribbon, *smile(name, head, (-1.0, 0, 0.80), 0.22)]


def island(name, seed, r, far=False):
    rng = np.random.default_rng(seed)
    f = field((lambda p: (np.hypot(p[..., 0], p[..., 1]) - r * (1 + 0.10 * np.sin(np.arctan2(p[..., 1], p[..., 0]) * 3 + seed)) * np.clip(1 + p[..., 2] / (r * 1.5), 0.02, 1) ** 0.75) * 0.6, V(-r * 1.2, -r * 1.2, -r * 1.55), V(r * 1.2, r * 1.2, 0.1)), step=r / 20)
    f.keep(box((0, 0, -r), (9, 9, r * 1.03), 0.1), 0.06)
    f.displace(lambda p: 0.10 * r * noise(p, 3.2 / r, seed) * (p[:, 2] < -0.12))
    colour = lambda v: np.where(v[:, 2:] > -0.10 * r, C('#a4e06a') ** 0.5, np.where(v[:, 2:] > -0.2 * r, C('#7cc054') ** 0.5, C('#ffd8b8') ** 0.5)) * (0.7 + 0.3 * np.clip(1 + v[:, 2:] / r, 0, 1))
    return rocky(f'{name}_rock', f, 260 if far else 720, 'rock', 2.0, colour)


def castle(name):
    parts = [island(name, 7, 4.2)]
    walls = field(*[(disc((x, y, h / 2), q, h / 2, 0.05), 0.02) for x, y, q, h in ((-1.5, 0, 0.75, 3.4), (1.5, 0, 0.75, 3.4), (0, 0.5, 1.0, 5.0))], box((0, 0, 1.0), (1.6, 0.6, 1.0), 0.05), step=0.10)
    parts.append(solid(f'{name}_walls', walls, ('#d8cdf0', '#fffaf4'), 520, dash.limewash()))
    for i, (x, y, q, h) in enumerate(((-1.5, 0, 0.75, 3.4), (1.5, 0, 0.75, 3.4), (0, 0.5, 1.0, 5.0))):
        parts.append(move(lathe(f'{name}_cap{i}', [(q * 1.3, 0), (q * 0.8, 0.9), (q * 0.35, 1.9), (0.03, 2.8)], 14, ['#ff8fb0', '#ff8fb0', '#7f9cf0'][i]), x, y, h))
    door = field(box((0, -0.62, 0.55), (0.42, 0.06, 0.55), 0.04), (disc((0, -0.62, 1.1), 0.42, 0.06, 0.03, (90, 0, 0)), 0.03), step=0.05)
    panes = field(*[egg((x, y - q * 1.0, z), (0.17, 0.05, 0.30)) for x, y, q, z in ((-1.5, 0, 0.75, 2.4), (1.5, 0, 0.75, 2.4), (0, 0.5, 1.0, 3.7), (0, 0.5, 1.0, 2.6))], step=0.05)
    return [*parts, solid(f'{name}_door', door, '#c9784a', 120), solid(f'{name}_panes', panes, '#ffffff', 160, glow('glowWindow', '#ffc25a', 1.6))]


RAINBOW = ['#ff5a4e', '#ff9a3c', '#ffd23e', '#7fd060', '#4db8e8', '#8a6fe0']


def rainbow(name, r=6.0):
    """A bow over the path, made of six soft ribbons."""
    v, f, c, n = [], [], [], []
    for k, colour in enumerate(RAINBOW):
        a0, a1 = r - k * 0.26, r - (k + 1) * 0.26
        for i in range(33):
            t = np.pi * i / 32
            for q in (a0, a1):
                v.append(V(np.cos(t) * q, 0, np.sin(t) * q - 0.6))
                c.append(C(colour))
                n.append(V(0, -1, 0.3))
        b = k * 66
        f += [t for i in range(32) for t in ((b + i * 2, b + i * 2 + 1, b + i * 2 + 3), (b + i * 2, b + i * 2 + 3, b + i * 2 + 2))]
    bow = flat(f'{name}_bow', v, f, c, n, 'glowBow')
    clouds = [fluff(f'{name}_cloud{s}', [((s * (r - 0.8), 0, 0.1), 1.0), ((s * (r - 1.8), -0.2, -0.1), 0.7), ((s * (r + 0.2), -0.2, -0.1), 0.75), ((s * (r - 0.5), -0.5, -0.2), 0.7)], 260, step=0.12) for s in (-1, 1)]
    return [bow, *clouds]


def wings(name):
    """For the back of the hero. The left one, seen from behind; the other is its mirror image."""
    v, f, c, n = [], [], [], []
    for row, (count, long, wide, tone) in enumerate(((7, 1.05, 0.15, '#ffffff'), (6, 0.70, 0.14, '#cfe6ff'), (5, 0.42, 0.13, '#ffe6a8'))):
        for i in range(count):
            t = i / (count - 1)
            root = V(0.10 + 0.62 * t, 0.02 * row - 0.04, 0.10 + 0.34 * np.sin(t * 2.2))
            a = np.radians(-78 + 92 * t)
            d, q = V(np.cos(a), 0, np.sin(a)), V(-np.sin(a), 0, np.cos(a))
            k, m = len(v), long * (0.72 + 0.35 * t)
            pts = [root, root + d * m * 0.4 + q * wide * 0.62, root + d * m * 0.85 + q * wide * 0.5, root + d * m, root + d * m * 0.85 - q * wide * 0.42, root + d * m * 0.4 - q * wide * 0.55]
            v += [p + V(0, -0.012 * i, 0) for p in pts]
            c += [C(tone) * s for s in (0.75, 0.92, 1.0, 1.08, 1.0, 0.92)]
            n += [V(0.1, 1, 0.3)] * 6
            f += [(k, k + j, k + j + 1) for j in range(1, 5)]
    return [flat(name, v, f, c, n, 'feather')]


def sky():
    st.material('glowBow', roughness=0.7, double=True, glow='#ffffff', glow_strength=0.05)
    roll = lying(lathe('log_roll', [(0.29, -1.95 + k * 0.325) for k in range(13)], 24, lambda i, j: RAINBOW[((i + j * 2) // 4) % 6], shiny()), 0.29)
    puffs = [fluff(f'log_puff{s}', [((s * 2.0, 0, 0.28), 0.36), ((s * 2.2, -0.2, 0.20), 0.24), ((s * 1.9, 0.2, 0.2), 0.25)], 260) for s in (-1, 1)]
    def floater(name, x, colour, z=2.25, r=0.42):
        f = field(egg((x, 0, z), (r, r, r * 1.15)), (cone((x, 0, z - r * 1.2), (x, 0, z - r * 1.0), 0.05, 0.02), 0.03), step=0.034)
        return [solid(f'{name}_balloon', f, colour, 300, shiny()), solid(f'{name}_string', field(cone((x, 0, 1.4), (x, 0, z - r * 1.1), 0.012, 0.012), step=0.016), '#ffffff', 60)]
    star = field(*[s for x in np.linspace(-1.35, 1.35, 7) for s in stars((x, -0.05, 1.04), 0.13, 0.05)], step=0.018)
    strings = field(*[cone((x, -0.03, 1.10), (x, -0.03, 1.34), 0.012, 0.012) for x in np.linspace(-1.35, 1.35, 7)], step=0.016)
    out = {
        'log': [roll, *puffs], 'bar': [beam('bar', 1.36, 0.095, '#fff6ea', x=1.95), *floater('bar_a', -1.85, '#ff7a9c'), *floater('bar_b', 1.85, '#58c8e8'), *floater('bar_c', -1.5, '#ffd23e', 2.45, 0.34), *floater('bar_d', 1.5, '#8fd14f', 2.45, 0.34), solid('bar_stars', star, YELLOW, 900, shiny()), solid('bar_strings', strings, '#ffffff', 160), *cuffs('bar', (-0.95, 0.95), 1.36, 0.14)],
        'bonker': storm('bonker'), 'cart': sheep('cart'), 'castle': castle('castle'), 'rainbow': rainbow('rainbow'), 'wing': wings('wing'),
        'cloud-a': puffcloud('cloud-a', 1, 1.5), 'cloud-b': puffcloud('cloud-b', 4, 1.0, 420), 'cloud-c': puffcloud('cloud-c', 7, 2.4, 1100),
    }
    for key, seed, r, tree in (('island-a', 3, 2.2, ('puff', 2.6)), ('island-b', 5, 1.5, ('blossom', 2.2))):
        for far in (False, True):
            name = key + ('-far' if far else '')
            t = puff(f'{name}_tree', seed, tree[0], tree[1], far=far)
            for o in t:
                move(o, 0.2 * r, 0, 0.02, 0.8)
            out[name] = [island(name, seed, r, far), *t]
    return out


# --- volcano -----------------------------------------------------------------------------------------------------
def lavamat():
    return glow('glowLava', '#ff6a1e', 2.2)


def cracks(name, f, count, seed, low=0.05, r=0.032):
    """Glowing veins that sit in the surface of a stone."""
    rng = np.random.default_rng(seed)
    lines = []
    skin = f.mesh()[0]
    skin = skin[skin[:, 2] > low]
    for _ in range(count):
        p, d, pts = skin[rng.integers(len(skin))], rng.normal(size=3), []
        for _ in range(6):
            for _ in range(8):
                q = p[None].astype(np.float32)
                p = p - f.normals(q)[0] * np.clip(f.sample(q)[0], -0.05, 0.05)
            pts.append(p.copy())
            d = d + rng.normal(size=3) * 0.8
            p = p + d / np.linalg.norm(d) * 0.13
        lines.append((tube(pts, [r * 0.4, r, r, r, r, r * 0.3], 3), 0))
    return solid(name, field(*lines, step=0.026), '#ffffff', count * 60, lavamat())


def blob(name):
    f = field(egg((0, 0, 0.52), (0.72, 0.64, 0.56)), (cone((0, 0, 0.85), (0.10, 0.05, 1.42), 0.36, 0.06), 0.16), (egg((0, 0, 0.06), (0.92, 0.82, 0.14)), 0.12), step=0.03)
    crust = field(*[(egg((np.cos(a) * 0.62, np.sin(a) * 0.56, z), (0.20, 0.17, 0.12), (0, 0, np.degrees(a))), 0.02) for a, z in ((0.5, 0.75), (2.4, 0.7), (3.6, 0.35), (-0.4, 0.3), (1.4, 0.6))], (egg((0.04, 0.03, 1.12), (0.27, 0.25, 0.14)), 0.02), step=0.028, bumps=lambda p: 0.02 * noise(p, 14, 2))
    skin = st.material('lavaSkin', roughness=0.3, glow='#ff5a14', glow_strength=0.75)
    return [solid(f'{name}_body', f, ('#ff3c14', '#ffc23e'), 820, skin), rocky(f'{name}_crust', crust, 420, 'basalt', 1.0), *smile(name, f, (0, 0, 0.62), 0.38)]


def dino(name, low=True):
    """Asleep on two lanes, or standing far away with its long neck in the clouds."""
    if low:
        f = field(egg((0.15, 0.05, 0.46), (0.80, 0.52, 0.48)), (egg((-0.88, -0.24, 0.30), (0.40, 0.30, 0.26)), 0.1), (egg((-1.08, -0.38, 0.22), (0.24, 0.22, 0.17)), 0.06), (tube([(0.75, 0.05, 0.38), (1.12, -0.12, 0.22), (1.14, -0.48, 0.14), (0.75, -0.62, 0.08)], [0.28, 0.20, 0.13, 0.05], 7), 0.1), *[(egg((x, -0.42, 0.10), (0.20, 0.17, 0.12)), 0.05) for x in (-0.25, 0.5)], step=0.034)
        back = field(*[cone((x, 0.05, z), (x + 0.03, 0.05, z + h), 0.12, 0.03) for x, z, h in ((-0.42, 0.80, 0.18), (-0.12, 0.90, 0.24), (0.2, 0.92, 0.26), (0.5, 0.84, 0.22), (0.78, 0.66, 0.16))], step=0.024)
        lids = field(*[tube([(-1.02 + s * 0.17 - 0.07, -0.555, 0.40), (-1.02 + s * 0.17, -0.575, 0.365), (-1.02 + s * 0.17 + 0.07, -0.555, 0.40)], [0.016, 0.022, 0.016], 4) for s in (-1, 1)], step=0.010)
        blush = field(*[egg((-1.05 + s * 0.24, -0.50, 0.24), (0.05, 0.03, 0.035)) for s in (-1, 1)], step=0.010)
        spots = lambda v: np.where(noise(v, 6.5, 4)[:, None] > 0.45, C('#4fae7a'), np.where(v[:, 2:] < 0.16, C('#f4e8a8'), C('#7fd09a'))) * (0.74 + 0.26 * np.clip(v[:, 2:] / 0.8, 0, 1))
        ribbon = st.sculpted(f'{name}_ribbon', field(ring((-0.55, -0.12, 0.40), 0.36, 0.06, (0, 78, 25))), warning(), 260, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 0], np.arctan2(v[:, 1], v[:, 2] - 0.4) / np.pi * 3], 1))
        return [st.sculpted(f'{name}_body', f, toy(), 1300, spots), solid(f'{name}_back', back, '#ff9a4a', 320), solid(f'{name}_lids', lids, '#2a2140', 120), solid(f'{name}_blush', blush, '#ff9f86', 80), ribbon]
    f = field(egg((0, 0, 2.6), (1.0, 1.7, 1.0)), (tube([(0, -1.2, 2.9), (0, -2.1, 4.1), (0, -2.4, 5.6), (0, -2.9, 6.4)], [0.62, 0.40, 0.30, 0.30], 8), 0.3), (egg((0, -3.2, 6.45), (0.36, 0.56, 0.32)), 0.1), (tube([(0, 1.3, 2.5), (0, 2.7, 1.9), (0, 4.0, 1.5)], [0.62, 0.32, 0.06], 7), 0.3), *[(cone((s * 0.6, y, 2.0), (s * 0.66, y, 0.0), 0.42, 0.36), 0.15) for s in (-1, 1) for y in (-0.9, 0.9)], step=0.12)
    spots = lambda v: np.where(noise(v, 2.1, 4)[:, None] > 0.45, C('#5a8ac8'), np.where(v[:, 2:] < 1.9, C('#a8c8f0'), C('#7fb0e8'))) * (0.7 + 0.3 * np.clip(v[:, 2:] / 5, 0, 1))
    eyes = field(*[ball((s * 0.30, -3.38, 6.58), 0.075) for s in (-1, 1)], step=0.02)
    return [st.sculpted(f'{name}_body', f, toy(), 1100, spots), solid(f'{name}_eyes', eyes, '#2a2140', 60, shiny())]


def volcano(name):
    a = lambda p: np.arctan2(p[..., 1], p[..., 0])
    def shape(p):
        t = np.clip(p[..., 2] / 11, 0, 1)
        edge = 10.5 * (1 - t) ** 1.7 + 2.0 + 0.45 * np.sin(a(p) * 7) * (1 - t) + 0.25 * np.sin(a(p) * 15)
        return np.maximum((np.hypot(p[..., 0], p[..., 1]) - edge) * 0.5, p[..., 2] - 11)
    f = Field((-14, -14, -0.5), (14, 14, 11.6), 0.42)
    f.add((shape, V(-13, -13, -0.5), V(13, 13, 11)))
    f.cut(cone((0, 0, 11.8), (0, 0, 9.6), 1.9, 1.1), 0.3)
    f.displace(lambda p: 0.22 * noise(p, 0.8, 3))
    pool = solid(f'{name}_pool', field(egg((0, 0, 10.5), (1.6, 1.6, 0.35)), step=0.16), '#ffffff', 90, lavamat())
    lines = []
    for ang, w in ((-1.57, 0.42), (-0.7, 0.30), (-2.5, 0.34)):
        pts = []
        for z, side in ((11.0, 0), (9.4, 0.06), (7.4, -0.05), (5.2, 0.08), (3.0, -0.03), (1.2, 0.05)):
            t = ang + side
            ray = np.stack([np.cos(t) * np.linspace(0.8, 13, 300), np.sin(t) * np.linspace(0.8, 13, 300), np.full(300, z)], 1).astype(np.float32)
            inside = np.nonzero(f.sample(ray) < 0)[0]
            r = np.linspace(0.8, 13, 300)[inside[-1]] if len(inside) else 2
            pts.append((np.cos(t) * r, np.sin(t) * r, z))
        lines.append((tube(pts, [w * 0.8, w, w * 0.9, w * 1.1, w, w * 0.5], 5), 0.05))
    return [rocky(f'{name}_rock', f, 1100, 'basalt', 5.0), pool, solid(f'{name}_streams', field(*lines, step=0.16), '#ffffff', 420, lavamat())]


def columns(name, seed, count, high, far=False):
    """Six-sided pillars, as lava makes them when it cools."""
    rng = np.random.default_rng(seed)
    m = Mesh()
    r = 0.36
    spots = [(x * r * 1.76 + (y % 2) * r * 0.88, y * r * 1.53) for x in range(-3, 4) for y in range(-3, 4)]
    spots = sorted(spots, key=lambda p: np.hypot(*p) + rng.uniform(0, 0.4))[:count]
    for x, y in spots:
        h = high * (1.05 - 0.42 * np.hypot(x, y)) * rng.uniform(0.75, 1.1)
        if h < 0.2:
            h = 0.2
        ringp = [V(x + np.cos(a) * r * 0.98, y + np.sin(a) * r * 0.98, 0) for a in np.arange(6) * np.pi / 3 + np.pi / 6]
        tone = C('#ffffff') * rng.uniform(0.75, 1.1)
        for k in range(6):
            p, q = ringp[k], ringp[(k + 1) % 6]
            m.patch([p - V(0, 0, 0.3), q - V(0, 0, 0.3), q + V(0, 0, h), p + V(0, 0, h)], [(0, 1, 2, 3)], np.array([(k * 0.36, 0), (k * 0.36 + 0.36, 0), (k * 0.36 + 0.36, h), (k * 0.36, h)]) / 1.4 + rng.uniform(0, 1, 2), np.array([tone * 0.55 * V(1.2, 0.8, 0.8)] * 2 + [tone] * 2))
        m.patch([p + V(0, 0, h) for p in ringp], [tuple(range(6))], np.array([p[:2] for p in ringp]) / 1.4, tone * 1.35)
    mat = st.bpy.data.materials.get('basalt') or st.material('basalt', image=craft.TEX / 'basalt.png', normal=craft.TEX / 'rock_n.png', roughness=0.95)
    return [m.build(name, mat)]


def lava():
    lf = field(tube([(-2.05, 0, 0.26), (0, 0, 0.30), (2.05, 0, 0.26)], [0.27, 0.25, 0.28], 9), step=0.034, bumps=lambda p: 0.03 * noise(p, 6, 2))
    pillars = [columns(f'bar_col{s}', 3 + s, 3, 1.75)[0] for s in (-1, 1)]
    for s, o in zip((-1, 1), pillars):
        move(o, s * 2.25)
    rope = field(*[(cone((x, -0.02, 1.32), (x, -0.02, 1.04), 0.05, 0.035), 0) for x in np.linspace(-1.5, 1.5, 9)], *[(cone((x, -0.02, 1.10), (x + 0.02, -0.04, 0.92), 0.07, 0.012), 0.02) for x in np.linspace(-1.5, 1.5, 9)], step=0.022)
    slab = field(disc((0, 0, 0.02), 0.72, 0.13, 0.05), step=0.034, bumps=lambda p: 0.03 * np.cos(np.arctan2(p[:, 1], p[:, 0]) * 6) + 0.012 * noise(p, 8, 2))
    eggs = [solid(f'nest_egg{i}', field(egg((x, y, 0.34), (0.22, 0.22, 0.30), (i * 8, i * 14 - 14, 0)), step=0.024), lambda v, c=c: np.where(noise(v, 15, 3)[:, None] > 0.12, C(c), C('#fff3dc')), 260) for i, (x, y, c) in enumerate(((-0.24, 0, '#7fd09a'), (0.22, -0.12, '#ff9a4a'), (0.10, 0.26, '#8ab8f0')))]
    nest = solid('nest_straw', field(ring((0, 0, 0.14), 0.52, 0.18), step=0.034, bumps=lambda p: 0.03 * np.sin(np.arctan2(p[:, 1], p[:, 0]) * 30 + p[:, 2] * 40)), '#d9a25a', 420, toy('straw', 0.95))
    burnt = lambda name, far: [solid(name, field(tube([(0, 0, -0.2), (0.1, 0, 1.0), (-0.05, 0, 2.2)], [0.22, 0.15, 0.10], 6), *[(tube([(0.0, 0, z), (np.cos(a) * 0.5, np.sin(a) * 0.4, z + 0.35), (np.cos(a) * 0.75, np.sin(a) * 0.6, z + 0.95)], [0.09, 0.06, 0.015], 5), 0.05) for a, z in ((0.3, 1.2), (2.3, 1.5), (4.2, 1.0), (5.4, 1.9))], step=0.045), ('#2a1f2c', '#6a5058'), 140 if far else 420)]
    vent = [rocky('vent_rock', field(cone((0, 0, -0.1), (0, 0, 0.55), 0.62, 0.26), step=0.04, cut=[(cone((0, 0, 0.9), (0, 0, 0.45), 0.24, 0.12), 0.04)], bumps=lambda p: 0.04 * noise(p, 7, 2)), 300, 'basalt', 1.2), solid('vent_glow', field(egg((0, 0, 0.60), (0.15, 0.15, 0.06)), step=0.022), '#ffffff', 60, lavamat())]
    return {
        'log': [rocky('log_rock', lf, 700, 'basalt', 1.2), cracks('log_cracks', lf, 16, 3), *cuffs('log', (-1.2, 1.2), 0.275, 0.325)],
        'bar': [*pillars, rocky('bar_rock', field(tube([(-2.2, 0, 1.46), (0, 0, 1.38), (2.2, 0, 1.46)], [0.17, 0.14, 0.17], 8), step=0.034, bumps=lambda p: 0.025 * noise(p, 6, 2)), 420, 'basalt', 1.2), solid('bar_drips', rope, '#ffffff', 620, lavamat()), *cuffs('bar', (-1.05, 1.05), 1.39, 0.19)],
        'bonker': blob('bonker'), 'cart': dino('cart'), 'slab': [rocky('slab', slab, 360, 'rock', 1.2, painted(-0.1, 0.16, '#8a6a78', '#ffe6d0'))], 'volcano': volcano('volcano'), 'dino': dino('dino', False), 'nest': [nest, *eggs], 'vent': vent,
        'columns-a': columns('columns-a', 2, 14, 2.6), 'columns-b': columns('columns-b', 6, 24, 4.6), 'burnt': burnt('burnt', False), 'burnt-far': burnt('burnt-far', True), 'stone-a': boulder('stone-a', 5, 'basalt', (0.8, 0.6, 0.5), 320),
        'fern': [fronds('fern', (0, 0, 0.02), 9, 0.9, 0.16, ('#3f7a4a', '#c8d860'), 3, 0.9, 1.1)],
    }


# --- moon --------------------------------------------------------------------------------------------------------
def alien(name):
    f = field(egg((0, 0, 0.60), (0.44, 0.40, 0.46)), (egg((0, 0, 1.16), (0.60, 0.50, 0.48)), 0.12), *[(cone((s * 0.18, 0, 1.55), (s * 0.34, 0, 1.92), 0.045, 0.030), 0.04) for s in (-1, 1)], *[(egg((s * 0.24, -0.10, 0.08), (0.19, 0.24, 0.12)), 0.04) for s in (-1, 1)], *[(tube([(s * 0.36, 0, 0.72), (s * 0.66, -0.06, 0.70), (s * 0.80, -0.10, 0.98)], [0.10, 0.08, 0.10], 6), 0.05) for s in (-1, 1)], step=0.026)
    tips = field(*[ball((s * 0.36, 0, 1.97), 0.085) for s in (-1, 1)], step=0.016)
    belt = st.sculpted(f'{name}_belt', field(ring((0, 0, 0.50), 0.435, 0.065)), warning(), 280, lambda v: np.ones((len(v), 3)), lambda v: np.stack([v[:, 2], np.arctan2(v[:, 1], v[:, 0]) / np.pi * 3], 1))
    return [solid(f'{name}_body', f, ('#2f9e78', '#a8f0a0'), 1000), solid(f'{name}_tips', tips, '#ffffff', 160, glow('glowTip', '#ffe45a', 2.4)), belt, *smile(name, f, (0, 0, 1.12), 0.42)]


def rover(name):
    body = field(box((0, 0, 0.62), (1.0, 0.44, 0.16), 0.08), (box((-0.35, 0, 0.88), (0.42, 0.36, 0.20), 0.10), 0.05), step=0.034)
    wheels = field(*[s for x in (-0.82, 0, 0.82) for y in (-0.5, 0.5) for s in (disc((x, y, 0.28), 0.28, 0.12, 0.05, (90, 0, 0)),)], step=0.032, bumps=lambda p: 0.018 * np.sign(np.sin(np.arctan2(p[:, 2] - 0.28, (p[:, 0] + 0.41) % 0.82 - 0.41) * 12)))
    dish = field(egg((0.62, 0, 1.52), (0.36, 0.36, 0.20), (35, 0, 0)), step=0.026, cut=[(egg((0.62, -0.12, 1.64), (0.33, 0.33, 0.19), (35, 0, 0)), 0.01)])
    mast = field(cone((0.62, 0, 0.7), (0.62, 0.03, 1.42), 0.045, 0.04), cone((0.62, 0, 1.5), (0.62, -0.22, 1.74), 0.02, 0.015), ball((0.62, -0.24, 1.76), 0.05), step=0.022)
    glass = field(egg((-0.35, -0.05, 1.10), (0.34, 0.31, 0.27)), step=0.028)
    return [solid(f'{name}_body', body, '#fff6ea', 420, shiny()), solid(f'{name}_wheels', wheels, '#5a6090', 760), solid(f'{name}_dish', dish, '#ffc23e', 320), solid(f'{name}_mast', mast, '#a8b0e0', 160), solid(f'{name}_glass', glass, '#58c8f0', 260, st.material('visor', roughness=0.05, glow='#58c8f0', glow_strength=0.25)), *[move(o, 0, 0, -0.10) for o in cuffs_flat(name, 1.05, 0.45)]]


def rocket(name):
    stripe = lambda i, j: '#ff5a36' if j in (0, 5) else ('#ff5a36' if j == 3 and i % 4 < 2 else '#fff6ea')
    hull = lathe(f'{name}_hull', [(0.75, 1.2), (1.05, 1.9), (1.22, 3.2), (1.20, 4.4), (1.05, 5.4), (0.72, 6.5), (0.30, 7.4), (0.02, 7.9)], 24, lambda i, j: '#ff5a36' if j >= 5 or j == 0 else ('#ffffff' if (i // 3 + j) % 2 or j not in (2,) else '#4d9de8'), shiny())
    fins = field(*[(tube([(np.cos(a) * 0.95, np.sin(a) * 0.95, 2.6), (np.cos(a) * 1.85, np.sin(a) * 1.85, 1.5), (np.cos(a) * 1.95, np.sin(a) * 1.95, 0.05)], [0.16, 0.20, 0.15], 6), 0) for a in (0.5, 2.6, 4.7)], step=0.08)
    port = [solid(f'{name}_ring{k}', field(ring((0, -y, z), 0.42 * s, 0.09, (90, 0, 0)), step=0.03), YELLOW, 260, shiny()) for k, (z, y, s) in enumerate(((4.6, 1.17, 1), (3.2, 1.24, 0.75)))]
    pane = solid(f'{name}_pane', field(egg((0, -1.12, 4.6), (0.40, 0.10, 0.40)), egg((0, -1.19, 3.2), (0.29, 0.08, 0.29)), step=0.04), '#ffffff', 220, glow('glowPort', '#8fe0ff', 1.3))
    noz = lathe(f'{name}_nozzle', [(0.45, 1.3), (0.62, 0.75), (0.55, 0.72), (0.38, 1.2)], 18, '#5a6090', toy('steel', 0.42))
    return [hull, solid(f'{name}_fins', fins, '#ff5a36', 420, shiny()), *port, pane, noz]


def dome(name):
    base = lathe(f'{name}_base', [(2.35, 0), (2.35, 0.35), (2.1, 0.5), (0.1, 0.5)], 28, lambda i, j: '#ff8a4a' if i % 7 == 0 else '#fff6ea', shiny())
    ribs = field(*[(tube([(np.cos(a) * 2.1 * np.cos(e), np.sin(a) * 2.1 * np.cos(e), 0.45 + 2.0 * np.sin(e)) for e in np.linspace(0, 1.5, 6)], [0.05] * 6, 4), 0) for a in np.arange(8) * 0.785], ring((0, 0, 1.45), 1.80, 0.045), step=0.07)
    glass = lathe(f'{name}_glass', [(2.05 * np.cos(e), 0.45 + 1.95 * np.sin(e)) for e in np.linspace(0, 1.55, 8)], 24, '#ffffff', st.material('glassDome', '#9fe8ff', 0.05, glow='#58c8f0', glow_strength=0.35, vertex_colours=False))
    door = field(box((0, -2.2, 0.62), (0.45, 0.30, 0.62), 0.12), step=0.06)
    return [base, solid(f'{name}_ribs', ribs, '#fff6ea', 620), glass, solid(f'{name}_door', door, '#ffc23e', 120)]


def moon():
    pipe = lathe('log_pipe', [(0.02, -2.05), (0.27, -2.05), (0.27, -1.4), (0.31, -1.38), (0.31, -1.2), (0.27, -1.18), (0.27, 1.18), (0.31, 1.2), (0.31, 1.38), (0.27, 1.4), (0.27, 2.05), (0.02, 2.05)], 20, lambda i, j: '#ffc23e' if j in (3, 7) else '#eef0ff', shiny())
    lying(pipe, 0.29)
    posts = solid('bar_posts', field(*[s for q in (-1, 1) for s in (cone((q * 2.1, 0, -0.1), (q * 2.1, 0, 1.9), 0.10, 0.07), disc((q * 2.1, 0, 0.06), 0.30, 0.07, 0.03))], step=0.034), '#c4ccf4', 320, toy('steel', 0.42))
    bulbs = solid('bar_bulbs', field(*[ball((q * 2.1, 0, 2.0), 0.15) for q in (-1, 1)], *[ball((x, -0.04, 1.02), 0.065) for x in np.linspace(-1.4, 1.4, 8)], step=0.024), '#ffffff', 420, glow('glowTip', '#ffe45a', 2.4))
    wires = solid('bar_wires', field(*[cone((x, -0.03, 1.06), (x, -0.03, 1.34), 0.013, 0.013) for x in np.linspace(-1.4, 1.4, 8)], step=0.018), '#8f98d0', 160)
    crater = [rocky('crater', field(ring((0, 0, 0.0), 1.0, 0.24, squash=0.9), step=0.06, bumps=lambda p: 0.05 * noise(p, 4, 2)), 320, 'moon', 1.8)]
    flag = [solid('flag_pole', field(cone((0, 0, -0.1), (0, 0, 2.0), 0.03, 0.025), step=0.03), '#eef0ff', 60), flat('flag_cloth', [V(0.02 + 0.22 * i, 0.05 * np.sin(i * 1.5), 1.95 - 0.55 * j) for j in range(2) for i in range(5)], [t for i in range(4) for t in ((i, i + 1, i + 6), (i, i + 6, i + 5))], [C('#ff7a5a')] * 5 + [C('#ffc23e')] * 5, [V(0, -1, 0.1)] * 10)]
    planet = [lathe('planet_ball', [(9 * np.sin(a), -9 * np.cos(a)) for a in np.linspace(0.01, 3.13, 15)], 32, lambda i, j: ['#ff9f8a', '#ffc49a', '#f2849a', '#ffd9a8', '#ff9f8a', '#e8789c', '#ffc49a'][j % 7], st.material('planet', roughness=1, glow='#ff8f9a', glow_strength=0.25)),
              lathe('planet_ring', [(11.5, 0.0), (13.0, 0.02), (13.4, 0.02), (16, 0.0)], 48, lambda i, j: ['#ffe6c0', '#c98ab8', '#ffd0a0'][j], st.material('planetRing', roughness=1, double=True, glow='#ffd0a0', glow_strength=0.3))]
    ufo = [lathe('ufo_hull', [(0.02, -0.28), (0.5, -0.26), (1.3, 0.0), (1.35, 0.06), (0.7, 0.28), (0.02, 0.32)], 24, lambda i, j: '#b48cff' if j != 2 else '#ffc23e', shiny()), solid('ufo_glass', field(egg((0, 0, 0.36), (0.55, 0.55, 0.45))), '#ffffff', 200, glow('glowPort', '#8fe0ff', 1.3)), solid('ufo_lights', field(*[ball((np.cos(a) * 1.05, np.sin(a) * 1.05, -0.10), 0.09) for a in np.arange(8) * 0.785], step=0.03), '#ffffff', 260, glow('glowTip', '#ffe45a', 2.4))]
    meteor = [rocky('meteor_rock', field(ball((0, 0, 0), 0.5), bumps=lambda p: 0.10 * noise(p, 4, 3)), 220, 'moon', 1.0), solid('meteor_glow', field(egg((0, 0, 0), (0.44, 0.44, 0.44)), step=0.05, bumps=lambda p: 0.14 * noise(p, 6, 9)), '#ffffff', 200, glow('glowMeteor', '#ff9a4a', 2.0))]
    return {
        'log': [pipe, *cuffs('log', (-0.55, 0.55), 0.29, 0.315)], 'bar': [posts, beam('bar', 1.38, 0.085, '#c4ccf4', mat=toy('steel', 0.42), sag=0.0), bulbs, wires, *cuffs('bar', (-0.95, 0.95), 1.38, 0.14)], 'bonker': alien('bonker'), 'cart': rover('cart'),
        'rocket': rocket('rocket'), 'dome': dome('dome'), 'crater': crater, 'flag': flag, 'planet': planet, 'ufo': ufo, 'meteor': meteor,
        'stone-a': boulder('stone-a', 2, 'moon', (0.9, 0.7, 0.6), 360), 'stone-b': boulder('stone-b', 7, 'moon', (0.6, 0.7, 1.2), 360), 'stone-c': boulder('stone-c', 11, 'moon', (2.2, 1.7, 1.4), 520), 'gem': [crystal('gem', 4, 6, ['#8ff0e0', '#58c8f0', '#c4a8ff'], 1.0)],
    }


LANDS = {'beach': beach, 'snow': snow, 'candy': candy, 'night': night, 'mine': mine, 'canyon': canyon, 'roofs': roofs, 'sky': sky, 'lava': lava, 'moon': moon}


def sheet(name, empties):
    """All parts in rows, to look at them."""
    x, y, row, widest = 0.0, 0.0, 0.0, 0.0
    order = [n for n in empties if not n.endswith('-far')]
    for n in empties:
        empties[n].location = (0, 90, 0)
    sizes = {}
    for n in order:
        pts = np.concatenate([st.positions(o) for o in empties[n].children])
        sizes[n] = (pts.min(0), pts.max(0))
    big = [n for n in order if (sizes[n][1] - sizes[n][0]).max() > 9]
    order = [n for n in order if n not in big]
    order.sort(key=lambda n: (n not in ('log', 'bar', 'bonker', 'cart'), sizes[n][1][2] - sizes[n][0][2]))
    for n in order:
        low, high = sizes[n]
        wide = high[0] - low[0] + 0.5
        if x + wide > 26:
            y, x = y + 5.0, 0.0
        empties[n].location = (x - low[0], y, max(0, -low[2]) + (y / 5.0) * 1.6)
        x += wide
        widest = max(widest, x)
    st.light(power=4.0, sun=(40, 0, 30), strength=0.9, colour='#fff1d0')
    st.shoot(f'land-{name}', (widest / 2, y / 2, 1.6 + y / 5), widest * 1.45 + 4, [(0, 14)], 1900, 1000, 50, 20, {'night': '#3a4a6a', 'mine': '#4a3f6a', 'lava': '#5a4a50', 'moon': '#8f98c0', 'snow': '#cfe0f8', 'sky': '#a8d4f4'}.get(name, '#e8c890'))


if __name__ == '__main__':
    for name in sys.argv[1:] or LANDS:
        st.reset()
        craft.rng = np.random.default_rng(5)
        empties = craft.finish(f'land-{name}', LANDS[name](), ao=0.6, distance=0.45, floor=None if name in ('roofs', 'sky') else 0.0)
        sheet(name, empties)
