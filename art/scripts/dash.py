"""Everything for the running game: striped hazards with a sense of humour, the coin, the gates and a sunny countryside."""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import craft
import houses
import nature
import studio as st
from craft import Mesh, surface
from houses import House
from nature import cards, leaf_picture, painted, tube_uv
from gloomlings import on_surface
from sculpt import Field, V, ball, box, cone, curve, disc, egg, noise, ring, tube

RED, WHITE, YELLOW, BLUE, TEAL = '#ff5a36', '#fff6ea', '#ffc928', '#4d9de8', '#2f9e92'


def stripes(name, a, b, seed=1, slant=0.0):
    """Hand-painted bands, two to a tile, with a slightly wobbly edge and brush marks."""
    found = st.bpy.data.materials.get(name)
    if found:
        return found
    n, k = 256, 3
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0 : n * k, 0 : n * k] / (n * k)
    edge = 0.012 * np.sin(x * 2 * np.pi * 2) + 0.006 * np.sin(x * 2 * np.pi * 5 + 1)
    t = (y + edge + slant * x) % 1
    mask = np.clip((np.abs(t - 0.5) - 0.25) * n * 0.9 + 0.5, 0, 1)[..., None]
    brush = np.asarray(Image.fromarray((rng.random((n * k // 24, n * k)) * 255).astype(np.uint8)).resize((n * k, n * k), Image.BICUBIC).filter(ImageFilter.GaussianBlur(3)), np.float32) / 255
    img = (nature.srgb(a) * mask + nature.srgb(b) * (1 - mask)) * (0.93 + 0.12 * brush[..., None])
    path = st.CACHE / f'{name}.png'
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((n, n), Image.LANCZOS).save(path)
    return st.material(name, image=path, roughness=0.55)


def derived(name, source, change, normal=None):
    """A surface in new colours. `change` gets the picture as numbers between 0 and 1."""
    found = st.bpy.data.materials.get(name)
    if found:
        return found
    img = np.asarray(Image.open(craft.TEX / f'{source}.png').convert('RGB').resize((512, 512), Image.LANCZOS), np.float32) / 255
    path = st.CACHE / f'{name}.png'
    Image.fromarray((np.clip(change(img), 0, 1) * 255).astype(np.uint8)).save(path)
    return st.material(name, image=path, normal=craft.TEX / f'{source}_n.png', roughness=0.8)


def whitewood():
    """Painted boards: the grain stays, the grey goes."""
    def change(p):
        light = p.mean(-1, keepdims=True)
        light = 0.93 + (light - light.mean()) * 0.75
        return light * nature.srgb('#fff4e2')
    return derived('whitewood', 'plank', change)


def tiles():
    def change(p):
        light = p.mean(-1, keepdims=True)
        light = 0.82 + (light - light.mean()) * 1.5
        return light * nature.srgb('#ff8f5e')
    return derived('tiles', 'slate', change)


def limewash():
    return st.bpy.data.materials.get('limewash') or st.material('limewash', normal=craft.TEX / 'plaster_n.png', roughness=0.9)


def warning():
    return stripes('stripesRed', RED, WHITE)


def paint(colour, low=0.0, high=1.0, shade=0.72):
    c = st.linear(colour)
    return lambda v: c * (shade + (1 - shade) * np.clip((v[:, 2] - low) / (high - low), 0, 1)[:, None])


def toy(name='toy', roughness=0.5):
    return st.bpy.data.materials.get(name) or st.material(name, roughness=roughness)


# --- hazards -----------------------------------------------------------------------------------------------------
def log(name):
    """Jump. A fat log across the whole path, painted by somebody who wanted it to be seen."""
    f = Field((-2.15, -0.42, -0.1), (2.15, 0.42, 0.8), 0.022)
    f.add(tube([(-1.98, 0, 0.27), (-0.6, 0.02, 0.29), (0.7, -0.02, 0.27), (1.98, 0, 0.28)], [0.275, 0.255, 0.265, 0.285], 9))
    for x, r in ((-2.12, 1), (2.12, 1)):
        f.cut(box((x, 0, 0.3), (0.12, 0.6, 0.6), 0.02), 0.02)
    f.add(tube([(0.95, 0.0, 0.42), (1.02, -0.08, 0.62), (1.14, -0.10, 0.70)], [0.10, 0.075, 0.06], 6), 0.06)
    f.displace(lambda p: 0.010 * np.sin(np.arctan2(p[:, 1], p[:, 2] - 0.27) * 8 + p[:, 0] * 2) + 0.006 * noise(p, 9, 2))
    bark = lambda v: np.stack([np.arctan2(v[:, 1], v[:, 2] - 0.27) / np.pi, v[:, 0] / 0.86 + 0.25], 1)
    body = st.sculpted(f'{name}_body', f, warning(), 1300, painted(-0.05, 0.5, '#a08fb8'), bark)
    ends = []
    for s in (-1, 1):
        g = Field((s * 2.0 - 0.06, -0.32, -0.05), (s * 2.0 + 0.06, 0.32, 0.6), 0.012)
        g.add(disc((s * 1.985, 0, 0.275), 0.225, 0.03, 0.012, (0, 90, 0)))
        ends.append(st.sculpted(f'{name}_end{s}', g, toy(), 260, lambda v: st.linear('#f0c98c') * (0.86 + 0.14 * np.sin(np.hypot(v[:, 1], v[:, 2] - 0.275) * 115))[:, None]))
    return [body, *ends, *sprig(f'{name}_sprig', (1.15, -0.1, 0.70))]


def sprig(name, at):
    v, f, n, c = [], [], [], []
    for i in range(5):
        a = i * 1.257
        d, q = V(np.cos(a), np.sin(a), 0.55), V(-np.sin(a), np.cos(a), 0)
        k = len(v)
        for p in (V(0, 0, 0), d * 0.10 + q * 0.055, d * 0.21, d * 0.10 - q * 0.055):
            v.append(V(*at) + p)
            n.append(V(d[0] * -0.3, d[1] * -0.3, 1))
            c.append(st.linear('#7fcf52') * (0.75 + 0.3 * (len(v) % 2)))
        f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    n = np.array(n) / np.linalg.norm(n, axis=1, keepdims=True)
    return [st.add_mesh(name, np.array(v), st.facing(np.array(v), f, V(0, 0, 1)), st.bpy.data.materials.get('petals') or st.material('petals', roughness=0.8, double=True), n, np.array(c))]


def post_pair(name, x, high, lean=0.05):
    m = Mesh()
    for s in (-1, 1):
        m.timber((s * x, 0, -0.2), (s * (x - lean), 0, high), 0.20, 0.20, '#fff3dd', pieces=3, wobble=0.012)
        m.timber((s * (x + 0.36), 0.03, -0.1), (s * (x + 0.01), 0.03, 0.62), 0.11, 0.11, '#fff3dd', pieces=1)
    caps = Field((-x - 0.3, -0.25, high - 0.25), (x + 0.3, 0.25, high + 0.35), 0.022)
    for s in (-1, 1):
        caps.add(ball((s * (x - lean), 0, high + 0.10), 0.15))
    return [m.build(f'{name}_posts', whitewood()), st.sculpted(f'{name}_caps', caps, toy(), 360, paint(YELLOW, high - 0.1, high + 0.2))]


def bar(name):
    """Duck. A padded beam at head height with fringes that tickle."""
    f = Field((-2.2, -0.3, 0.8), (2.2, 0.3, 1.7), 0.022)
    f.add(tube([(-2.02, 0, 1.36), (-0.7, 0, 1.30), (0.7, 0, 1.30), (2.02, 0, 1.36)], [0.20, 0.185, 0.185, 0.20], 9))
    beam = st.sculpted(f'{name}_beam', f, warning(), 1000, painted(1.0, 1.5, '#a08fb8'), lambda v: np.stack([np.arctan2(v[:, 1], v[:, 2] - 1.32) / np.pi, v[:, 0] / 0.86 + 0.25], 1))
    # A row of cloth flags hangs from it.
    v, uv, tri, n, c = [], [], [], [], []
    for i in range(11):
        x = -1.75 + i * 0.35
        k = len(v)
        for a, b, u, w in ((-0.165, 1.18, 0, 1), (0.165, 1.18, 1, 1), (0.10, 0.97, 1, 0.4), (0, 0.86, 0.5, 0), (-0.10, 0.97, 0, 0.4)):
            v.append(V(x + a, -0.13 - 0.05 * w, b))
            uv.append((0.5, 0.0 if i % 2 else 0.5))
            n.append(V(0, -1, 0.15) / 1.011)
            c.append(V(1, 1, 1) * (0.8 + 0.2 * w))
        tri += [(k, k + 1, k + 2), (k, k + 2, k + 3), (k, k + 3, k + 4)]
    cloth = st.bpy.data.materials.get('leafCloth') or st.material('leafCloth', image=st.CACHE / 'stripesRed.png', roughness=0.8, double=True)
    return [*post_pair(name, 2.1, 1.62), beam, st.add_mesh(f'{name}_flags', np.array(v), st.facing(np.array(v), tri, V(0, -1, 0)), cloth, np.array(n), np.array(c), np.array(uv))]


def smile(name, field, at, wide):
    """Round friendly eyes and a crooked grin on the front of a body."""
    x0, _, z0 = at
    parts = []
    skin = lambda x, z: float(on_surface(field, np.array([x], np.float32), np.array([z], np.float32), off=0.0)[0])
    def lump(shape, colour, tris, tag):
        _, low, high = shape
        f = Field(low - 0.02, high + 0.02, max(0.006, float((high - low).min()) / 11))
        f.add(shape)
        parts.append(st.sculpted(f'{name}_{tag}', f, toy('toyShiny', 0.25), tris, lambda v: np.tile(st.linear(colour), (len(v), 1))))
    e = wide * 0.30
    for s in (-1, 1):
        x, z = x0 + s * wide * 0.42, z0 + wide * 0.38
        y = skin(x, z)
        lump(egg((x, y, z), (e, e * 0.55, e * 1.18)), '#ffffff', 220, f'white{s}')
        lump(egg((x - s * e * 0.18, y - e * 0.44, z + e * 0.05), (e * 0.46, e * 0.24, e * 0.58)), '#2a2140', 130, f'pupil{s}')
        lump(ball((x - s * e * 0.18 + e * 0.16, y - e * 0.64, z + e * 0.32), e * 0.15), '#ffffff', 50, f'shine{s}')
        lump(egg((x0 + s * wide * 0.88, skin(x0 + s * wide * 0.88, z0 - wide * 0.05), z0 - wide * 0.05), (e * 0.6, e * 0.25, e * 0.42)), '#ff9f86', 90, f'cheek{s}')
    path = [(x0 + wide * t, skin(x0 + wide * t, z0 - wide * (0.30 - 0.32 * abs(t) ** 1.6 - 0.06 * t)) - 0.006, z0 - wide * (0.30 - 0.32 * abs(t) ** 1.6 - 0.06 * t)) for t in (-0.62, -0.35, 0, 0.35, 0.66)]
    f = Field(np.array(path).min(0) - 0.12, np.array(path).max(0) + 0.12, 0.012)
    f.add(tube(path, [0.022, 0.035, 0.042, 0.035, 0.022], 7))
    parts.append(st.sculpted(f'{name}_grin', f, toy('toyShiny', 0.25), 260, lambda v: np.tile(st.linear('#7c2134'), (len(v), 1))))
    return parts


def bonker(name):
    """Step aside. A roly-poly toy that never falls over and finds all of this very funny."""
    f = Field((-0.85, -0.85, -0.05), (0.85, 0.85, 1.6), 0.026)
    f.add(egg((0, 0, 0.56), (0.70, 0.70, 0.58)))
    f.add(ball((0, 0, 1.12), 0.42), 0.20)
    around = lambda v: np.stack([np.arctan2(v[:, 0], -v[:, 1]) / np.pi, v[:, 2] / 0.62 + 0.10], 1)
    body = st.sculpted(f'{name}_body', f, warning(), 1200, painted(-0.05, 0.9, '#a08fb8'), around)
    h = Field((-0.4, -0.4, 1.3), (0.4, 0.4, 1.95), 0.016)
    h.add(cone((0, 0.02, 1.47), (0.07, 0.05, 1.76), 0.20, 0.035))
    h.add(disc((0, 0.01, 1.455), 0.27, 0.030, 0.026), 0.03)
    h.add(ball((0.08, 0.05, 1.82), 0.070), 0.01)
    return [body, st.sculpted(f'{name}_hat', h, toy(), 420, lambda v: np.where(v[:, 2:] > 1.755, st.linear(WHITE), st.linear(BLUE) * (0.8 + 0.3 * (v[:, 2:] - 1.4)))), *smile(name, f, (0, 0, 1.10), 0.34)]


def cart(name):
    """Two lanes are full. A market cart under a striped awning, loaded with pumpkins."""
    craft.rng = np.random.default_rng(12)
    m = Mesh()
    for z in (0.52, 0.72):
        for y in (-0.52, 0.52):
            m.timber((-1.18, y, z), (1.18, y, z), 0.19, 0.06, '#ffd9a0', (0, np.sign(y), 0), pieces=3)
        for x in (-1.2, 1.2):
            m.timber((x, -0.52, z), (x, 0.52, z), 0.19, 0.06, '#ffd9a0', (np.sign(x), 0, 0), pieces=1)
    for i in range(6):
        m.timber((-1.2 + 0.2 + i * 0.4, -0.52, 0.46), (-1.0 + i * 0.4, 0.52, 0.46), 0.38, 0.05, '#e9b877', (0, 0, 1), pieces=1)
    for x in (-1.12, 1.12):
        for y in (-0.46, 0.46):
            m.timber((x, y, 0.4), (x, y, 1.72 if y < 0 else 1.98), 0.08, 0.08, '#fff3dd', pieces=2, wobble=0.006)
    wheels = Field((-1.1, -0.75, -0.02), (1.1, 0.75, 0.78), 0.018)
    for x in (-0.72, 0.72):
        for y in (-0.62, 0.62):
            wheels.add(ring((x, y, 0.34), 0.29, 0.050, (90, 0, 0)))
            wheels.add(disc((x, y, 0.34), 0.085, 0.07, 0.02, (90, 0, 0)))
            for i in range(3):
                a = i * np.pi / 3 + 0.3
                d = V(np.cos(a), 0, np.sin(a)) * 0.28
                wheels.add(cone(V(x, y, 0.34) - d, V(x, y, 0.34) + d, 0.026, 0.026), 0.02)
    # The awning: a bent sheet with a scalloped edge.
    nx, ny = 24, 7
    v, uv, tri, c = [], [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            s, t = i / nx, j / ny
            sag = 0.05 * np.sin(np.pi * t) + 0.03 * abs(np.sin(s * np.pi * 6)) * (1 - t)
            drop = 0.17 if j == 0 else 0.0
            v.append(V(-1.42 + 2.84 * s, -0.86 + 1.46 * max(0, (t * ny - 1) / (ny - 1)) - 0.02 * drop, 1.62 + 0.46 * max(0, (t * ny - 1) / (ny - 1)) - sag - drop * (0.7 + 0.5 * abs(np.sin(s * np.pi * 6)))))
            uv.append((t, s * 3.0 + 0.25))
            c.append(V(1, 1, 1) * (0.85 + 0.15 * t))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            tri += [(a, a + 1, a + nx + 2), (a, a + nx + 2, a + nx + 1)]
    v = np.array(v, np.float32)
    normal = np.tile(V(0, -0.35, 0.94), (len(v), 1))
    cloth = st.bpy.data.materials.get('leafCloth') or st.material('leafCloth', image=st.CACHE / 'stripesRed.png', roughness=0.8, double=True)
    p = Field((-1.2, -0.6, 0.45), (1.2, 0.6, 1.35), 0.022)
    spots = [(-0.78, -0.10, 0.84, 0.33), (-0.10, -0.08, 0.86, 0.35), (0.62, -0.10, 0.84, 0.33), (-0.46, 0.2, 1.02, 0.27), (0.28, 0.18, 1.06, 0.30), (0.95, 0.2, 0.84, 0.22)]
    ribs = lambda x, y, r: (lambda q: r)
    for x, y, z, r in spots:
        shape = egg((x, y, z), (r, r, r * 0.80))
        fn = shape[0]
        p.add(((lambda q, fn=fn, x=x, y=y, r=r: fn(q) + 0.10 * r * (1 - np.abs(np.cos(np.arctan2(q[..., 1] - y, q[..., 0] - x) * 4)))), shape[1], shape[2]), 0.015)
    stems = Field((-1.2, -0.6, 0.9), (1.2, 0.6, 1.5), 0.016)
    for x, y, z, r in spots:
        stems.add(tube([(x, y, z + r * 0.62), (x + 0.02, y, z + r * 0.95), (x + 0.07, y - 0.02, z + r * 1.12)], [0.045, 0.032, 0.028], 5))
    return [m.build(f'{name}_wood', whitewood()), st.sculpted(f'{name}_wheels', wheels, toy(), 1200, paint(BLUE, 0, 0.7)),
            st.add_mesh(f'{name}_awning', v, tri, cloth, normal, np.array(c), np.array(uv)),
            st.sculpted(f'{name}_pumpkins', p, toy(), 1300, paint('#ffae42', 0.4, 0.9, 0.88)), st.sculpted(f'{name}_stems', stems, toy(), 260, paint('#5f9a3f', 0.9, 1.4))]


def swing_frame(name):
    parts = post_pair(name, 2.15, 2.85, 0.12)
    f = Field((-2.3, -0.2, 2.6), (2.3, 0.2, 3.0), 0.022)
    f.add(tube([(-2.05, 0, 2.76), (0, 0, 2.86), (2.05, 0, 2.76)], [0.09, 0.10, 0.09], 9))
    return [*parts, st.sculpted(f'{name}_beam', f, toy(), 420, paint(TEAL, 2.6, 2.95))]


def swing_bag(name):
    """Step to the other side. A padded bag on a rope; the origin is where the rope is tied."""
    f = Field((-0.62, -0.62, -2.62), (0.62, 0.62, -1.0), 0.026)
    f.add(egg((0, 0, -1.92), (0.52, 0.52, 0.62)))
    f.add(cone((0, 0, -1.45), (0, 0, -1.22), 0.26, 0.11), 0.12)
    bag = st.sculpted(f'{name}_body', f, warning(), 900, painted(-2.6, -1.3, '#a08fb8'), lambda v: np.stack([np.arctan2(v[:, 0], -v[:, 1]) / np.pi, v[:, 2] / 0.62], 1))
    r = Field((-0.15, -0.15, -1.35), (0.15, 0.15, 0.08), 0.012)
    r.add(cone((0, 0, 0), (0, 0, -1.25), 0.032, 0.032))
    r.displace(lambda p: 0.006 * np.sin(p[:, 2] * 90 + np.arctan2(p[:, 1], p[:, 0])))
    r.add(ring((0, 0, -1.2), 0.095, 0.035), 0.02)
    return [bag, st.sculpted(f'{name}_rope', r, toy(), 340, paint('#e3bd84', -1.3, 0)), *smile(name, f, (0, 0, -1.88), 0.36)]


# --- rewards and gates -------------------------------------------------------------------------------------------
def coin(name):
    """A sun with a swirl. Fat enough to look good while it turns."""
    f = Field((-0.34, -0.1, -0.34), (0.34, 0.1, 0.34), 0.0085)
    f.add(disc((0, 0, 0), 0.275, 0.050, 0.03, (90, 0, 0)))
    for s in (-1, 1):
        f.cut(disc((0, s * 0.062, 0), 0.215, 0.026, 0.012, (90, 0, 0)), 0.01)
        turn = [(np.cos(a) * r * s, s * 0.036, np.sin(a) * r) for a, r in zip(np.linspace(0.4, 4.1 * np.pi / 1.45, 10), np.linspace(0.155, 0.02, 10))]
        f.add(tube(turn, [0.030, 0.026, 0.020], 5), 0.008)
    gold = st.material('gold', roughness=0.28, metal=0.35, glow='#ff9d1a', glow_strength=0.22)
    return [st.sculpted(name, f, gold, 760, lambda v: st.linear(YELLOW) * (0.72 + 0.28 * np.clip(np.abs(v[:, 1:2]) / 0.045, 0, 1)))]


def finish_gate(name):
    parts = post_pair(name, 2.75, 3.3, 0.0)
    n = 28
    v, uv, tri, c = [], [], [], []
    for j in range(5):
        for i in range(n + 1):
            s, t = i / n, j / 4
            v.append(V(-2.72 + 5.44 * s, -0.12 - 0.05 * np.sin(s * 9) * (1 - t * 0.5), 2.42 + 0.82 * t - 0.24 * (4 * (s - 0.5) ** 2 - 1) * -0.6 - 0.12))
            uv.append((s * 4, t * 0.62))
            c.append(V(1, 1, 1) * (0.84 + 0.16 * t))
    for j in range(4):
        for i in range(n):
            a = j * (n + 1) + i
            tri += [(a, a + 1, a + n + 2), (a, a + n + 2, a + n + 1)]
    img = Image.new('RGB', (256, 256), tuple(int(255 * x) for x in nature.srgb(WHITE)))
    d = ImageDraw.Draw(img)
    for a in range(8):
        for b in range(8):
            if (a + b) % 2:
                d.rectangle([a * 32, b * 32, a * 32 + 31, b * 32 + 31], fill=tuple(int(255 * x) for x in nature.srgb(TEAL)))
    path = st.CACHE / 'checker.png'
    img.filter(ImageFilter.GaussianBlur(0.7)).save(path)
    banner = st.add_mesh(f'{name}_banner', np.array(v, np.float32), tri, st.material('leafBanner', image=path, roughness=0.8, double=True), np.tile(V(0, -1, 0), (len(v), 1)), np.array(c), np.array(uv))
    f = Field((-0.7, -0.4, 2.9), (0.7, 0.2, 4.2), 0.02)
    star = []
    for i in range(5):
        a = np.pi / 2 + i * 2 * np.pi / 5
        star.append(cone((0, -0.1, 3.52), (np.cos(a) * 0.42, -0.1, 3.52 + np.sin(a) * 0.42), 0.17, 0.045))
    for s in star:
        f.add(s, 0.05)
    return [*parts, banner, st.sculpted(f'{name}_star', f, toy('toyShiny', 0.25), 700, paint(YELLOW, 2.9, 3.9, 0.8))]


# --- countryside -------------------------------------------------------------------------------------------------
nature.LEAVES.update({
    'puff': ('#2f8f58', '#5cc06a', '#a6e07a', '#d9f29a', 'round', 11),
    'lime': ('#5a9e3a', '#93d14e', '#d3ee7c', '#fff3a0', 'round', 12),
    'blossom': ('#d8668f', '#ff9dba', '#ffd3df', '#ffffff', 'round', 13),
})
CORES = {'puff': ('#2d8553', '#58b868'), 'lime': ('#579638', '#8ccb4c'), 'blossom': ('#c95f88', '#f893b2')}


def puff(name, seed, leaf, height=3.6, tiers=1, far=False):
    """A round tree, clipped by a gardener who likes ice cream."""
    rng = np.random.default_rng(seed)
    f = Field((-0.7, -0.7, -0.15), (0.7, 0.7, height * 0.72), 0.03)
    f.add(tube([(0, 0, -0.1), (0.07, 0.02, height * 0.22), (-0.04, 0, height * 0.45), (0.02, 0, height * 0.66)], [0.21, 0.135, 0.115, 0.09], 8))
    for i in range(5):
        a = i * 1.257 + 0.4
        d = V(np.cos(a), np.sin(a), 0)
        f.add(tube([d * 0.08 + V(0, 0, 0.26), d * 0.22 + V(0, 0, 0.07), d * 0.40 + V(0, 0, -0.05)], [0.10, 0.075, 0.03], 5), 0.07)
    trunk = tube_uv(st.sculpted(f'{name}_trunk', f, nature.bark_mat(), 150 if far else 380, painted(-0.1, height * 0.5, '#a88f8a', '#ffe9cf')), 1.1)
    blobs = []
    for i in range(tiers):
        r = (1.12 if tiers == 1 else 0.98 - i * 0.24)
        z = height * 0.72 + (0 if i == 0 else 0.98 * i)
        blobs += [((0, 0, z), r)] + [((np.cos(a) * r * 0.42, np.sin(a) * r * 0.42, z - r * 0.18 + 0.1 * np.sin(a * 2)), r * 0.72) for a in (0.4 + i, 2.5 + i, 4.6 + i)]
    low, high = min(b[0][2] - b[1] for b in blobs), max(b[0][2] + b[1] for b in blobs)
    leaves = cards(f'{name}_leaves', blobs, 9 if far else 24, 0.52 if far else 0.30, nature.leaf_mat(leaf), seed, low, high, '#8fa3b8')
    core = Field((-1.7, -1.7, low - 0.1), (1.7, 1.7, high + 0.1), 0.06)
    for c, r in blobs:
        core.add(ball(c, r * 0.80), 0.15)
    return [trunk, leaves, st.sculpted(f'{name}_core', core, st.bpy.data.materials.get('leafCore') or st.material('leafCore', roughness=1), 140 if far else 360, painted(low, high, *CORES[leaf]))]


def sunflower(name, seed=2):
    rng = np.random.default_rng(seed)
    v, f, c, n = [], [], [], []
    def fan(points, colours, normal, flip=False):
        k = len(v)
        v.extend(points), c.extend(colours), n.extend([normal / np.linalg.norm(normal)] * len(points))
        f.extend([(k, k + i + 1, k + i) if flip else (k, k + i, k + i + 1) for i in range(1, len(points) - 1)])
    for x, y, h, size, lean in ((0, 0, 1.75, 0.34, 0.10), (0.42, 0.16, 1.32, 0.27, -0.14), (-0.40, 0.10, 1.12, 0.24, 0.06)):
        top = V(x + lean, y - 0.08, h)
        w = 0.026
        fan([V(x - w, y, -0.05), V(x + w, y, -0.05), top + V(w, 0.06, 0), top + V(-w, 0.06, 0)], [st.linear('#4f8f3c')] * 2 + [st.linear('#86c455')] * 2, V(0, -0.8, 0.6))
        for i, z in enumerate((0.35, 0.62)):
            for s in (-1, 1):
                a = V(x + lean * z, y, h * z * 0.75)
                q = V(s * 0.8, -0.5 + i * 0.4, 0.25)
                fan([a, a + q * 0.18 + V(0, -0.07, 0.03), a + q * 0.42 + V(0, 0, -0.02), a + q * 0.18 + V(0, 0.09, 0.03)], [st.linear('#5da345'), st.linear('#7cc655'), st.linear('#a4dc6c'), st.linear('#6fb84c')], V(0, -0.3, 1))
        face = V(0.05 * lean, -0.94, 0.34)
        side = np.cross(face, V(0, 0, 1))
        side /= np.linalg.norm(side)
        up = np.cross(side, face)
        for layer in range(2):
            for i in range(13):
                a = (i + layer * 0.5) * 2 * np.pi / 13
                d, q = side * np.cos(a) + up * np.sin(a), -side * np.sin(a) + up * np.cos(a)
                r = size * rng.uniform(0.92, 1.1)
                fan([top + d * r * 0.36, top + d * r * 0.70 + q * r * 0.17 + face * 0.02, top + d * r * 1.05 - face * 0.03, top + d * r * 0.70 - q * r * 0.17 + face * 0.02],
                    [st.linear('#f09a1c'), st.linear('#ffc928'), st.linear('#ffe25a'), st.linear('#ffc928')], face * 0.9 + d * 0.3 + V(0, 0, 0.2))
        for r, z, col in ((0.46, 0.035, '#7a4a22'), (0.26, 0.06, '#a86b2c')):
            ringed = [top + face * (z + 0.03)] + [top + face * z + (side * np.cos(a) + up * np.sin(a)) * size * r for a in np.linspace(0, 2 * np.pi, 13)]
            fan(ringed, [st.linear(col) * 1.2] + [st.linear(col)] * 13, face + V(0, 0, 0.2))
    return [st.add_mesh(name, np.array(v), f, st.bpy.data.materials.get('petals') or st.material('petals', roughness=0.8, double=True), np.array(n), np.array(c))]


def hay(name):
    f = Field((-0.75, -0.65, -0.05), (0.75, 0.65, 1.25), 0.026)
    f.add(disc((0, 0, 0.56), 0.56, 0.60, 0.10, (0, 90, 0)))
    f.displace(lambda p: 0.014 * noise(p, 13, 3) + 0.010 * np.sin(np.arctan2(p[:, 1], p[:, 2] - 0.56) * 26 + noise(p, 4, 5) * 3) * (np.abs(p[:, 0]) < 0.55) + 0.012 * np.sin(np.hypot(p[:, 1], p[:, 2] - 0.56) * 60) * (np.abs(p[:, 0]) >= 0.55))
    def colour(v):
        band = (np.abs(np.abs(v[:, 0]) - 0.28) < 0.03)[:, None]
        return np.where(band, st.linear('#d9824a'), st.linear('#ffd877') * (0.82 + 0.18 * noise(v, 17, 8)[:, None])) * (0.74 + 0.26 * np.clip(v[:, 2:] / 0.9, 0, 1))
    return [st.sculpted(name, f, toy('straw', 0.95), 900, colour)]


def picket(name):
    craft.rng = np.random.default_rng(3)
    m = Mesh()
    for i in range(6):
        x = i * 0.36 - 0.9
        h = 0.72 + 0.03 * (i % 2)
        m.timber((x, 0, -0.1), (x + craft.rng.uniform(-0.015, 0.015), 0, h), 0.15, 0.045, '#ffffff', pieces=1, tip=0.35 if False else 0.8)
    for z in (0.22, 0.52):
        m.timber((-1.1, 0.04, z), (1.1, 0.04, z), 0.09, 0.05, '#f4eef8', pieces=2, wobble=0.006)
    return [m.build(f'{name}_wood', whitewood())]


def windmill(name):
    """Without its sails, which turn on their own."""
    f = Field((-2.3, -2.3, -0.2), (2.3, 2.3, 7.4), 0.075)
    f.add((lambda p: (np.linalg.norm(p[..., :2], axis=-1) - (1.95 - 0.16 * p[..., 2]) - 0.0) * 0.97, V(-2.2, -2.2, -0.2), V(2.2, 2.2, 5.7)))
    f.keep(box((0, 0, 2.7), (3, 3, 2.9), 0.1), 0.05)
    walls = tube_uv(st.sculpted(f'{name}_walls', f, limewash(), 700, lambda v: np.where((np.abs(v[:, 2:] - 0.4) < 0.5), st.linear('#7fb7e8'), st.linear('#fff3dc')) * (0.8 + 0.2 * np.clip(v[:, 2:] / 3, 0, 1))), 2.2)
    g = Field((-1.7, -1.9, 5.2), (1.7, 1.7, 7.6), 0.05)
    g.add(egg((0, 0.05, 5.55), (1.36, 1.42, 1.45)))
    g.keep(box((0, 0, 6.5), (3, 3, 1.02), 0.08), 0.05)
    g.add(disc((0, 0, 5.55), 1.36, 0.09, 0.05), 0.04)
    g.add(cone((0, -1.0, 6.1), (0, -1.75, 6.15), 0.20, 0.13), 0.05)
    g.add(ball((0, 0.05, 7.04), 0.13), 0.05)
    d = Field((-0.9, -2.3, -0.2), (0.9, -1.2, 4.6), 0.035)
    d.add(box((0, -1.86, 0.78), (0.46, 0.18, 0.86), 0.06))
    d.add(disc((0, -1.80, 1.62), 0.46, 0.18, 0.04, (90, 0, 0)), 0.03)
    for z, r in ((3.0, 0.34), (4.4, 0.28)):
        d.add(disc((0, -1.50 + (z - 3.0) * 0.16, z), r, 0.12, 0.04, (90, 0, 0)))
    return [walls, st.sculpted(f'{name}_cap', g, toy(), 700, paint(BLUE, 5.3, 7.0, 0.7)), st.sculpted(f'{name}_door', d, toy(), 520, lambda v: np.where(v[:, 2:] < 2.3, st.linear('#ffc05a'), st.linear('#6b5aa0')))]


def sails(name):
    """The four sails. They turn around the origin and look towards the front."""
    m = Mesh()
    v, uv, tri, c = [], [], [], []
    for i in range(4):
        a = i * np.pi / 2
        d, q = V(np.cos(a), 0, np.sin(a)), V(-np.sin(a), 0, np.cos(a))
        m.timber(d * 0.1, d * 3.5, 0.16, 0.12, '#fff3dd', pieces=2)
        for k in range(6):
            m.timber(d * (0.95 + k * 0.48) - q * 0.02, d * (0.95 + k * 0.48) + q * 0.92, 0.06, 0.05, '#fff3dd', pieces=1)
        m.timber(d * 0.95 + q * 0.92, d * 3.35 + q * 0.92, 0.06, 0.05, '#fff3dd', pieces=1)
        k = len(v)
        for j in range(7):
            for w in (0.06, 0.48, 0.90):
                v.append(d * (0.92 + 2.46 * j / 6) + q * w + V(0, 0.05 + 0.07 * np.sin(w * 3.4), 0))
                uv.append((w, j / 6 * 2))
                c.append(V(1, 1, 1))
        for j in range(6):
            for w in range(2):
                p = k + j * 3 + w
                tri += [(p, p + 1, p + 4), (p, p + 4, p + 3)]
    f = Field((-0.4, -0.35, -0.4), (0.4, 0.25, 0.4), 0.03)
    f.add(egg((0, -0.05, 0), (0.28, 0.22, 0.28)))
    stripes('stripesSun', YELLOW, WHITE, 3)
    cloth = st.material('leafSail', image=st.CACHE / 'stripesSun.png', roughness=0.85, double=True)
    return [m.build(f'{name}_wood', whitewood()), st.add_mesh(f'{name}_cloth', np.array(v), st.facing(np.array(v), tri, V(0, -1, 0)), cloth, np.tile(V(0, -1, 0), (len(v), 1)), np.array(c), np.array(uv)),
            st.sculpted(f'{name}_hub', f, toy(), 160, paint(RED, -0.3, 0.3))]


def balloon(name):
    f = Field((-2.6, -2.6, -0.2), (2.6, 2.6, 6.2), 0.11)
    f.add(ball((0, 0, 3.7), 2.25))
    f.add(cone((0, 0, 2.6), (0, 0, 0.95), 1.55, 0.42), 0.5)
    f.displace(lambda p: -0.05 * (1 - np.abs(np.cos(np.arctan2(p[:, 1], p[:, 0]) * 6))))
    stripes('stripesSky', '#ff8fb0', '#fff6ea', 4)
    skin = st.sculpted(f'{name}_skin', f, st.bpy.data.materials['stripesSky'], 1100, painted(0.4, 4.5, '#b8a8d8'), lambda v: np.stack([v[:, 2] * 0.1, np.arctan2(v[:, 1], v[:, 0]) / np.pi * 3], 1))
    b = Field((-0.6, -0.6, -1.0), (0.6, 0.6, 0.9), 0.03)
    b.add(box((0, 0, -0.55), (0.40, 0.40, 0.32), 0.10))
    b.cut(box((0, 0, -0.2), (0.32, 0.32, 0.3), 0.06))
    for x in (-0.34, 0.34):
        for y in (-0.34, 0.34):
            b.add(cone((x, y, -0.3), (x * 0.95, y * 0.95, 0.72), 0.02, 0.02))
    return [skin, st.sculpted(f'{name}_basket', b, toy(), 420, lambda v: st.linear('#d79a5a') * (0.8 + 0.2 * np.sin(v[:, 2:] * 60)))]


HAZARDS = {'log': log, 'bar': bar, 'bonker': bonker, 'cart': cart, 'swing-frame': swing_frame, 'swing-bag': swing_bag, 'coin': coin, 'finish': finish_gate}


def countryside():
    out = {}
    for key, args in {'puff-a': (1, 'puff'), 'puff-b': (2, 'lime', 3.3, 2), 'puff-c': (3, 'blossom', 3.2)}.items():
        out[key] = puff(key, *args)
        out[f'{key}-far'] = puff(f'{key}-far', *args, far=True)
    out.update({'sunflower': sunflower('sunflower'), 'hay': hay('hay'), 'picket': picket('picket'), 'windmill': windmill('windmill'), 'windmill-sails': sails('sails'), 'balloon': balloon('balloon')})
    plain_surface, houses.surface = houses.surface, lambda name, **more: {'slate': tiles, 'plaster': limewash}.get(name, lambda: surface(name))()
    house = House(3.0, 2.7, 2.0, 1.9, 0.8, slate='#ffffff', plaster='#fff0d2', door=-0.6, seed=8).all('cottage')
    houses.surface = plain_surface
    out['cottage'] = [o for parts in house.values() for o in parts]
    return out


plain_bake = st.bake_ao


def gentle_bake(objects, *args, **more):
    """Thin boards see mostly themselves, so the baked shadow would turn white wood grey."""
    plain_bake(objects, *args, **more)
    for o in objects:
        if o.data.materials[0].name == 'whitewood':
            c = np.clip(st.get_colours(o), 0, 1)
            st.set_colours(o, (c / np.maximum(c.max(1, keepdims=True), 1e-4)) ** 0.4 * V(1.0, 0.97, 0.90) * np.clip(c.max(1, keepdims=True), 0, 1) ** 0.25)


st.bake_ao = gentle_bake

if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if which in ('all', 'hazards'):
        st.reset()
        empties = craft.finish('dash', {k: fn(k) for k, fn in HAZARDS.items()}, ao=0.6, distance=0.45)
        for (name, e), at in zip(empties.items(), ((0, 0, 0), (0, 3.2, 0), (3.1, 0, 0), (5.2, 0, 0), (5.4, 3.4, 0), (5.4, 3.4, 2.8), (7.5, 0, 0.8), (11, 3, 0))):
            e.location = at
        st.light(power=4.2, sun=(40, 0, 30), strength=0.9, colour='#fff1d0')
        st.shoot('dash', (4.4, 0, 1.3), 16.5, [(0, 10)], 1900, 760, 50, 24, '#f6d797')
    if which in ('all', 'countryside'):
        st.reset()
        empties = craft.finish('sunny', countryside(), ao=0.6)
        x = 0
        for name, e in empties.items():
            if name.endswith('-far'):
                e.location = (0, 40, 0)
                continue
            wide = {'windmill': 5, 'balloon': 5.4, 'cottage': 4.4, 'puff-a': 3, 'puff-b': 3, 'puff-c': 3, 'windmill-sails': 0}.get(name, 1.7)
            e.location = (x - 2.6, -1.9, 6.15) if name == 'windmill-sails' else (x + wide / 2, 0, 1 if name == 'balloon' else 0)
            x += wide
        st.light(power=4.2, sun=(40, 0, 30), strength=0.9, colour='#fff1d0')
        st.shoot('sunny', (x / 2, 0, 3.2), x * 1.2, [(0, 8)], 1900, 640, 50, 24, '#8fd14f')
