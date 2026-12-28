"""The pets of the cottage garden. Each one is sculpted in one piece around a small skeleton. Metres, Z up, facing -Y.

The fourth colour value is the length of the fur, 0 to 1. The game grows the hairs from it."""
import sys

import numpy as np
from PIL import Image, ImageDraw

import hero
import studio as st
from hero import grid_faces
from sculpt import Field, V, ball, box, cone, curve, disc, egg, noise, ring, tube

step = hero.step
L = lambda c: st.linear(c)
both = lambda fn: [fn(s) for s in (-1, 1)]


class Pet:
    def __init__(self, name, low=(-0.30, -0.36, -0.01), high=(0.30, 0.44, 0.86), size=0.0046):
        self.name, self.f, self.shapes, self.bones, self.items = name, Field(low, high, size), {}, {}, []
        self.collar = lambda v: np.ones(len(v))

    def bone(self, name, parent, head, tail):
        self.bones[name] = (parent, V(*head), V(*tail))
        return self

    def skeleton(self, hips=(0, 0.11, 0.17), chest=(0, 0.0, 0.19), neck=(0, -0.085, 0.265), top=(0, -0.13, 0.52), leg=(0.068, 0.17), front=-0.055, back=0.135,
                 ear=(0.085, -0.12, 0.45), ear_mid=(0.13, -0.12, 0.42), ear_end=(0.15, -0.12, 0.36), tail=((0, 0.20, 0.21), (0, 0.26, 0.26), (0, 0.29, 0.33), (0, 0.28, 0.42))):
        self.bone('root', None, (0, 0, 0), (0, 0, 0.1)).bone('hips', 'root', hips, V(*hips) + V(0, 0, 0.08)).bone('chest', 'hips', chest, V(*chest) + V(0, 0, 0.08))
        self.bone('head', 'chest', neck, top)
        for s, n in ((-1, 'L'), (1, 'R')):
            m = V(s, 1, 1)
            self.bone(f'ear{n}', 'head', V(*ear) * m, V(*ear_mid) * m).bone(f'tip{n}', f'ear{n}', V(*ear_mid) * m, V(*ear_end) * m)
            self.bone(f'front{n}', 'chest', (s * leg[0], front, leg[1]), (s * leg[0], front, 0.03))
            self.bone(f'back{n}', 'hips', (s * leg[0], back, leg[1]), (s * leg[0], back, 0.03))
        for i in range(3):
            self.bone(f'tail{i}', 'hips' if i == 0 else f'tail{i - 1}', tail[i], tail[i + 1])
        return self

    def add(self, bone, shape, k=0.03):
        self.f.add(shape, k)
        self.shapes.setdefault(bone, []).append(shape[0])
        return self

    def weights(self, v, only=None):
        """Every point belongs to the shapes it was made of, softly shared with the neighbouring bones."""
        names = [n for n in self.shapes if only is None or n in only]
        d = np.stack([np.min([fn(v) for fn in self.shapes[n]], 0) for n in names], 1)
        best = d.argmin(1)
        near = np.array([[a == b or self.bones[a][0] == b or self.bones[b][0] == a for b in names] for a in names])
        w = np.exp(-(((d - d.min(1, keepdims=True)) / 0.020) ** 2)) * near[best]
        return dict(zip(names, w.T))

    def surface(self, x, z, lift=0.0):
        """The y of the surface seen from the front at (x, z)."""
        x, z = np.broadcast_arrays(np.asarray(x, np.float32), np.asarray(z, np.float32))
        y = np.full(x.shape, self.f.low[1] + 0.005, np.float32)
        for _ in range(70):
            y += np.clip(self.f.sample(np.stack([x.ravel(), y.ravel(), z.ravel()], 1)).reshape(x.shape) - lift, -0.02, 0.02) * 0.8
        return y

    def part(self, o, weights):
        self.items.append((o, weights if callable(weights) else (lambda v, b=weights: {b: 1.0})))
        return o

    def body(self, colour, fur, triangles=12000, rough=0.95, name='fur'):
        o = st.sculpted('body', self.f, st.material(name, roughness=rough), triangles, colour)
        o['fur'] = 1
        self.hair = fur
        return self.part(o, lambda v: smooth_weights(o, self.weights(v)))

    def solid(self, name, field, colour, bone, triangles=500, rough=0.6, mat=None):
        paint = colour if callable(colour) else (lambda v: np.tile(L(colour), (len(v), 1)))
        return self.part(st.sculpted(name, field, material(mat or 'solid', rough), triangles, paint), bone)

    def eyes(self, x, z, r, turn=0.30, out=0.5, skin='#caa06a', lash='#3b2418', **iris):
        hero.EYE_R, hero.EYE_TURN = V(*r), turn
        hero.EYE = V(x, float(self.surface(x, z)) + r[1] * out, z)
        eye = st.material('eye', image=hero.eye_picture(f'eye_{self.name}', **iris), roughness=0.1, vertex_colours=False)
        for o in hero.eyes(eye):
            self.part(o, 'head')
        for o in hero.lids(st.material('lid', roughness=0.8), skin, lash, 0.075, 0.07):
            self.part(o, 'head')

    def mouth(self, z, size, line='#5c2a22'):
        """A patch that hugs the face. The game shows one of the eight drawings."""
        n = 13
        u, w = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n), indexing='xy')
        x, h = u.ravel() * size, z + w.ravel() * size
        p = np.stack([x, self.surface(x, h, 0.0016), h], 1)
        uv = np.stack([(u.ravel() + 1) / 8, 0.5 + (w.ravel() + 1) / 4], 1)
        self.part(st.add_mesh('mouth', p, st.facing(p, grid_faces(n, n), V(0, -1, 0)), st.material('mouth', image=mouth_picture(line), roughness=0.7, vertex_colours=False, alpha=True), uv=uv), 'head')

    def finish(self):
        for o, _ in self.items:
            o.name = o.data.name = o.name.split('.')[0]
        solid = [o for o, _ in self.items if not o.name.startswith(('mouth', 'eye', 'lid'))]
        st.bake_ao(solid, 0.68, 0.13, floor=0.0, samples=32)
        for o in solid:
            if 'fur' in o:
                layer = o.data.color_attributes['Color']
                rgba = np.empty(len(o.data.vertices) * 4, np.float32)
                layer.data.foreach_get('color', rgba)
                rgba = rgba.reshape(-1, 4)
                at = st.positions(o)
                rgba[:, 3] = np.clip(self.hair(at) * self.collar(at), 0, 1)
                layer.data.foreach_set('color', rgba.ravel())
        hero.BONES = self.bones
        rig = hero.build_rig()
        for o, w in self.items:
            hero.skin(o, rig, w)
        # One mesh per material: fewer things to draw.
        parts = {}
        for o, _ in self.items:
            kind = o.data.materials[0].name
            parts.setdefault(kind if kind not in ('mouth', 'fur', 'scales', 'lid') else o.name if o.name in ('body', 'mouth') or kind == 'lid' else kind, []).append(o)
        self.items = [(st.join(list_, name), None) for name, list_ in parts.items()]
        print(self.name, 'triangles', sum(len(o.data.polygons) for o, _ in self.items))
        return rig, [o for o, _ in self.items]


def smooth_weights(o, w, rounds=5):
    names = list(w)
    m = np.stack([w[n] for n in names], 1)
    m /= m.sum(1, keepdims=True)
    e = np.array([k.vertices[:] for k in o.data.edges])
    count = np.zeros(len(m))
    np.add.at(count, e.ravel(), 1)
    for _ in range(rounds):
        total = np.zeros_like(m)
        np.add.at(total, e[:, 0], m[e[:, 1]])
        np.add.at(total, e[:, 1], m[e[:, 0]])
        m = m * 0.5 + total / np.maximum(count, 1)[:, None] * 0.5
    return dict(zip(names, m.T))


def material(name, rough):
    return st.bpy.data.materials.get(name) or st.material(name, roughness=rough)


def paint(base, *layers, grain=0.05):
    """`layers` = (colour, function that gives 0..1 for each point)."""

    def colour(v):
        c = np.tile(L(base), (len(v), 1))
        for tone, share in layers:
            m = np.clip(share(v), 0, 1)[:, None]
            c = c * (1 - m) + L(tone) * m
        return c * (1 + grain * noise(v, 55, 3) + grain * noise(v, 17, 5))[:, None]

    return colour


def inside(shape, soft=0.012):
    """1 inside of a shape, 0 outside, with a soft ragged edge."""
    return lambda v: 1 - step(shape[0](v) + 0.004 * noise(v, 120, 8), -soft, soft)


def either(*fns):
    return lambda v: np.max([fn(v) for fn in fns], 0)


MOUTHS = ['smile', 'happy', 'oh', 'chew', 'lick', 'joy', 'sleep', 'smirk']


def mouth_picture(line):
    """Eight animal mouths in one picture, 4 by 2. The line below the nose belongs to most of them."""
    n, k = 256, 4
    size = n * k // 2
    sheet = Image.new('RGBA', (size * 4, size * 2), (0, 0, 0, 0))
    ink = tuple(int(line[i : i + 2], 16) for i in (1, 3, 5)) + (255,)
    dark, tongue = (120, 34, 44, 255), (244, 122, 124, 255)

    def stroke(d, p, w=0.034):
        pts = curve([(x, y, 0) for x, y in p], 14)[:, :2] * size
        r = w * size / 2
        for a, b in zip(pts[:-1], pts[1:]):
            d.line([tuple(a), tuple(b)], fill=ink, width=int(w * size))
        for q in pts:
            d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=ink)

    def w_line(d, wide=0.27, deep=0.14, y=0.30):
        stroke(d, [(0.5, 0.06), (0.5, y)])
        for s in (-1, 1):
            stroke(d, [(0.5, y), (0.5 + s * wide * 0.45, y + deep), (0.5 + s * wide, y + deep * 0.35)])

    def opened(img, wide, low, y=0.32, out=False):
        half = [(0.5 - wide, y), (0.5 - wide * 0.45, y + 0.08), (0.5, y + 0.02), (0.5 + wide * 0.45, y + 0.08), (0.5 + wide, y)]
        base = [(0.5 + wide, y), (0.5 + wide * 0.72, y + (low - y) * 0.72), (0.5, low), (0.5 - wide * 0.72, y + (low - y) * 0.72), (0.5 - wide, y)]
        pts = np.vstack([curve([(a, b, 0) for a, b in q], 14)[:, :2] for q in (half, base)]) * size
        mask = Image.new('L', img.size, 0)
        ImageDraw.Draw(mask).polygon([tuple(p) for p in pts], fill=255)
        fill = Image.new('RGBA', img.size, dark)
        ImageDraw.Draw(fill).ellipse([size * (0.5 - wide * 0.62), size * (low - (low - y) * 0.52), size * (0.5 + wide * 0.62), size * (low + 0.16)], fill=tongue)
        img.paste(fill, (0, 0), mask)
        d = ImageDraw.Draw(img)
        stroke(d, [(0.5, 0.06), (0.5, y + 0.02)])
        stroke(d, half)
        stroke(d, base)

    for i, name in enumerate(MOUTHS):
        img = Image.new('RGBA', (size, size), (*ink[:3], 0))
        d = ImageDraw.Draw(img)
        if name == 'smile':
            w_line(d)
        elif name == 'happy':
            opened(img, 0.24, 0.66)
        elif name == 'joy':
            opened(img, 0.34, 0.90)
        elif name == 'oh':
            stroke(d, [(0.5, 0.06), (0.5, 0.36)])
            d.ellipse([size * 0.38, size * 0.36, size * 0.62, size * 0.66], fill=ink)
            d.ellipse([size * 0.415, size * 0.395, size * 0.585, size * 0.625], fill=dark)
        elif name == 'chew':
            stroke(d, [(0.5, 0.06), (0.5, 0.36)])
            stroke(d, [(0.33, 0.40), (0.42, 0.36), (0.5, 0.40), (0.58, 0.36), (0.67, 0.40)])
        elif name == 'lick':
            w_line(d)
            d.rounded_rectangle([size * 0.41, size * 0.40, size * 0.61, size * 0.74], size * 0.1, fill=tongue, outline=ink, width=int(size * 0.02))
            stroke(d, [(0.51, 0.44), (0.51, 0.58)], 0.016)
        elif name == 'sleep':
            stroke(d, [(0.5, 0.06), (0.5, 0.28)])
            stroke(d, [(0.36, 0.30), (0.43, 0.36), (0.5, 0.29), (0.57, 0.36), (0.64, 0.30)])
        else:
            stroke(d, [(0.5, 0.06), (0.5, 0.32)])
            stroke(d, [(0.32, 0.36), (0.5, 0.42), (0.66, 0.36), (0.76, 0.24)])
        sheet.paste(img, ((i % 4) * size, (i // 4) * size))
    path = st.CACHE / f'pet_mouth_{line[1:]}.png'
    sheet.resize((1024, 512), Image.LANCZOS).save(path)
    return path


# --- parts that several pets share ---------------------------------------------------------------------------------
def nose(p, y, z, r=(0.017, 0.012, 0.012), colour='#3a2227'):
    f = Field((-0.05, y - 0.05, z - 0.05), (0.05, y + 0.05, z + 0.05), 0.0018)
    f.add(egg((0, y, z), r)).add(egg((0, y + 0.002, z - r[2] * 0.7), (r[0] * 0.45, r[1] * 0.8, r[2] * 0.8)), 0.006)
    p.solid('nose', f, colour, 'head', 260, 0.22, 'nose')


def scarf(p, c, radius, colour, tag='#ffc94a', tilt=-28, wide=0.0165):
    """A woollen band that lies around the neck, with a round tag."""
    c = V(*c)
    up = V(0, np.sin(np.radians(-tilt)) * -1, np.cos(np.radians(tilt)))
    f = Field(c - V(0.18, 0.18, 0.14), c + V(0.18, 0.18, 0.12), 0.0032)
    shell = lambda q: p.f.sample(q.reshape(-1, 3)).reshape(q.shape[:-1])
    twist = lambda q: np.arctan2(q[..., 1] - c[1], q[..., 0])

    def band(q):
        off, high = shell(q) - 0.006, (q - c) @ up + 0.004 * np.sin(twist(q) * 3)
        return np.hypot(off / 1.15, high) - wide - 0.0016 * np.sin(twist(q) * 30 + high * 130)

    reach = radius + 0.06
    f.add((band, c - V(reach, reach, 0.09), c + V(reach, reach, 0.09)))
    f.keep(ball(c, reach))
    p.solid('scarf', f, colour, 'chest', 1700, 0.9, 'cloth')
    z = c[2] - radius * np.sin(np.radians(-tilt)) - 0.030
    front = V(0, float(p.surface(0, z)) - 0.020, z)
    t = Field(front - V(0.05, 0.05, 0.05), front + V(0.05, 0.05, 0.05), 0.0022)
    t.add(disc(front, 0.0195, 0.0060, 0.003, (78, 0, 0))).add(ring(front + V(0, 0.004, 0.022), 0.006, 0.0022, (0, 90, 0)))
    p.solid('tag', t, tag, 'chest', 320, 0.3, 'shiny')
    p.collar = lambda v: step(np.abs((v - c) @ up), wide * 0.9, wide * 2.0)


def legs(p, x=0.068, front=-0.055, back=0.135, top=0.17, r=0.036, paw=0.041, haunch=0.062, toe=0.014):
    for s, n in ((-1, 'L'), (1, 'R')):
        p.add(f'front{n}', cone((s * x, front, top - 0.02), (s * x, front - 0.004, 0.040), r * 1.1, r * 0.92), 0.030)
        p.add(f'front{n}', egg((s * x, front - toe, paw * 0.72), (paw, paw * 1.18, paw * 0.74)), 0.012)
        p.add(f'back{n}', egg((s * x * 1.12, back, top - 0.035), (haunch * 0.78, haunch * 1.05, haunch * 1.05)), 0.030)
        p.add(f'back{n}', cone((s * x * 1.12, back + 0.012, top - 0.06), (s * x * 1.12, back + 0.006, 0.038), r, r * 0.92), 0.022)
        p.add(f'back{n}', egg((s * x * 1.12, back - toe, paw * 0.72), (paw, paw * 1.25, paw * 0.74)), 0.012)


paws = lambda z=0.075: (lambda v: 1 - step(v[:, 2] + 0.008 * noise(v, 60, 4), z - 0.02, z + 0.012))
low_fur = lambda *pairs: (lambda v: np.min([np.ones(len(v))] + [1 - (1 - to) * inside(s, soft)(v) for s, to, soft in pairs], 0))
# The light underside, seen when a pet lies on its back.
tummy = lambda v: step(-(np.abs(v[:, 0]) + 0.006 * noise(v, 45, 6)), -0.066, -0.050) * step(-v[:, 2], -0.150, -0.125) * step(v[:, 1], -0.15, -0.12) * step(-v[:, 1], -0.215, -0.185)
ground = lambda v: 0.25 + 0.75 * step(v[:, 2], 0.012, 0.07)


# --- the pets ------------------------------------------------------------------------------------------------------
def puppy():
    p = Pet('puppy').skeleton(ear=(0.090, -0.125, 0.455), ear_mid=(0.150, -0.130, 0.420), ear_end=(0.175, -0.140, 0.315))
    p.add('hips', egg((0, 0.115, 0.185), (0.098, 0.105, 0.094))).add('chest', egg((0, -0.01, 0.200), (0.100, 0.110, 0.100)), 0.05)
    p.add('chest', egg((0, -0.075, 0.215), (0.078, 0.062, 0.078)), 0.03)
    legs(p)
    p.add('head', egg((0, -0.130, 0.395), (0.135, 0.120, 0.122)), 0.030)
    for s in (-1, 1):
        p.add('head', egg((s * 0.052, -0.195, 0.350), (0.070, 0.056, 0.056)), 0.035)
    p.add('head', egg((0, -0.232, 0.348), (0.058, 0.050, 0.043)), 0.022)
    for s, n in ((-1, 'L'), (1, 'R')):
        p.add(f'ear{n}', tube([(s * 0.085, -0.115, 0.470), (s * 0.135, -0.122, 0.462), (s * 0.158, -0.132, 0.415)], [0.026, 0.034, 0.036], 5, ((s * 0.9, -0.1, 0.35), 1.9)), 0.022)
        p.add(f'tip{n}', tube([(s * 0.158, -0.132, 0.415), (s * 0.172, -0.140, 0.355), (s * 0.166, -0.146, 0.305)], [0.038, 0.044, 0.030], 5, ((s, -0.1, 0.05), 2.0)), 0.014)
    p.add('tail0', tube([(0, 0.200, 0.215), (0, 0.240, 0.245), (0, 0.262, 0.285)], [0.027, 0.026, 0.024], 4), 0.02)
    p.add('tail1', cone((0, 0.262, 0.285), (0, 0.272, 0.335), 0.024, 0.021), 0.01).add('tail2', cone((0, 0.272, 0.335), (0, 0.262, 0.385), 0.021, 0.012), 0.01)
    muzzle = egg((0, -0.235, 0.335), (0.072, 0.072, 0.062))
    blaze = tube([(0, -0.24, 0.36), (0, -0.245, 0.43), (0, -0.19, 0.515)], [0.040, 0.021, 0.012], 5)
    patch = egg((0.066, -0.225, 0.405), (0.052, 0.09, 0.062), (0, 25, 0))
    chest = egg((0, -0.12, 0.185), (0.066, 0.060, 0.085))
    ears = lambda v: step(np.abs(v[:, 0]), 0.120, 0.145) * step(v[:, 2], 0.27, 0.31) * step(-v[:, 1], 0.05, 0.08)
    colour = paint('#dd9a50', ('#fff3df', either(inside(muzzle, 0.014), inside(blaze, 0.01), inside(chest, 0.02), tummy, paws(0.07))), ('#a5602f', inside(patch, 0.012)), ('#9c5a2c', ears),
                   ('#fff3df', lambda v: step(v[:, 2], 0.345, 0.37) * step(v[:, 1], 0.2, 0.23)))
    p.body(colour, lambda v: low_fur((egg((0, -0.27, 0.335), (0.045, 0.05, 0.045)), 0.05, 0.02), (muzzle, 0.35, 0.02), (egg((0.06, -0.25, 0.41), (0.05, 0.05, 0.05)), 0.3, 0.02), (egg((-0.06, -0.25, 0.41), (0.05, 0.05, 0.05)), 0.3, 0.02))(v) * ground(v))
    p.eyes(0.056, 0.408, (0.034, 0.025, 0.040), 0.32, skin='#c98a48', dark=(0.22, 0.10, 0.04), light=(0.42, 0.24, 0.08), rim=(0.12, 0.05, 0.02), size=0.86, pupil=0.50)
    nose(p, float(p.surface(0, 0.372)) - 0.002, 0.374, (0.020, 0.013, 0.0145))
    p.mouth(0.318, 0.046)
    scarf(p, (0, -0.075, 0.283), 0.083, '#2f8f93')
    return p


def kitten():
    p = Pet('kitten').skeleton(ear=(0.075, -0.115, 0.485), ear_mid=(0.092, -0.110, 0.525), ear_end=(0.108, -0.105, 0.580), leg=(0.058, 0.17), back=0.125,
                               tail=((0, 0.195, 0.20), (0, 0.262, 0.245), (0.012, 0.272, 0.345), (0.045, 0.235, 0.44)))
    p.add('hips', egg((0, 0.108, 0.178), (0.084, 0.100, 0.088))).add('chest', egg((0, -0.015, 0.190), (0.083, 0.105, 0.090)), 0.05).add('chest', egg((0, -0.075, 0.220), (0.066, 0.056, 0.070)), 0.03)
    legs(p, 0.058, back=0.125, r=0.030, paw=0.036, haunch=0.060)
    p.add('head', egg((0, -0.130, 0.395), (0.142, 0.112, 0.114)), 0.028)
    for s, n in ((-1, 'L'), (1, 'R')):
        p.add('head', egg((s * 0.070, -0.180, 0.352), (0.062, 0.056, 0.050)), 0.03).add('head', egg((s * 0.022, -0.228, 0.348), (0.031, 0.026, 0.025)), 0.012)
        p.add(f'ear{n}', cone((s * 0.082, -0.112, 0.478), (s * 0.100, -0.108, 0.535), 0.046, 0.026), 0.018).add(f'tip{n}', cone((s * 0.100, -0.108, 0.535), (s * 0.112, -0.106, 0.575), 0.026, 0.006), 0.012)
        p.f.cut(egg((s * 0.092, -0.166, 0.512), (0.028, 0.026, 0.046), (0, s * 14, 0)), 0.008)
    p.add('tail0', tube([(0, 0.185, 0.195), (0, 0.235, 0.215), (0, 0.264, 0.255)], [0.024, 0.024, 0.024], 4), 0.02)
    p.add('tail1', tube([(0, 0.264, 0.255), (0.004, 0.276, 0.305), (0.012, 0.272, 0.350)], [0.024, 0.024, 0.024], 4), 0.01)
    p.add('tail2', tube([(0.012, 0.272, 0.350), (0.026, 0.256, 0.400), (0.052, 0.232, 0.435)], [0.024, 0.025, 0.018], 4), 0.01)
    muzzle = egg((0, -0.232, 0.335), (0.062, 0.060, 0.046))
    inner = [egg((s * 0.092, -0.140, 0.510), (0.027, 0.034, 0.044), (0, s * 14, 0)) for s in (-1, 1)]
    stripes = lambda v: (np.sin(v[:, 1] * 95 + 3 * np.abs(v[:, 0]) * 9) > 0.35) * step(v[:, 2], 0.20, 0.24) * step(v[:, 1], -0.03, 0.01) * step(-v[:, 1], -0.20, -0.17)
    brow = lambda v: (np.sin(v[:, 0] * 150 + np.pi / 2) > 0.35) * step(v[:, 2], 0.455, 0.475) * step(-np.abs(v[:, 0]), -0.055, -0.045) * step(-v[:, 1], 0.09, 0.13)
    rings = lambda v: (np.sin(v[:, 2] * 105) > 0.2) * step(v[:, 1], 0.215, 0.235)
    colour = paint('#a99bc4', ('#6f5f95', either(stripes, brow, rings)), ('#fff6ef', either(inside(muzzle, 0.014), inside(egg((0, -0.12, 0.19), (0.052, 0.055, 0.080)), 0.02), tummy, paws(0.075))),
                   ('#ffb3b5', either(*[inside(i, 0.006) for i in inner])))
    p.body(colour, lambda v: low_fur((egg((0, -0.255, 0.335), (0.045, 0.05, 0.040)), 0.05, 0.02), (muzzle, 0.35, 0.02), *[(i, 0.05, 0.012) for i in inner],
                                     *[(egg((s * 0.062, -0.24, 0.40), (0.055, 0.05, 0.052)), 0.25, 0.02) for s in (-1, 1)])(v) * ground(v))
    p.eyes(0.060, 0.402, (0.039, 0.026, 0.041), 0.36, skin='#9587b3', lash='#3a2c55', dark=(0.12, 0.42, 0.20), light=(0.55, 0.50, 0.12), rim=(0.05, 0.16, 0.10), size=0.90, pupil=0.56, slit=0.66)
    nose(p, float(p.surface(0, 0.366)) - 0.001, 0.367, (0.0125, 0.009, 0.0085), '#e2707c')
    p.mouth(0.326, 0.040, '#5a3550')
    scarf(p, (0, -0.075, 0.285), 0.074, '#e8703a')
    return p


def bunny():
    p = Pet('bunny').skeleton(ear=(0.045, -0.110, 0.490), ear_mid=(0.066, -0.100, 0.600), ear_end=(0.086, -0.115, 0.720), leg=(0.062, 0.15), back=0.110, front=-0.050,
                              tail=((0, 0.200, 0.160), (0, 0.225, 0.170), (0, 0.245, 0.180), (0, 0.262, 0.19)))
    p.add('hips', egg((0, 0.095, 0.170), (0.108, 0.115, 0.112))).add('chest', egg((0, -0.015, 0.180), (0.088, 0.095, 0.092)), 0.05).add('chest', egg((0, -0.070, 0.205), (0.070, 0.056, 0.072)), 0.03)
    for s, n in ((-1, 'L'), (1, 'R')):
        p.add(f'front{n}', cone((s * 0.055, -0.060, 0.140), (s * 0.052, -0.078, 0.036), 0.036, 0.029), 0.028).add(f'front{n}', egg((s * 0.052, -0.092, 0.026), (0.033, 0.042, 0.027)), 0.012)
        p.add(f'back{n}', egg((s * 0.082, 0.100, 0.115), (0.050, 0.078, 0.078)), 0.026).add(f'back{n}', egg((s * 0.088, 0.055, 0.027), (0.037, 0.082, 0.028)), 0.018)
        p.add('head', egg((s * 0.062, -0.182, 0.345), (0.062, 0.056, 0.052)), 0.03).add('head', egg((s * 0.020, -0.226, 0.345), (0.030, 0.026, 0.027)), 0.012)
        p.add(f'ear{n}', tube([(s * 0.042, -0.105, 0.470), (s * 0.056, -0.098, 0.540), (s * 0.068, -0.098, 0.610)], [0.024, 0.036, 0.040], 5, ((s * 0.25, -1, 0), 1.9)), 0.018)
        p.add(f'tip{n}', tube([(s * 0.068, -0.098, 0.610), (s * 0.078, -0.106, 0.665), (s * 0.088, -0.122, 0.722)], [0.040, 0.034, 0.014], 5, ((s * 0.25, -1, 0), 1.9)), 0.014)
        p.f.cut(tube([(s * 0.052, -0.140, 0.520), (s * 0.068, -0.138, 0.610), (s * 0.080, -0.146, 0.680)], [0.015, 0.024, 0.010], 5), 0.008)
    p.add('head', egg((0, -0.125, 0.385), (0.128, 0.112, 0.116)), 0.028)
    p.add('tail0', ball((0, 0.212, 0.165), 0.036), 0.014).add('tail1', ball((0, 0.228, 0.172), 0.040), 0.01)
    p.shapes['tail2'] = [ball((0, 0.30, 0.2), 0.001)[0]]
    inner = [tube([(s * 0.050, -0.124, 0.520), (s * 0.067, -0.122, 0.610), (s * 0.080, -0.132, 0.680)], [0.014, 0.023, 0.009], 5) for s in (-1, 1)]
    muzzle = egg((0, -0.226, 0.336), (0.060, 0.056, 0.044))
    brown = lambda v: step(v[:, 2], 0.60, 0.68)
    saddle = egg((0.03, 0.10, 0.27), (0.085, 0.10, 0.065), (0, 18, 0))
    spot = egg((-0.075, -0.20, 0.415), (0.050, 0.08, 0.055))
    colour = paint('#fff1e2', ('#c98f62', either(brown, inside(saddle, 0.014), inside(spot, 0.012))), ('#ffb6b0', either(*[inside(i, 0.006) for i in inner])), ('#ffffff', inside(muzzle)))
    p.body(colour, lambda v: low_fur((egg((0, -0.25, 0.335), (0.045, 0.05, 0.040)), 0.05, 0.02), (muzzle, 0.4, 0.02), *[(i, 0.05, 0.012) for i in inner],
                                     *[(egg((s * 0.064, -0.225, 0.392), (0.050, 0.05, 0.052)), 0.25, 0.02) for s in (-1, 1)])(v) * ground(v) * np.where(v[:, 2] > 0.5, 0.55, 1))
    p.eyes(0.064, 0.392, (0.032, 0.025, 0.041), 0.44, skin='#e2c4ac', lash='#5a3527', dark=(0.10, 0.16, 0.42), light=(0.32, 0.42, 0.48), rim=(0.05, 0.07, 0.20), size=0.88, pupil=0.54)
    nose(p, float(p.surface(0, 0.362)) - 0.001, 0.363, (0.0115, 0.008, 0.0085), '#f08a90')
    f = Field((-0.03, -0.30, 0.28), (0.03, -0.18, 0.34), 0.0016)
    y = float(p.surface(0, 0.322))
    for s in (-1, 1):
        f.add(box((s * 0.0062, y - 0.001, 0.313), (0.0056, 0.004, 0.0115), 0.003))
    p.solid('teeth', f, '#fffdf4', 'head', 160, 0.3, 'shiny')
    p.mouth(0.326, 0.038, '#7a4038')
    scarf(p, (0, -0.072, 0.272), 0.074, '#5f9a4a')
    return p


def hedgehog():
    p = Pet('hedgehog').skeleton(hips=(0, 0.09, 0.14), chest=(0, -0.01, 0.15), neck=(0, -0.085, 0.19), top=(0, -0.14, 0.40), leg=(0.066, 0.11), front=-0.055, back=0.105,
                                 ear=(0.082, -0.120, 0.365), ear_mid=(0.105, -0.120, 0.385), ear_end=(0.125, -0.12, 0.405), tail=((0, 0.20, 0.12), (0, 0.22, 0.12), (0, 0.24, 0.12), (0, 0.26, 0.12)))
    p.add('hips', egg((0, 0.095, 0.165), (0.128, 0.120, 0.128))).add('chest', egg((0, -0.015, 0.170), (0.122, 0.115, 0.122)), 0.05)
    legs(p, 0.066, -0.060, 0.105, 0.105, 0.030, 0.035, 0.046)
    p.add('head', egg((0, -0.130, 0.285), (0.122, 0.105, 0.108)), 0.035)
    p.add('head', cone((0, -0.200, 0.255), (0, -0.268, 0.262), 0.052, 0.022), 0.028)
    for s, n in ((-1, 'L'), (1, 'R')):
        p.add('head', egg((s * 0.066, -0.180, 0.245), (0.054, 0.046, 0.044)), 0.03)
        p.add(f'ear{n}', egg((s * 0.092, -0.140, 0.372), (0.032, 0.015, 0.032), (0, 0, s * 20)), 0.010)
        p.shapes[f'tip{n}'] = [ball((s * 0.125, -0.14, 0.41), 0.004)[0]]
        p.f.cut(egg((s * 0.093, -0.160, 0.374), (0.021, 0.012, 0.021)), 0.005)
    for i in range(3):
        p.shapes[f'tail{i}'] = [ball((0, 0.40, 0.12), 0.001)[0]]
    front = lambda v: 1 - step(v[:, 1] + 0.42 * (v[:, 2] - 0.28) + 0.008 * noise(v, 70, 2), -0.150, -0.118)
    low = lambda v: 1 - step(v[:, 2] + 0.006 * noise(v, 70, 5), 0.085, 0.115)
    inner = [egg((s * 0.093, -0.152, 0.374), (0.020, 0.014, 0.020)) for s in (-1, 1)]
    cream = either(front, low)
    colour = paint('#6b4632', ('#f6ddb6', cream), ('#ffb9a4', either(*[inside(egg((s * 0.080, -0.215, 0.242), (0.026, 0.05, 0.022)), 0.018) for s in (-1, 1)])), ('#e9a48f', either(*[inside(i, 0.005) for i in inner])))
    p.body(colour, lambda v: 0.55 * cream(v) * low_fur((egg((0, -0.262, 0.255), (0.040, 0.06, 0.035)), 0.05, 0.02), *[(egg((s * 0.055, -0.22, 0.300), (0.050, 0.05, 0.052)), 0.25, 0.02) for s in (-1, 1)], *[(i, 0.05, 0.01) for i in inner])(v) * ground(v), 9000)
    # The spines: thick, blunt and light at the tips, more like a wooden brush than like needles.
    rng, spots = np.random.default_rng(4), []
    v, f, n = p.f.mesh()
    ok = np.nonzero((cream(v) < 0.12) & (v[:, 2] > 0.09) & (np.hypot(np.abs(v[:, 0]) - 0.092, v[:, 2] - 0.372) > 0.040))[0]
    for i in rng.permutation(ok):
        if all(np.sum((v[i] - v[j]) ** 2) > 0.0165**2 for j in spots):
            spots.append(i)
    points, faces, tones, normals, base = [], [], [], [], []
    for i in spots:
        lean = n[i] + V(0, 0.75, -0.05) + rng.normal(0, 0.10, 3)
        lean /= np.linalg.norm(lean)
        a = np.cross(lean, (1, 0, 0.3))
        a /= np.linalg.norm(a)
        b = np.cross(lean, a)
        length, wide = rng.uniform(0.040, 0.056), rng.uniform(0.0058, 0.0076)
        for h, r, c in ((-0.006, 1.0, '#4a2c20'), (length * 0.55, 0.85, '#8a5636'), (length * 0.92, 0.42, '#f3d6a0')):
            for k in range(5):
                t = k / 5 * 2 * np.pi
                side = a * np.cos(t) + b * np.sin(t)
                points.append(v[i] + lean * h + side * wide * r)
                normals.append(side * 0.9 + lean * (0.15 if h < length * 0.8 else 0.9) + n[i] * 0.4)
                tones.append(L(c))
                base.append(v[i])
        points.append(v[i] + lean * length)
        normals.append(lean)
        tones.append(L('#ffeec4'))
        base.append(v[i])
        o = len(points) - 16
        faces += [t for r in (0, 5) for k in range(5) for t in ((o + r + k, o + r + (k + 1) % 5, o + r + 5 + (k + 1) % 5), (o + r + k, o + r + 5 + (k + 1) % 5, o + r + 5 + k))]
        faces += [(o + 10 + k, o + 10 + (k + 1) % 5, o + 15) for k in range(5)]
    points, normals, base = np.array(points), np.array(normals), np.array(base)
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    o = st.add_mesh('spines', points, st.facing(points, faces, normals), st.material('spines', roughness=0.55), normals, np.array(tones))
    p.part(o, lambda _: p.weights(base))
    print('spines', len(spots))
    p.eyes(0.052, 0.303, (0.029, 0.023, 0.036), 0.36, skin='#d6b283', lash='#4a2c20', dark=(0.13, 0.07, 0.05), light=(0.34, 0.20, 0.10), rim=(0.07, 0.03, 0.02), size=0.90, pupil=0.56)
    nose(p, -0.288, 0.266, (0.0175, 0.015, 0.0145))
    p.mouth(0.229, 0.034)
    # A leaf that got stuck, and a ladybird that likes to travel.
    leaf = Field((-0.02, -0.05, 0.27), (0.13, 0.08, 0.38), 0.0026)
    leaf.add(egg((0.055, 0.02, 0.334), (0.042, 0.027, 0.0045), (0, 18, 30)))
    p.solid('leaf', leaf, lambda q: L('#e8923a') * (1 - 0.35 * inside(cone((0.02, 0.0, 0.345), (0.092, 0.041, 0.322), 0.002, 0.002), 0.003)(q))[:, None], 'chest', 260, 0.7)
    bug = Field((-0.10, -0.04, 0.28), (0.0, 0.06, 0.38), 0.0018)
    bug.add(egg((-0.045, 0.01, 0.336), (0.0165, 0.020, 0.013))).add(ball((-0.045, -0.010, 0.337), 0.009), 0.002)
    spots = either(*[inside(ball((-0.045 + x, 0.012 + y, 0.346), 0.0045), 0.0014) for x, y in ((-0.008, -0.004), (0.008, -0.004), (-0.007, 0.008), (0.007, 0.008))], lambda q: 1 - step(q[:, 1], -0.007, -0.004), lambda q: 1 - step(np.abs(q[:, 0] + 0.045), 0.0004, 0.0016))
    p.solid('bug', bug, lambda q: L('#e23b2e') * (1 - spots(q))[:, None] + L('#2b1a1c') * spots(q)[:, None], 'chest', 420, 0.3, 'shiny')
    return p


def owl():
    p = Pet('owl', (-0.30, -0.28, -0.01), (0.30, 0.34, 0.72)).skeleton(hips=(0, 0.02, 0.10), chest=(0, 0.02, 0.18), neck=(0, 0.0, 0.285), top=(0, 0, 0.56), leg=(0.055, 0.09), back=-0.03, front=0.0,
                            ear=(0.092, -0.035, 0.485), ear_mid=(0.115, -0.035, 0.525), ear_end=(0.140, -0.03, 0.575), tail=((0, 0.115, 0.13), (0, 0.155, 0.10), (0, 0.185, 0.08), (0, 0.21, 0.06)))
    p.add('hips', egg((0, 0.015, 0.150), (0.128, 0.120, 0.115))).add('chest', egg((0, 0.012, 0.215), (0.130, 0.118, 0.115)), 0.05)
    p.add('head', egg((0, -0.005, 0.385), (0.150, 0.128, 0.122)), 0.030)
    for s, n in ((-1, 'L'), (1, 'R')):
        p.bones[f'front{n}'] = ('chest', V(s * 0.118, 0.005, 0.275), V(s * 0.165, 0.02, 0.13))
        p.add(f'front{n}', tube([(s * 0.118, 0.005, 0.275), (s * 0.148, 0.015, 0.205), (s * 0.150, 0.040, 0.120)], [0.034, 0.056, 0.018], 6, ((s, -0.15, 0.25), 2.4)), 0.012)
        p.add('head', egg((s * 0.056, -0.100, 0.385), (0.068, 0.040, 0.072)), 0.018)
        p.add(f'ear{n}', cone((s * 0.090, -0.030, 0.480), (s * 0.118, -0.034, 0.525), 0.036, 0.022), 0.022).add(f'tip{n}', cone((s * 0.118, -0.034, 0.525), (s * 0.145, -0.030, 0.572), 0.022, 0.005), 0.01)
    p.add('tail0', tube([(0, 0.105, 0.135), (0, 0.150, 0.100), (0, 0.180, 0.080)], [0.045, 0.040, 0.034], 4, ((0, 0.5, 0.86), 2.4)), 0.02).add('tail1', egg((0, 0.200, 0.068), (0.040, 0.036, 0.014), (-35, 0, 0)), 0.012)
    p.shapes['tail2'] = [ball((0, 0.4, 0.05), 0.001)[0]]
    for s, n in ((-1, 'L'), (1, 'R')):
        p.shapes[f'back{n}'] = [ball((s * 0.055, -0.05, -0.2), 0.001)[0]]
    face = either(*[inside(egg((s * 0.057, -0.125, 0.385), (0.066, 0.065, 0.070)), 0.007) for s in (-1, 1)])
    belly = inside(egg((0, -0.095, 0.180), (0.092, 0.075, 0.108)), 0.016)
    v_marks = lambda v: belly(v) * (np.sin(v[:, 2] * 175 + 2.6 * np.abs(((v[:, 0] * 34 + np.floor(v[:, 2] * 27.8) * 0.5) % 1) - 0.5) * 2) > 0.62)
    wing = lambda v: step(np.abs(v[:, 0]), 0.128, 0.142) * step(-v[:, 2], -0.31, -0.28)
    bars = lambda v: wing(v) * (np.sin(v[:, 2] * 120) > 0.35)
    tufts = lambda v: step(v[:, 2], 0.505, 0.54)
    brow = either(*[inside(tube([(s * 0.008, -0.13, 0.425), (s * 0.05, -0.13, 0.466), (s * 0.105, -0.09, 0.492)], [0.008, 0.013, 0.008], 5), 0.006) for s in (-1, 1)])
    colour = paint('#5e7f95', ('#3f5a73', either(wing, tufts)), ('#8fb0bd', bars), ('#fff0d6', either(belly, brow)), ('#e7b878', v_marks), ('#fff7e8', face), ('#e2b98a', lambda v: face(v) * (1 - either(*[inside(egg((s * 0.057, -0.125, 0.385), (0.057, 0.065, 0.061)), 0.006) for s in (-1, 1)])(v))))
    p.body(colour, lambda v: low_fur(*[(egg((s * 0.056, -0.135, 0.388), (0.050, 0.05, 0.052)), 0.12, 0.02) for s in (-1, 1)], (egg((0, -0.14, 0.355), (0.03, 0.05, 0.04)), 0.05, 0.015))(v) * np.where(wing(v) > 0.4, 0.45, 1) * step(v[:, 2], 0.02, 0.07), 11000)
    p.eyes(0.057, 0.392, (0.045, 0.030, 0.049), 0.20, 0.45, skin='#d8c29c', lash='#33465a', dark=(0.80, 0.42, 0.04), light=(0.20, 0.34, 0.10), rim=(0.30, 0.13, 0.02), size=0.90, pupil=0.54)
    y = float(p.surface(0, 0.352))
    f = Field((-0.05, y - 0.06, 0.28), (0.05, y + 0.05, 0.40), 0.0022)
    f.add(tube([(0, y + 0.010, 0.374), (0, y - 0.016, 0.358), (0, y - 0.014, 0.328)], [0.014, 0.0135, 0.004], 6))
    p.solid('beak', f, '#f2a33a', 'head', 340, 0.4, 'horn')
    for s, n in ((-1, 'L'), (1, 'R')):
        g = Field((s * 0.055 - 0.06, -0.13, -0.004), (s * 0.055 + 0.06, 0.05, 0.09), 0.0026)
        g.add(cone((s * 0.055, -0.03, 0.075), (s * 0.055, -0.035, 0.022), 0.013, 0.012))
        for a in (-0.55, 0, 0.55):
            g.add(tube([(s * 0.055, -0.036, 0.018), (s * 0.055 + np.sin(a) * 0.030, -0.036 - np.cos(a) * 0.030, 0.020), (s * 0.055 + np.sin(a) * 0.050, -0.036 - np.cos(a) * 0.050, 0.009)], [0.012, 0.0115, 0.007], 4), 0.006)
        p.solid(f'foot{n}', g, '#f2a33a', f'back{n}', 420, 0.5, 'horn')
    # The mouth of an owl is its beak, so there is no drawing here.
    scarf(p, (0, 0.005, 0.292), 0.112, '#c8503f', tilt=-10)
    return p


def dragon():
    p = Pet('dragon', high=(0.30, 0.52, 0.72)).skeleton(ear=(0.098, -0.115, 0.425), ear_mid=(0.140, -0.095, 0.440), ear_end=(0.185, -0.07, 0.462), leg=(0.070, 0.16),
                             tail=((0, 0.205, 0.165), (0, 0.300, 0.115), (0, 0.385, 0.110), (0, 0.455, 0.170)))
    for s, n in ((-1, 'L'), (1, 'R')):
        p.bone(f'wing{n}', 'chest', (s * 0.060, 0.050, 0.285), (s * 0.150, 0.075, 0.370))
    p.add('hips', egg((0, 0.115, 0.180), (0.108, 0.115, 0.108))).add('chest', egg((0, -0.015, 0.200), (0.098, 0.105, 0.102)), 0.05).add('chest', egg((0, -0.075, 0.230), (0.070, 0.056, 0.070)), 0.03)
    legs(p, 0.070, back=0.135, r=0.036, paw=0.041, haunch=0.066)
    p.add('head', egg((0, -0.125, 0.400), (0.128, 0.112, 0.110)), 0.028).add('head', egg((0, -0.205, 0.352), (0.080, 0.066, 0.050)), 0.035)
    for s, n in ((-1, 'L'), (1, 'R')):
        p.add('head', egg((s * 0.066, -0.165, 0.350), (0.052, 0.050, 0.044)), 0.03).add('head', egg((s * 0.027, -0.254, 0.372), (0.0125, 0.011, 0.010)), 0.010)
        p.add(f'ear{n}', tube([(s * 0.098, -0.110, 0.420), (s * 0.132, -0.095, 0.436), (s * 0.150, -0.088, 0.444)], [0.022, 0.030, 0.026], 5, ((0, -0.8, 0.55), 2.2)), 0.012)
        p.add(f'tip{n}', tube([(s * 0.150, -0.088, 0.444), (s * 0.176, -0.076, 0.460), (s * 0.200, -0.066, 0.478)], [0.026, 0.016, 0.004], 5, ((0, -0.8, 0.55), 2.2)), 0.01)
    p.add('tail0', tube([(0, 0.180, 0.165), (0, 0.240, 0.130), (0, 0.300, 0.105)], [0.064, 0.050, 0.040], 5), 0.04)
    p.add('tail1', tube([(0, 0.300, 0.105), (0, 0.345, 0.095), (0, 0.385, 0.108)], [0.040, 0.034, 0.028], 5), 0.012)
    p.add('tail2', tube([(0, 0.385, 0.108), (0, 0.420, 0.130), (0, 0.440, 0.170)], [0.028, 0.021, 0.013], 5), 0.012)
    belly = lambda v: (1 - step(v[:, 1] + 0.02, -0.105, -0.080) * 1) * step(-np.abs(v[:, 0]), -0.062, -0.050) * step(-v[:, 2], -0.30, -0.27)
    snout = inside(egg((0, -0.225, 0.326), (0.075, 0.075, 0.036)), 0.012)
    plates = lambda v: belly(v) * (np.sin(v[:, 2] * 190) > 0.72)
    dots = lambda v: (noise(v, 95, 12) > 0.60) * step(v[:, 1], -0.12, -0.05) * step(v[:, 2], 0.14, 0.2)
    colour = paint('#4fa08a', ('#2f7a74', dots), ('#ffe2ac', either(belly, tummy, snout)), ('#e9b978', plates), ('#ff9a5a', lambda v: step(np.abs(v[:, 0]), 0.140, 0.185) * step(v[:, 2], 0.40, 0.42)), ('#ffb08a', either(*[inside(egg((s * 0.092, -0.205, 0.352), (0.024, 0.05, 0.018)), 0.014) for s in (-1, 1)])), grain=0.07)
    p.f.displace(lambda q: 0.0011 * noise(q, 230, 6))
    p.body(colour, lambda v: np.zeros(len(v)), 12000, 0.55, 'scales')
    p.eyes(0.060, 0.418, (0.036, 0.026, 0.043), 0.36, skin='#46907c', lash='#1f4a4a', dark=(0.75, 0.30, 0.03), light=(0.30, 0.44, 0.10), rim=(0.28, 0.08, 0.02), size=0.90, pupil=0.56, slit=0.60)
    p.mouth(0.322, 0.050, '#5a3a30')
    horns = Field((-0.12, -0.16, 0.44), (0.12, 0.02, 0.60), 0.0026)
    for s in (-1, 1):
        horns.add(tube([(s * 0.052, -0.092, 0.485), (s * 0.066, -0.072, 0.528), (s * 0.060, -0.050, 0.562)], [0.019, 0.014, 0.005], 6))
    p.solid('horns', horns, lambda v: L('#ffe9c0') * (0.72 + 0.28 * step(v[:, 2], 0.49, 0.55))[:, None], 'head', 520, 0.45, 'horn')
    for i, (y, z, size, bone) in enumerate([(-0.105, 0.508, 0.026, 'head'), (-0.055, 0.488, 0.024, 'head'), (-0.02, 0.298, 0.024, 'chest'), (0.045, 0.296, 0.028, 'chest'), (0.115, 0.286, 0.028, 'hips'), (0.180, 0.244, 0.025, 'hips'), (0.245, 0.182, 0.021, 'tail0'), (0.300, 0.146, 0.018, 'tail0'), (0.350, 0.128, 0.015, 'tail1')]):
        g = Field((-0.03, y - 0.05, z - 0.04), (0.03, y + 0.06, z + 0.06), 0.0024)
        g.add(tube([(0, y - 0.004, z - 0.012), (0, y + 0.004, z + size * 0.5), (0, y + 0.016, z + size)], [size * 0.62, size * 0.48, 0.004], 5, ((1, 0, 0), 1.7)))
        p.solid(f'spike{i}', g, '#ff9447', bone, 130, 0.5)
    g = Field((-0.07, 0.38, 0.13), (0.07, 0.52, 0.29), 0.0026)
    g.add(egg((0, 0.450, 0.206), (0.040, 0.014, 0.046), (-22, 0, 0))).cut(ball((0, 0.468, 0.262), 0.020), 0.01)
    p.solid('leaf', g, '#ff9447', 'tail2', 360, 0.5)
    for s, n in ((-1, 'L'), (1, 'R')):
        wing(p, s, n)
    scarf(p, (0, -0.075, 0.292), 0.078, '#7a4f9a')
    return p


def wing(p, s, n):
    """A small wing: three fingers with a skin between them."""
    root, elbow = V(s * 0.055, 0.050, 0.280), V(s * 0.135, 0.070, 0.385)
    tips = [V(s * 0.265, 0.100, 0.425), V(s * 0.270, 0.105, 0.320), V(s * 0.205, 0.095, 0.240), V(s * 0.090, 0.075, 0.235)]
    f = Field(np.minimum(V(s * 0.03, 0.02, 0.20), V(s * 0.29, 0.13, 0.45)) - 0.01, np.maximum(V(s * 0.03, 0.02, 0.20), V(s * 0.29, 0.13, 0.45)) + 0.01, 0.0026)
    f.add(tube([root, (root + elbow) / 2 + V(s * 0.006, 0, 0.012), elbow], [0.016, 0.0125, 0.012], 6))
    for t in tips[:3]:
        f.add(tube([elbow, (elbow + t) / 2 + V(0, -0.006, 0.010), t], [0.0105, 0.0075, 0.004], 6), 0.004)
    p.solid(f'arm{n}', f, '#3f8a7a', f'wing{n}', 900, 0.55, 'scales')
    v, faces, uv = [], [], []
    chain, m = [root + V(0, 0, 0.0), *tips[::-1]], 7
    for i in range(4):
        a, b = chain[i], chain[i + 1]
        o = len(v)
        for r in range(m):
            for c in range(m):
                q, w = r / (m - 1), c / (m - 1)
                rim = a * (1 - w) + b * w
                rim = rim + (elbow - rim) * 0.24 * np.sin(np.pi * w)
                v.append(elbow * (1 - q) + rim * q + V(0, 0.012, 0) * np.sin(np.pi * w) * q)
                uv.append(q)
        faces += [(o + x, o + y, o + z) for x, y, z in grid_faces(m, m)]
    v, uv = np.array(v), np.array(uv)[:, None]
    tone = L('#ffb35c') * (1 - uv) + L('#ff7a42') * uv
    for side, name in ((-1, 'a'), (1, 'b')):
        o = st.add_mesh(f'web{name}{n}', v + V(0, side * 0.0012, 0), st.facing(v, faces, V(0, side, 0)), material('web', 0.6), np.tile(V(0, side, 0.15), (len(v), 1)), tone)
        p.part(o, f'wing{n}')


PETS = {'puppy': puppy, 'kitten': kitten, 'bunny': bunny, 'hedgehog': hedgehog, 'owl': owl, 'dragon': dragon}

if __name__ == '__main__':
    for name in sys.argv[1:] or PETS:
        st.reset()
        rig, objects = PETS[name]().finish()
        st.light(power=3.6, sun=(48, 0, -30), strength=0.8)
        st.shoot(f'pet_{name}', (0, 0, 0.29), 2.35, [(0, 8), (38, 12), (90, 6), (180, 14)], 460, 520, 85, 16)
        st.export(f'pet-{name}', [rig, *objects])
