"""Gloomlings: naughty puddles of storm ink that wear what they have stolen. And the tools of the three kinds of mages."""
import sys

import numpy as np
from PIL import Image, ImageDraw

import craft
import studio as st
from craft import Mesh, surface
from hero import grid_faces
from houses import OAK, PALE, glow, lantern, metal, plain
from nature import box_uv, tube_uv
from sculpt import Field, V, ball, box, cone, curve, disc, egg, noise, ring, tube

INK, DEEP = '#7c4a86', '#33213f'
MOUTHS = ['grin', 'oh', 'grit', 'laugh']


def ink():
    return st.bpy.data.materials.get('ink') or st.material('ink', roughness=0.32)


def mouth_material():
    found = st.bpy.data.materials.get('gloomMouth')
    if found:
        return found
    n, k = 256, 3
    s = n * k
    sheet = Image.new('RGBA', (n * 2, n * 2), (0, 0, 0, 0))
    dark, tooth, tongue = (30, 12, 36, 255), (255, 246, 214, 255), (206, 92, 150, 255)
    smooth = lambda pts: [tuple(p) for p in curve([(x, y, 0) for x, y in pts], 12)[:, :2] * s]
    for i, name in enumerate(MOUTHS):
        img = Image.new('RGBA', (s, s), (*dark[:3], 0))
        fill = Image.new('RGBA', (s, s), dark)
        d = ImageDraw.Draw(fill)
        tri = lambda x, y, w, h: d.polygon([(x * s, y * s), ((x + w) * s, y * s), ((x + w * 0.5) * s, (y + h) * s)], fill=tooth)
        if name == 'grin':
            shape = smooth([(0.08, 0.34), (0.30, 0.47), (0.5, 0.50), (0.70, 0.47), (0.92, 0.34)]) + smooth([(0.92, 0.34), (0.78, 0.66), (0.5, 0.80), (0.22, 0.66), (0.08, 0.34)])
            d.ellipse([0.34 * s, 0.66 * s, 0.70 * s, 0.95 * s], fill=tongue)
            tri(0.24, 0.42, 0.13, 0.17)
            tri(0.62, 0.45, 0.11, 0.13)
        elif name == 'oh':
            shape = smooth([(0.33, 0.52), (0.38, 0.34), (0.5, 0.28), (0.62, 0.34), (0.67, 0.52)]) + smooth([(0.67, 0.52), (0.62, 0.72), (0.5, 0.78), (0.38, 0.72), (0.33, 0.52)])
            tri(0.45, 0.27, 0.10, 0.13)
        elif name == 'grit':
            shape = smooth([(0.14, 0.44), (0.5, 0.38), (0.86, 0.44)]) + smooth([(0.86, 0.44), (0.84, 0.66), (0.5, 0.66), (0.16, 0.66), (0.14, 0.44)])
            d.rectangle([0, 0.38 * s, s, 0.70 * s], fill=tooth)
            for x in (0.27, 0.40, 0.53, 0.66, 0.78):
                d.line([(x * s, 0.3 * s), (x * s, 0.8 * s)], fill=dark, width=int(0.02 * s))
            d.line([(0, 0.53 * s), (s, 0.54 * s)], fill=dark, width=int(0.022 * s))
        else:
            shape = smooth([(0.10, 0.28), (0.5, 0.36), (0.90, 0.28)]) + smooth([(0.90, 0.28), (0.80, 0.74), (0.5, 0.92), (0.20, 0.74), (0.10, 0.28)])
            d.ellipse([0.30 * s, 0.62 * s, 0.70 * s, 1.05 * s], fill=tongue)
            tri(0.26, 0.29, 0.13, 0.16)
            tri(0.60, 0.30, 0.13, 0.16)
        mask = Image.new('L', (s, s), 0)
        ImageDraw.Draw(mask).polygon(shape, fill=255)
        img.paste(fill, (0, 0), mask)
        ImageDraw.Draw(img).line(shape + shape[:1], fill=dark, width=int(0.03 * s), joint='curve')
        sheet.paste(img.resize((n, n), Image.LANCZOS), ((i % 2) * n, (i // 2) * n))
    path = st.CACHE / 'gloom_mouth.png'
    sheet.save(path)
    return st.material('gloomMouth', image=path, roughness=0.5, alpha=True)


def on_surface(field, x, z, start=-3.0, off=0.004):
    """Walks towards the back until the body is reached."""
    y = np.full_like(x, max(start, field.low[1]))
    for _ in range(120):
        d = field.sample(np.stack([x, y, z], 1))
        y += np.clip(d - off, -0.03, 0.05) * 0.8
    return y


def mouth(name, field, z, wide, high):
    n = 11
    u, w = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n), indexing='xy')
    x, h = (u.ravel() * wide).astype(np.float32), (z + w.ravel() * high).astype(np.float32)
    p = np.stack([x, on_surface(field, x, h), h], 1)
    uv = np.stack([(u.ravel() + 1) / 4, 0.5 + (w.ravel() + 1) / 4], 1)
    return st.add_mesh(f'{name}_mouth', p, st.facing(p, grid_faces(n, n), V(0, -1, 0)), mouth_material(), uv=uv)


def eye(name, field, x, z, r, tilt=18):
    """Glowing lime eye with a dark pupil and a naughty lid."""
    y = float(on_surface(field, np.array([x], np.float32), np.array([z], np.float32))[0]) + r * 0.35
    s = 1 if x > 0 else -1
    parts = []
    def lump(shape, colour, tris, mat, tag):
        fn, low, high = shape
        f = Field(low - 0.02, high + 0.02, r / 9)
        f.add(shape)
        parts.append(st.sculpted(f'{name}_{tag}', f, mat, tris, lambda v: np.tile(st.linear(colour), (len(v), 1))))
    white = st.bpy.data.materials.get('glowGloom') or st.material('glowGloom', roughness=0.25, glow='#d8ff5a', glow_strength=0.5)
    lump(egg((x, y, z), (r, r * 0.72, r * 1.12)), '#eaff9a', 220, white, 'ball')
    lump(egg((x - s * r * 0.16, y - r * 0.58, z - r * 0.02), (r * 0.42, r * 0.22, r * 0.55)), '#1d0f26', 110, ink(), 'pupil')
    lump(ball((x - s * r * 0.16 + r * 0.16, y - r * 0.80, z + r * 0.24), r * 0.13), '#ffffff', 50, white, 'shine')
    lid = Field(V(x, y, z) - r * 1.6, V(x, y, z) + r * 1.6, r / 9)
    lid.add(egg((x, y + r * 0.05, z), (r * 1.13, r * 0.90, r * 1.24)))
    t = -np.radians(tilt) * s
    normal = V(-np.sin(t), -0.12, -np.cos(t))
    lid.keep((lambda p: (p - V(x, y, z + r * 0.42)) @ normal, None, None), r * 0.12)
    parts.append(st.sculpted(f'{name}_lid', lid, ink(), 200, lambda v: np.tile(st.linear('#8d5798'), (len(v), 1))))
    return parts


def ink_colour(f, low, high, seed=1):
    def fn(v):
        t = np.clip((v[:, 2] - low) / (high - low), 0, 1)[:, None]
        n = f.normals(v)
        belly = np.clip(-n[:, 1] * 0.7, 0, 1)[:, None] * np.exp(-(((v[:, 2:] - low) / (high - low) - 0.45) / 0.3) ** 2)
        c = st.linear(DEEP) * (1 - t) + st.linear(INK) * t
        return c * (1 + 0.10 * noise(v, 6 / (high - low), seed)[:, None]) + st.linear('#b27cc0') * belly * 0.35
    return fn


def drop(low, high, h, r, curl=0.10, step=0.018, drips=6, seed=1):
    """The body: a fat drop with a curled tip that stands in its own puddle."""
    rng = np.random.default_rng(seed)
    f = Field(low, high, step)
    f.add(egg((0, 0, h * 0.40), (r, r * 0.90, h * 0.42)))
    f.add(cone((0, 0, h * 0.55), (0.01, 0.02, h * 0.86), r * 0.72, r * 0.22), r * 0.3)
    f.add(tube([(0, 0.01, h * 0.80), (0.03 * h, 0.02, h * 0.96), (curl * h, 0.02, h * 1.06), (curl * h * 2.0, 0.0, h * 1.00)], [r * 0.24, r * 0.15, r * 0.09, r * 0.055], 7), r * 0.12)
    f.add(egg((0, 0, 0.0), (r * 1.30, r * 1.22, h * 0.075)), r * 0.28)
    for i in range(drips):
        a = i * 2 * np.pi / drips + rng.uniform(-0.3, 0.3)
        d = r * rng.uniform(1.15, 1.5)
        f.add(egg((np.cos(a) * d, np.sin(a) * d, 0.0), (r * rng.uniform(0.18, 0.32), r * rng.uniform(0.18, 0.32), h * 0.045)), r * 0.12)
    return f


def arm(name, side, x, z, s, seed=3):
    f = Field((min(0, side * x) - 0.5 * s, -0.5 * s, z - 0.5 * s), (max(0, side * x) + 0.5 * s, 0.4 * s, z + 0.4 * s), 0.02 * s)
    p = V(side * x, -0.05 * s, z)
    end = p + V(side * 0.20, -0.16, -0.10) * s
    f.add(tube([p, p + V(side * 0.14, -0.04, 0.03) * s, end], [0.085 * s, 0.06 * s, 0.075 * s], 6))
    f.add(ball(end, 0.10 * s), 0.05 * s)
    for i in range(3):
        a = (i - 1) * 0.65
        d = V(side * np.cos(a) * 0.7, -0.75, np.sin(a) * 0.9 - 0.15)
        f.add(cone(end, end + d / np.linalg.norm(d) * 0.165 * s, 0.05 * s, 0.030 * s), 0.02 * s)
    return st.sculpted(f'{name}_arm{"R" if side > 0 else "L"}', f, ink(), 420, lambda v: np.tile(st.linear('#6d4078'), (len(v), 1)))


# --- the three small ones ------------------------------------------------------------------------------------------
def bucket(name='bucket'):
    """Wears a tin bucket. Metal attracts lightning."""
    f = drop((-0.62, -0.6, -0.06), (0.62, 0.6, 0.86), 0.62, 0.33, 0.0)
    f.displace(lambda p: 0.008 * noise(p, 9, 2))
    h = Field((-0.45, -0.45, 0.44), (0.45, 0.45, 1.05), 0.012)
    tip = np.radians(9)
    def shell(p):
        q = p - V(0.02, 0.0, 0.76)
        x, z = q[..., 0] * np.cos(tip) + q[..., 2] * np.sin(tip), -q[..., 0] * np.sin(tip) + q[..., 2] * np.cos(tip)
        r = np.hypot(x, q[..., 1])
        wall = np.abs(r - (0.315 - 0.24 * (z + 0.2))) - 0.017
        return np.maximum(np.minimum(wall, np.maximum(np.abs(z - 0.185) - 0.012, r - 0.23)), np.abs(z) - 0.2) * 0.9
    h.add((shell, V(-0.42, -0.42, 0.50), V(0.42, 0.42, 1.03)))
    for z, r in ((0.575, 0.352), (0.90, 0.262)):
        h.add(ring((0.02 - (z - 0.76) * 0.15, 0, z), r, 0.017, (0, 9, 0)), 0.008)
    h.displace(lambda p: -0.010 * np.exp(-((p - V(0.22, -0.2, 0.74)) ** 2).sum(-1) / 0.006))
    handle = Field((-0.5, -0.4, 0.5), (0.5, 0.4, 0.9), 0.012)
    handle.add(tube([(-0.32, 0, 0.73), (-0.30, -0.30, 0.62), (0, -0.40, 0.60), (0.32, -0.30, 0.68), (0.33, 0, 0.80)], [0.012, 0.012, 0.022, 0.012, 0.012], 7))
    tin = metal('tin')
    return {
        'body': [st.sculpted(f'{name}_body', f, ink(), 1500, ink_colour(f, 0, 0.7)), mouth(name, f, 0.235, 0.17, 0.12)],
        'eyes': eye(f'{name}_L', f, -0.125, 0.415, 0.088) + eye(f'{name}_R', f, 0.125, 0.415, 0.088),
        'armL': [arm(name, -1, 0.27, 0.32, 0.8)], 'armR': [arm(name, 1, 0.27, 0.32, 0.8)],
        'hat': [st.sculpted(f'{name}_hat', h, tin, 1100, lambda v: st.linear('#c3cad8') * (1 + 0.18 * noise(v, 7, 4)[:, None])), st.sculpted(f'{name}_handle', handle, tin, 260, plain('#9aa0b0'))],
    }


def haystack(name='straw'):
    """Hides in a bundle of straw. Straw is afraid of fire."""
    f = drop((-0.6, -0.6, -0.06), (0.65, 0.6, 0.80), 0.64, 0.31, 0.0, seed=4)
    straw = Mesh()
    rng = np.random.default_rng(8)
    craft.rng = rng
    tones = ['#f3cf6b', '#e2b24a', '#ffe08c', '#cf9a3c', '#f7d97c']
    for layer, (z, r0, r1, length, n) in enumerate(((0.52, 0.27, 0.50, 0.42, 34), (0.68, 0.17, 0.42, 0.36, 28), (0.82, 0.08, 0.29, 0.30, 20))):
        for i in range(n):
            a = 2 * np.pi * (i + rng.uniform(-0.3, 0.3)) / n
            face = a % (2 * np.pi)
            if layer == 0 and abs(face - 1.5 * np.pi) < 0.75:
                continue  # the face stays free
            out = V(np.cos(a), np.sin(a), 0)
            top = V(0, 0, z + rng.uniform(-0.02, 0.05)) + out * r0
            drop_by = length * rng.uniform(0.8, 1.15)
            end = V(0, 0, z - drop_by * 0.62) + out * (r1 + rng.uniform(-0.03, 0.05))
            if abs(face - 1.5 * np.pi) < 0.8:
                end = V(0, 0, z - drop_by * 0.24) + out * (r1 + 0.02)
            q = np.cross(out, V(0, 0, 1)) * rng.uniform(0.022, 0.036)
            up = _unit(out * 0.7 + V(0, 0, 0.7))
            mid = (top + end) / 2 + up * 0.055
            col = np.stack([st.linear(tones[rng.integers(5)]) * k for k in (0.75, 0.75, 1.0, 1.0, 1.08, 1.08)])
            p = np.array([top - q * 0.7, top + q * 0.7, mid + q, mid - q, end + q * 0.25, end - q * 0.25])
            straw.patch(p, [(0, 1, 2, 3), (3, 2, 4, 5)], np.zeros((6, 2)), col, np.tile(up, (6, 1)))
    for i in range(16):  # the tuft on top
        a = i * 2.4
        out = V(np.cos(a), np.sin(a), 0)
        base, end = V(0, 0, 0.80) + out * 0.03, V(0, 0, 1.06 + rng.uniform(-0.06, 0.05)) + out * rng.uniform(0.05, 0.16)
        q = np.cross(out, V(0, 0, 1)) * 0.026
        col = np.stack([st.linear(tones[rng.integers(5)]) * k for k in (0.7, 0.7, 1.05)])
        straw.patch(np.array([base - q, base + q, end]), [(0, 1, 2)], np.zeros((3, 2)), col, np.tile(_unit(out + V(0, 0, 0.5)), (3, 1)))
    band = Field((-0.3, -0.3, 0.74), (0.3, 0.3, 0.94), 0.012)
    band.add(ring((0, 0, 0.835), 0.115, 0.030, (4, 3, 0)))
    band.add(tube([(0.10, -0.06, 0.83), (0.20, -0.12, 0.80), (0.24, -0.13, 0.72)], [0.02, 0.018, 0.012], 5), 0.01)
    return {
        'body': [st.sculpted(f'{name}_body', f, ink(), 1400, ink_colour(f, 0, 0.7, 5)), mouth(name, f, 0.215, 0.16, 0.115)],
        'eyes': eye(f'{name}_L', f, -0.115, 0.375, 0.082) + eye(f'{name}_R', f, 0.115, 0.375, 0.082),
        'armL': [arm(name, -1, 0.26, 0.28, 0.75)], 'armR': [arm(name, 1, 0.26, 0.28, 0.75)],
        'hat': [straw.build(f'{name}_hat', st.material('straw', roughness=0.9, double=True)), st.sculpted(f'{name}_band', band, st.material('ribbon', roughness=0.8), 240, plain('#d8523a'))],
    }


def _unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def umbrella(name='umbrella'):
    """Floats under a stolen umbrella. A gust of wind carries it away."""
    f = Field((-0.5, -0.5, -0.38), (0.5, 0.5, 0.80), 0.016)
    f.add(egg((0, 0, 0.32), (0.28, 0.26, 0.27)))
    f.add(cone((0, 0, 0.45), (0, 0.0, 0.66), 0.17, 0.06), 0.08)
    for i in range(3):  # a tail of drops instead of a puddle
        f.add(ball((0.03 * (-1) ** i, 0, 0.10 - i * 0.13), 0.13 - i * 0.034), 0.05)
    cloth = Mesh()
    n = 8
    top, rim, ribs = 1.38, 0.62, []
    colours = ['#f06a5a', '#ffe9c9']
    def at(a, s):
        sag = 0.045 * np.cos(a * n) * s
        r = rim * np.sin(s * 1.42) / np.sin(1.42) * (1 - (0.03 if s > 0.9 else 0))
        return V(np.cos(a) * r, np.sin(a) * r, top - 0.36 * (1 - np.cos(s * 1.42)) / (1 - np.cos(1.42)) - sag * 0.6)
    for i in range(n):
        a0 = 2 * np.pi * i / n
        for k in range(3):
            for s0, s1 in ((0.0, 0.4), (0.4, 0.72), (0.72, 1.0)):
                b0, b1 = a0 + 2 * np.pi / n * k / 3, a0 + 2 * np.pi / n * (k + 1) / 3
                p = np.array([at(b0, s0), at(b0, s1), at(b1, s1), at(b1, s0)])
                normals = np.array([_unit(q - V(0, 0, top - 0.75)) for q in p])
                cloth.patch(p, [(0, 1, 2, 3)], np.zeros((4, 2)), st.linear(colours[i % 2]) * np.array([[0.95], [1 - s1 * 0.12], [1 - s1 * 0.12], [0.95]]), normals)
    stick = Field((-0.12, -0.12, 0.4), (0.2, 0.12, 1.52), 0.011)
    stick.add(cone((0, 0, 0.50), (0, 0, 1.47), 0.017, 0.014))
    stick.add(ball((0, 0, 1.40), 0.034), 0.012)
    hand = Field((-0.35, -0.2, 0.35), (0.35, 0.2, 0.85), 0.015)
    hand.add(tube([(0.20, -0.02, 0.44), (0.20, -0.07, 0.60), (0.03, -0.02, 0.66)], [0.06, 0.05, 0.055], 6))
    hand.add(ball((0.0, 0, 0.67), 0.065), 0.03)
    return {
        'body': [st.sculpted(f'{name}_body', f, ink(), 1300, ink_colour(f, -0.3, 0.7, 7)), mouth(name, f, 0.225, 0.135, 0.10)],
        'eyes': eye(f'{name}_L', f, -0.105, 0.375, 0.076) + eye(f'{name}_R', f, 0.105, 0.375, 0.076),
        'armL': [arm(name, -1, 0.23, 0.33, 0.7)], 'armR': [st.sculpted(f'{name}_hand', hand, ink(), 320, plain('#6d4078'))],
        'hat': [cloth.build(f'{name}_hat', st.material('cloth', roughness=0.8, double=True)), st.sculpted(f'{name}_stick', stick, surface('oak'), 260, plain('#caa07a'))],
    }


def boss(name='boss'):
    """Old Grumble. He has put the roof of the bell tower on his head and does not want to give it back."""
    f = drop((-2.2, -2.0, -0.12), (2.2, 2.0, 2.75), 2.15, 1.12, 0.0, 0.05, 9, 11)
    f.add(egg((0, -0.42, 0.72), (0.92, 0.72, 0.55)), 0.25)
    for s in (-1, 1):
        f.add(egg((s * 0.42, -0.88, 1.52), (0.36, 0.20, 0.13), (0, s * 14, 0)), 0.10)  # heavy brows
    f.displace(lambda p: 0.025 * noise(p, 3.5, 2))
    hat = Mesh()
    craft.rng = np.random.default_rng(21)
    base, tip, w = 1.93, 3.25, 1.02
    def at(k, u, v):
        """Four sided roof: side k, along the side u -1..1, height v 0..1."""
        r = w * (1 - v) ** 1.0 + 0.06
        flare = 0.16 * (1 - v) ** 3
        c, s = np.cos(k * np.pi / 2), np.sin(k * np.pi / 2)
        x, y = u * (r + flare), -(r + flare)
        return V(x * c - y * s, x * s + y * c, base + (tip - base) * v)
    for k in range(4):
        out = V(np.sin(k * np.pi / 2), -np.cos(k * np.pi / 2), 0)
        up = _unit(out * (tip - base) + V(0, 0, w))
        for i in range(5):
            count = [6, 5, 4, 3, 2][i]
            for j in range(count):
                u0, u1 = -1 + 2 * j / count + 0.012, -1 + 2 * (j + 1) / count - 0.012
                v0, v1 = i / 5 - 0.03, min(1, (i + 1.3) / 5)
                p = [at(k, u0, v1), at(k, u0, v0) + up * 0.06, at(k, (u0 + u1) / 2, v0 - 0.035) + up * 0.06, at(k, u1, v0) + up * 0.06, at(k, u1, v1)]
                hat.slab(p, 0.045, up, craft.rng.choice(['#ffd9c4', '#ffc9b0', '#fff0e0', '#e9c6d8']), 1.2)
    beams = Mesh()
    for k in range(4):
        beams.timber(at(k, -1.04, 0) - V(0, 0, 0.09), at(k, 1.04, 0) - V(0, 0, 0.09), 0.17, 0.17, OAK, (np.sin(k * np.pi / 2), -np.cos(k * np.pi / 2), 0))
    beams.timber((0, 0, tip - 0.1), (0, 0, tip + 0.55), 0.09, 0.09, OAK)
    vane = Mesh()
    ys = np.linspace(0, 1, 6)
    for s0, s1 in zip(ys[:-1], ys[1:]):  # a torn pennant
        fly = lambda s, side: V(0.03 + 0.78 * s, 0.07 * np.sin(s * 6), tip + 0.33 + side * 0.17 * (1 - s) + 0.05 * np.sin(s * 4))
        p = np.array([fly(s0, -1), fly(s1, -1), fly(s1, 1), fly(s0, 1)])
        vane.patch(p, [(0, 1, 2, 3)], np.zeros((4, 2)), st.linear('#e5533d' if round(s0 * 5) % 2 == 0 else '#ffe0a8'))
    knob = Field((-0.1, -0.1, tip + 0.48), (0.1, 0.1, tip + 0.68), 0.012)
    knob.add(ball((0, 0, tip + 0.57), 0.065))
    bell = Field((-0.4, -1.35, 1.32), (0.4, -0.55, 2.05), 0.018)
    def cup(p):
        q = p - V(0, -1.0, 1.50)
        r, z = np.hypot(q[..., 0], q[..., 1]), q[..., 2]
        out = 0.13 + 0.12 * np.clip(1 - z / 0.28, 0, 1.25) ** 2.2
        return np.maximum(np.abs(r - out) - 0.017, np.abs(z - 0.13) - 0.15) * 0.8
    bell.add((cup, V(-0.36, -1.36, 1.33), V(0.36, -0.64, 1.80)))
    bell.add(egg((0, -1.0, 1.77), (0.135, 0.135, 0.075)), 0.03)
    bell.add(ring((0, -1.0, 1.87), 0.05, 0.017, (90, 0, 0)), 0.01)
    bell.add(ball((0, -1.0, 1.375), 0.055))
    brass = metal('brass')
    lamps = lantern('bossL', -1.02, -1.02, 1.80, 1.5) + lantern('bossR', 1.02, -1.02, 1.80, 1.5)
    return {
        'body': [st.sculpted(f'{name}_body', f, ink(), 3400, ink_colour(f, 0, 2.2, 3)), mouth(name, f, 0.70, 0.62, 0.36)],
        'eyes': eye(f'{name}_L', f, -0.40, 1.28, 0.225, 22) + eye(f'{name}_R', f, 0.40, 1.28, 0.225, 22),
        'armL': [arm(name, -1, 0.95, 1.0, 2.7)], 'armR': [arm(name, 1, 0.95, 1.0, 2.7)],
        'hat': [hat.build(f'{name}_shingles', surface('slate', roughness=0.8)), beams.build(f'{name}_beams', surface('oak')), vane.build(f'{name}_vane', st.material('cloth', roughness=0.8, double=True)), st.sculpted(f'{name}_knob', knob, brass, 120, plain('#e0a94a'))] + lamps,
        'bell': [st.sculpted(f'{name}_bell', bell, brass, 900, plain('#f0b850'))],
    }


# --- tools ---------------------------------------------------------------------------------------------------------
def sword():
    """The ember blade: a lantern for a hilt, a leaf of light for a blade. It points up, the hand holds it at the origin."""
    grip = Field((-0.05, -0.05, -0.13), (0.05, 0.05, 0.08), 0.0045)
    grip.add(cone((0, 0, -0.095), (0, 0, 0.055), 0.021, 0.024))
    grip.displace(lambda p: 0.0035 * np.sin(p[:, 2] * 260 + np.arctan2(p[:, 1], p[:, 0])))
    iron = Field((-0.2, -0.08, -0.17), (0.2, 0.08, 0.24), 0.0055)
    iron.add(ball((0, 0, -0.125), 0.031))
    iron.add(cone((0, 0, -0.10), (0, 0, -0.095), 0.028, 0.028), 0.008)
    for s in (-1, 1):  # two curled leaves guard the hand
        iron.add(tube([(0, 0, 0.066), (s * 0.075, 0, 0.060), (s * 0.135, 0, 0.095), (s * 0.128, 0, 0.140), (s * 0.095, 0, 0.128)], [0.026, 0.020, 0.015, 0.011, 0.007], 7), 0.012)
        iron.add(tube([(s * 0.042, 0, 0.075), (s * 0.052, 0, 0.125), (s * 0.032, 0, 0.185), (0, 0, 0.215)], [0.011, 0.010, 0.010, 0.012], 7), 0.008)
    iron.add(egg((0, 0, 0.066), (0.050, 0.030, 0.018)), 0.01)
    heart = Field((-0.05, -0.05, 0.08), (0.05, 0.05, 0.21), 0.006)
    heart.add(egg((0, 0, 0.138), (0.026, 0.022, 0.044)))
    # The blade: a long leaf with a ridge. Its texture position tells the game how far along the light has run.
    v, uv, f = [], [], []
    rows = 22
    for i in range(rows + 1):
        s = i / rows
        half = 0.036 + 0.016 * np.sin(np.pi * min(1, s * 1.25)) if s < 0.74 else 0.0405 * np.sqrt(max(0, 1 - ((s - 0.74) / 0.26) ** 1.7)) + 0.001
        z = 0.205 + s * 0.92
        wave = 0.010 * np.sin(s * 5)
        for x, y, u in ((-half, 0, 0), (0, -half * 0.30, 0.5), (half, 0, 1), (0, half * 0.30, 0.5)):
            v.append((x + wave, y, z))
            uv.append((u, s))
    for i in range(rows):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            f += [(a, b, b + 4), (a, b + 4, a + 4)]
    v = np.array(v, np.float32)
    f = st.facing(v, f, np.stack([v[:, 0], v[:, 1] * 4, np.zeros(len(v))], 1))
    blade = st.add_mesh('sword_blade', v, f, st.material('glowBlade', roughness=0.2, glow='#ffb350'), uv=uv)
    return [st.sculpted('sword_grip', grip, st.material('leatherTool', roughness=0.8), 420, plain('#6d3c2a')), st.sculpted('sword_iron', iron, metal('brass'), 1500, plain('#ffd27a', '#c78a3c', -0.15, 0.2)),
            st.sculpted('sword_heart', heart, glow(), 120, plain('#ffd27a')), blade]


def wand():
    """A crooked twig that holds an ember."""
    f = Field((-0.07, -0.07, -0.13), (0.08, 0.07, 0.43), 0.005)
    f.add(tube([(0, 0, -0.10), (0.008, 0, 0.02), (-0.010, 0.004, 0.14), (0.010, 0, 0.27)], [0.021, 0.018, 0.015, 0.012], 8))
    for i in range(3):
        a = i * 2.09 + 0.4
        d = V(np.cos(a), np.sin(a), 0)
        f.add(tube([V(0.010, 0, 0.255), V(0.010, 0, 0.30) + d * 0.038, V(0.010, 0, 0.355) + d * 0.036, V(0.010, 0, 0.392) + d * 0.012], [0.012, 0.010, 0.008, 0.004], 7), 0.006)
    f.displace(lambda p: 0.0018 * np.sin(np.arctan2(p[:, 1], p[:, 0]) * 5 + p[:, 2] * 70))
    e = Field((-0.05, -0.05, 0.27), (0.06, 0.05, 0.40), 0.005)
    e.add(egg((0.010, 0, 0.338), (0.029, 0.029, 0.038)))
    return [st.sculpted('wand_twig', f, surface('oak'), 900, plain('#e6c3a0')), st.sculpted('wand_ember', e, st.material('glowEmber', roughness=0.3, glow='#ff9a3c'), 160, plain('#ffd9a0'))]


def dagger():
    """A shard of night, thrown by shadow mages. Points up."""
    v, uv, f = [], [], []
    for i in range(13):
        s = i / 12
        half = 0.034 * np.sin(np.pi * (s * 0.92 + 0.08)) ** 0.7 * (1 - s * 0.55) + 0.001
        bend = 0.075 * s * s
        for x, y, u in ((-half, 0, 0), (0, -0.010 * (1 - s), 0.5), (half, 0, 1), (0, 0.010 * (1 - s), 0.5)):
            v.append((x + bend - 0.02, y, s * 0.42 - 0.12))
            uv.append((u, s))
    for i in range(12):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            f += [(a, b, b + 4), (a, b + 4, a + 4)]
    v = np.array(v, np.float32)
    c = v - V(0, 0, 0)
    return [st.add_mesh('dagger_blade', v, st.facing(v, f, np.stack([c[:, 0] - 0.0, c[:, 1] * 6, np.zeros(len(v))], 1)), st.material('glowShadow', roughness=0.25, glow='#7a5cff'), uv=uv)]


if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    makers = {'gloomlings': lambda: {f'{k}-{part}': o for k, fn in (('bucket', bucket), ('straw', haystack), ('umbrella', umbrella)) for part, o in fn().items()},
              'boss': lambda: {f'boss-{part}': o for part, o in boss().items()},
              'tools': lambda: {'sword': sword(), 'wand': wand(), 'dagger': dagger()}}
    for file, make in makers.items():
        if which not in ('all', file):
            continue
        st.reset()
        sets = make()
        # Parts of one creature shade each other, creatures do not.
        owners = {}
        for k in sets:
            owners.setdefault(k.split('-')[0], []).append(k)
        for keys in owners.values():
            mine = [o for k in keys for o in sets[k]]
            for o in [o for p in sets.values() for o in p]:
                o.hide_render = o not in mine
            big = 5 if file == 'boss' else 1
            solid = [o for o in mine if not o.data.materials[0].name.startswith(('glow', 'gloomMouth', 'straw', 'cloth'))]
            st.bake_ao(solid, 0.6, 0.25 * big if file != 'tools' else 0.05, floor=None if file == 'tools' or keys[0].startswith('umbrella') else 0.0, samples=24)
        for p in sets.values():
            for o in p:
                o.hide_render = False
        empties = {k: craft.group(k, p) for k, p in sets.items()}
        print({k: sum(len(o.data.polygons) for o in sets[k]) for k in sets})
        st.export(file, [*empties.values(), *[o for p in sets.values() for o in p]])
        for i, keys in enumerate(owners.values()):
            for k in keys:
                empties[k].location = (i * (0.5 if file == 'tools' else 1.5), 0, 0.45 if keys[0].startswith('umbrella') else 0.15 if file == 'tools' else 0)
        st.light(power=3.6, sun=(48, 0, -40), strength=0.8, colour='#ffe2b8')
        if file == 'tools':
            st.shoot(file, (0.5, 0, 0.6), 4.2, [(0, 4)], 1000, 800, 85, 32, '#4c4658')
        elif file == 'boss':
            st.shoot(file, (0, 0, 1.75), 12, [(-14, 6), (35, 8)], 800, 800, 75, 32, '#7d9a4e')
        else:
            st.shoot(file, (1.5, 0, 0.72), 8.5, [(-6, 6), (28, 10)], 1150, 620, 85, 32, '#7d9a4e')
