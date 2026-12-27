"""Emberwick: crooked timber houses made of parts that telekinesis can put together, and the things in the village."""
import sys

import numpy as np

import craft
import studio as st
from craft import Mesh, surface
from nature import box_uv, tube_uv
from sculpt import Field, V, ball, box, cone, disc, egg, noise, ring, tube

OAK, PALE = '#e6c3a0', '#ffe3bd'


def lean(z, k):
    """Old houses lean a little and get wider towards the top."""
    return 0.035 * z * k


class House:
    """Front looks to -Y. All sizes in metres."""

    def __init__(self, wide=3.3, deep=2.7, wall=2.05, roof=2.0, tilt=1, slate='#ffffff', plaster='#fff3dc', door=-0.72, seed=1):
        self.w, self.d, self.h, self.r = wide / 2, deep / 2, wall, roof
        self.tilt, self.slate, self.plaster, self.door = tilt, slate, plaster, door
        craft.rng = np.random.default_rng(seed)
        self.rng = craft.rng

    def corner(self, sx, sy, z, out=0.0):
        grow = 1 + 0.045 * z / self.h
        return V(sx * (self.w * grow + out) + lean(z, self.tilt), sy * (self.d * grow + out), z)

    def ridge(self, y):
        """The roof ridge sags in the middle."""
        s = y / (self.d + 0.4)
        return V(lean(self.h + self.r, self.tilt * 1.6), y, self.h + self.r - 0.16 * (1 - s * s))

    # --- parts ---------------------------------------------------------------------------------------------------
    def base(self, name):
        f = Field((-self.w - 0.5, -self.d - 0.9, -0.2), (self.w + 0.5, self.d + 0.4, 0.62), 0.033)
        f.add(box((0, 0, 0.12), (self.w + 0.02, self.d + 0.02, 0.26), 0.05))
        r = self.rng
        def row(a, b, n):
            for i in range(n):
                s = (i + 0.5) / n
                for z, k in ((0.10, 0), (0.33, 0.5)):
                    p = V(*a) + (V(*b) - V(*a)) * min(1, s + k / n) + V(0, 0, z)
                    f.add(egg(p, (0.5 * np.linalg.norm(V(*b) - V(*a)) / n * r.uniform(0.95, 1.25) + 0.04, 0.17, 0.145), (0, r.uniform(-9, 9), np.degrees(np.arctan2(b[1] - a[1], b[0] - a[0])) + r.uniform(-8, 8))), 0.012)
        w, d = self.w + 0.04, self.d + 0.04
        row((-w, -d, 0), (w, -d, 0), 7)
        row((-w, d, 0), (w, d, 0), 6)
        row((-w, -d, 0), (-w, d, 0), 6)
        row((w, -d, 0), (w, d, 0), 6)
        for i, (z, y) in enumerate(((0.30, 0.26), (0.10, 0.55))):
            f.add(box((self.door, -self.d - y, z - 0.04), (0.52 + i * 0.12, 0.24, 0.11), 0.05, (0, r.uniform(-2, 2), r.uniform(-4, 4))), 0.01)
        f.displace(lambda p: 0.012 * noise(p, 13, 3))
        def colour(v):
            t = np.clip(v[:, 2] / 0.5, 0, 1)[:, None]
            tone = 1 + 0.16 * noise(v, 5, 8)[:, None]
            moss = np.clip(noise(v, 3.2, 4) - 0.25, 0, 1)[:, None] * (1 - t * 0.6)
            return (st.linear('#8e88a6') * (1 - t) + st.linear('#fff4e4') * t) * tone * (1 - moss * 0.5) + st.linear('#8fa552') * moss * 0.5
        return [box_uv(st.sculpted(f'{name}_stones', f, surface('rock'), 2300, colour), 1.5)]

    def openings(self):
        """Windows and the door: middle x, bottom, half width, height, on the front wall."""
        return [(self.door, 0.42, 0.36, 1.32, 'door'), (0.75, 1.0, 0.40, 0.72, 'window')]

    def walls(self, name):
        f = Field((-self.w - 0.4, -self.d - 0.3, 0.25), (self.w + 0.6, self.d + 0.3, self.h + self.r + 0.2), 0.05)
        body = lambda p: np.maximum.reduce([
            np.abs(p[..., 0] - lean(p[..., 2], self.tilt)) - self.w * (1 + 0.045 * p[..., 2] / self.h),
            np.abs(p[..., 1]) - self.d * (1 + 0.045 * p[..., 2] / self.h),
            0.35 - p[..., 2],
            # the gables
            ((np.abs(p[..., 0] - lean(p[..., 2], self.tilt)) / (self.w * 1.05)) * self.r + p[..., 2] - self.h - self.r + 0.10) * 0.72,
        ]) + 0.03
        f.add((body, f.low, V(*[a[-1] for a in f.axes])))
        # Hollow below the roof, which sags lower than a straight gable.
        f.cut(box((lean(self.h + 1, self.tilt), 0, self.h + 1.4), (self.w * 1.2, self.d - 0.10, 1.5), 0.02))
        for x, z, half, height, kind in self.openings():
            f.cut(box((x + lean(z, self.tilt), -self.d - 0.05, z + height / 2), (half, 0.24, height / 2), 0.05))
        f.displace(lambda p: 0.018 * noise(p, 2.4, 2) + 0.005 * noise(p, 11, 5))
        def colour(v):
            t = np.clip((v[:, 2] - 0.3) / 1.0, 0, 1)[:, None]
            c = st.linear('#c2ab9c') * (1 - t) + st.linear(self.plaster) * t
            hole = (v[:, 1] > -self.d + 0.06) & (v[:, 1] < -self.d + 0.30) & (np.abs(v[:, 0]) < self.w - 0.2) & (v[:, 2] < self.h)
            c[hole] = c[hole] * 0.25
            return c
        return [box_uv(st.sculpted(f'{name}_plaster', f, surface('plaster', roughness=0.95), 1500, colour), 2.0)]

    def frame(self, name):
        m = Mesh()
        c, w, d, h = self.corner, self.w, self.d, self.h
        for sx in (-1, 1):
            for sy in (-1, 1):
                m.timber(c(sx, sy, 0.36), c(sx, sy, h + 0.05), 0.25, 0.25, OAK, (0, sy, 0))
        for z, t in ((0.44, 0.17), (h - 0.02, 0.24)):
            m.timber(c(-1, -1, z, 0.08), c(1, -1, z, 0.08), t, 0.20, OAK, pieces=4)
            m.timber(c(-1, 1, z, 0.08), c(1, 1, z, 0.08), t, 0.20, OAK, (0, 1, 0))
            for sx in (-1, 1):
                m.timber(c(sx, -1, z), c(sx, 1, z), t, 0.19, OAK, (sx, 0, 0))
        front = lambda x, z, out=0.045: V(x + lean(z, self.tilt), -d * (1 + 0.045 * z / h) - out, z)
        # Braces and posts on the front and on the sides.
        m.timber(front(0.12, 0.45), front(0.10, h - 0.1), 0.17, 0.13, OAK)
        m.timber(front(w - 0.12, 0.5), front(0.86, 0.96), 0.14, 0.11, OAK)
        for sx in (-1, 1):
            side = lambda y, z: V(sx * (w * (1 + 0.045 * z / h) + 0.045) + lean(z, self.tilt), y, z)
            m.timber(side(0, 0.45), side(0.02, h - 0.1), 0.17, 0.12, OAK, (sx, 0, 0))
            m.timber(side(-d + 0.15, h - 0.2), side(-0.1, 0.62), 0.14, 0.10, OAK, (sx, 0, 0))
            m.timber(side(d - 0.15, h - 0.2), side(0.1, 0.62), 0.14, 0.10, OAK, (sx, 0, 0))
        # Gable: a king post, a collar and two struts.
        top = self.h + self.r
        for sy in (-1, 1):
            g = lambda x, z: V(x + lean(z, self.tilt), sy * (d * 1.045 + 0.06), z)
            m.timber(g(0, h + 0.05), g(0, top - 0.25), 0.17, 0.12, OAK, (0, sy, 0))
            m.timber(g(-w * 0.52, h + self.r * 0.46), g(w * 0.52, h + self.r * 0.46), 0.16, 0.12, OAK, (0, sy, 0))
            for sx in (-1, 1):
                m.timber(g(sx * w * 0.86, h + 0.12), g(sx * 0.08, h + self.r * 0.44), 0.13, 0.10, OAK, (0, sy, 0))
        # Around the openings.
        for x, z, half, height, kind in self.openings():
            a, b = z - 0.03, z + height + 0.05
            for s in (-1, 1):
                m.timber(front(x + s * (half + 0.05), a), front(x + s * (half + 0.05), b), 0.14, 0.17, OAK, wobble=0.006)
            m.timber(front(x - half - 0.18, b), front(x + half + 0.18, b), 0.17, 0.22, OAK, pieces=2)
            if kind == 'window':
                m.timber(front(x - half - 0.20, a - 0.02, 0.09), front(x + half + 0.20, a - 0.02, 0.09), 0.11, 0.26, OAK, pieces=2)
                m.timber(front(x, a, -0.05), front(x, b, -0.05), 0.055, 0.06, OAK, pieces=1)
                m.timber(front(x - half, z + height * 0.55, -0.05), front(x + half, z + height * 0.55, -0.05), 0.055, 0.06, OAK, pieces=1)
                for s in (-1, 1):  # shutters
                    for i in range(3):
                        px = x + s * (half + 0.20 + i * 0.125)
                        m.timber(front(px, z + 0.02, 0.09 + i * 0.012), front(px, z + height - 0.03, 0.09 + i * 0.012), 0.118, 0.045, '#6fae9f', wobble=0.004, pieces=1)
                    for k in (0.2, 0.8):
                        m.timber(front(x + s * (half + 0.14), z + height * k, 0.135), front(x + s * (half + 0.50), z + height * k, 0.155), 0.07, 0.03, '#5b9488', wobble=0, pieces=1)
        return [m.build(f'{name}_frame', surface('oak'))]

    def door_part(self, name):
        x, z, half, height, _ = self.openings()[0]
        m = Mesh()
        y = -self.d - 0.02
        for i in range(4):
            px = x + (i - 1.5) * half * 0.5
            m.timber((px + lean(z, self.tilt), y, z), (px + lean(z + height, self.tilt), y, z + height - 0.02 - 0.05 * abs(i - 1.5)), half * 0.49, 0.07, '#d5694a', wobble=0.004, pieces=2)
        for k in (0.2, 0.75):
            m.timber((x - half * 0.95, y - 0.05, z + height * k), (x + half * 0.95, y - 0.05, z + height * k), 0.09, 0.04, '#8a4634', wobble=0, pieces=1)
        f = Field((x + 0.05, y - 0.16, z + 0.45), (x + 0.33, y, z + 0.75), 0.008)
        f.add(ring((x + 0.2, y - 0.09, z + 0.6), 0.05, 0.014, (90, 0, 0)))
        f.add(ball((x + 0.2, y - 0.08, z + 0.65), 0.024), 0.01)
        return [m.build(f'{name}_door', surface('oak')), st.sculpted(f'{name}_knob', f, metal(), 160, lambda v: np.tile(st.linear('#e8b04a'), (len(v), 1)))]

    def panes(self, name):
        """Warm light behind the windows."""
        m = Mesh()
        for x, z, half, height, kind in self.openings():
            if kind == 'window':
                y = -self.d + 0.10
                p = [V(x - half, y, z), V(x + half, y, z), V(x + half, y, z + height), V(x - half, y, z + height)]
                m.patch(p, [(0, 1, 2, 3)], np.zeros((4, 2)), st.linear('#ffc36a'))
        return [m.build(f'{name}_panes', glow())]

    def roof(self, name, side):
        """One slope with single shingles. `side` -1 is left."""
        m = Mesh()
        r = self.rng
        reach = self.d + 0.42
        eave = self.w * 1.045 + 0.42
        rows, columns = 6, 8
        def at(u, v):
            """u along the ridge 0..1, v from the eave 0 to the ridge 1."""
            y = -reach + 2 * reach * u
            top = self.ridge(y)
            low = V(side * eave + lean(self.h, self.tilt), y, self.h - 0.34 + 0.05 * np.sin(u * 5 + side))
            p = low + (top - low) * v
            p[2] -= 0.17 * np.sin(v * np.pi)  # a soft hollow slope
            return p
        normal = lambda u, v: _unit(np.cross(at(u, v + 0.02) - at(u, v), at(u + 0.02, v) - at(u, v)) * -side)
        for i in range(rows):
            for k in range(columns + i % 2):
                shift = 0.5 * (i % 2)
                u0, u1 = np.clip([(k - shift) / columns, (k + 1 - shift) / columns], 0, 1)
                if u1 - u0 < 0.02:
                    continue
                gap = 0.004
                v0, v1 = i / rows - r.uniform(0.015, 0.055), min(1.0, (i + 1.35) / rows)
                up = normal((u0 + u1) / 2, (v0 + v1) / 2 if v0 > 0 else 0.1)
                turn = r.uniform(-0.012, 0.012)
                p = [at(u0 + gap, v1), at(u1 - gap, v1), at(u1 - gap, v0 + 0.03 + turn), at((u0 + u1) / 2 + 0.02, v0), at(u0 + gap, v0 + 0.03 - turn)]
                if side > 0:
                    p = p[::-1]
                # The lower end lies on the row below.
                p = [q + up * (0.075 if j in ((2, 3, 4) if side < 0 else (0, 1, 2)) else 0.0) for j, q in enumerate(p)]
                tone = r.choice(['#ffffff', '#fff2e4', '#e4ecff', '#e6dcec', '#dbe6c4'])
                m.slab(p, 0.05, up, tone, 1.2, 0.035)
        parts = [m.build(f'{name}_shingles', surface('slate', roughness=0.8))]
        b = Mesh()
        for u in (0.005, 0.995):  # barge boards
            for k in range(3):
                b.timber(at(u, k / 3) - V(0, 0, 0.05), at(u, (k + 1) / 3) - V(0, 0, 0.05), 0.24, 0.10, PALE, (0, -1 if u < 0.5 else 1, 0), pieces=1)
        for i in range(6):
            y = 0.06 + i * 0.176
            b.timber(at(y, 0.02) - V(0, 0, 0.13), at(y, 0.32) - V(0, 0, 0.13), 0.10, 0.12, OAK, (0, 0, 1), pieces=1)
        for i in range(5):
            v0, v1 = i / 5, (i + 1) / 5
            under = [at(u, v) - V(0, 0, 0.10) for u, v in ((0.01, v0), (0.5, v0), (0.99, v0), (0.99, v1), (0.5, v1), (0.01, v1))]
            b.patch(under, [(0, 1, 2, 3, 4, 5) if side > 0 else (5, 4, 3, 2, 1, 0)], np.array([(0, v0 * 3), (2, v0 * 3), (4, v0 * 3), (4, v1 * 3), (2, v1 * 3), (0, v1 * 3)]), st.linear('#8c6c5c'))
        if side > 0:
            for i in range(7):
                a, c = self.ridge(-reach + 2 * reach * i / 7), self.ridge(-reach + 2 * reach * (i + 1) / 7)
                b.timber(a + V(0, -0.04, 0.05), c + V(0, 0.04, 0.07), 0.30, 0.13, '#8fa3bb', (0, 0, 1), pieces=1, bevel=0.35)
        parts.append(b.build(f'{name}_boards', surface('oak')))
        return parts

    def chimney(self, name, x=0.9, y=0.35):
        z = self.h + 0.55
        f = Field((x - 0.6, y - 0.6, z - 0.3), (x + 0.7, y + 0.6, z + 2.5), 0.03)
        r = self.rng
        f.add(box((x, y, z + 0.75), (0.30, 0.28, 1.05), 0.05, (0, 3 * self.tilt, 0)))
        for i in range(8):
            for k in range(4):
                a = k * np.pi / 2
                s = 0.09 * (1 if (i + k) % 2 else -1)
                c = V(x + 0.052 * (z + 0.75 - 0 - (z + 0.75)) + np.cos(a) * 0.29 - np.sin(a) * s + 0.052 * (i * 0.235 - 0.9) * self.tilt, y + np.sin(a) * 0.27 + np.cos(a) * s, z - 0.12 + i * 0.235)
                f.add(egg(c, (0.20, 0.14, 0.125) if k % 2 else (0.14, 0.20, 0.125), (0, 0, r.uniform(-8, 8))), 0.01)
        f.add(box((x + 0.05 * self.tilt, y, z + 1.80), (0.42, 0.40, 0.10), 0.04, (0, 4 * self.tilt, 0)), 0.02)
        f.add(disc((x + 0.07 * self.tilt, y, z + 2.02), 0.17, 0.20, 0.04), 0.03)
        f.cut(disc((x + 0.07 * self.tilt, y, z + 2.18), 0.11, 0.14, 0.02))
        f.displace(lambda p: 0.008 * noise(p, 14, 3))
        def colour(v):
            t = np.clip((v[:, 2] - z) / 2.0, 0, 1)[:, None]
            c = st.linear('#fff0dd') * (1 - t * 0.35) * (1 + 0.15 * noise(v, 5, 2)[:, None])
            pot = v[:, 2] > z + 1.88
            c[pot] = st.linear('#ef8f62') * 1.5
            return c
        return [box_uv(st.sculpted(f'{name}_chimney', f, surface('rock'), 1300, colour), 1.3)]

    def all(self, name, chimney=(0.9, 0.35)):
        return {
            f'{name}-base': self.base(name), f'{name}-walls': self.walls(name) + self.panes(name), f'{name}-frame': self.frame(name) + self.door_part(name),
            f'{name}-roofL': self.roof(name + 'L', -1), f'{name}-roofR': self.roof(name + 'R', 1), f'{name}-chimney': self.chimney(name, *chimney),
        }


def _unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def metal(name='metal', colour='#ffffff'):
    return st.bpy.data.materials.get(name) or st.material(name, colour, roughness=0.42, metal=0.65)


def glow():
    return st.bpy.data.materials.get('glowWarm') or st.material('glowWarm', roughness=1, glow='#ffb450', glow_strength=1.0)


def plain(colour, low=None, z0=0.0, z1=1.0):
    def fn(v):
        t = np.clip((v[:, 2] - z0) / (z1 - z0), 0, 1)[:, None]
        return st.linear(low or colour) * (1 - t) + st.linear(colour) * t
    return fn


def lantern(name, x, y, z, s=1.0):
    """A small storm lantern with a warm light, hanging from its ring at (x, y, z)."""
    f = Field((x - 0.16 * s, y - 0.16 * s, z - 0.44 * s), (x + 0.16 * s, y + 0.16 * s, z + 0.03), 0.0085 * s)
    c = lambda dz: (x, y, z + dz * s)
    f.add(ring(c(-0.03), 0.032 * s, 0.009 * s, (90, 0, 0)))
    f.add(cone(c(-0.08), c(-0.13), 0.02 * s, 0.10 * s), 0.01)
    f.add(disc(c(-0.155), 0.115 * s, 0.014 * s, 0.01 * s), 0.008)
    f.add(disc(c(-0.385), 0.105 * s, 0.026 * s, 0.012 * s))
    for i in range(4):
        a = i * np.pi / 2 + 0.78
        f.add(cone((x + np.cos(a) * 0.092 * s, y + np.sin(a) * 0.092 * s, z - 0.15 * s), (x + np.cos(a) * 0.092 * s, y + np.sin(a) * 0.092 * s, z - 0.38 * s), 0.011 * s, 0.011 * s), 0.006)
    g = Field((x - 0.1 * s, y - 0.1 * s, z - 0.4 * s), (x + 0.1 * s, y + 0.1 * s, z - 0.13 * s), 0.01 * s)
    g.add(egg(c(-0.27), (0.066 * s, 0.066 * s, 0.092 * s)))
    return [st.sculpted(f'{name}_iron', f, metal(), 560, plain('#8a6f58')), st.sculpted(f'{name}_flame', g, glow(), 90, plain('#ffd27a'))]


def post(name):
    m = Mesh()
    m.timber((0, 0, -0.2), (0.03, 0, 2.15), 0.17, 0.17, OAK, pieces=4, wobble=0.02)
    m.timber((-0.08, 0, 1.95), (0.62, 0, 2.08), 0.12, 0.12, OAK, wobble=0.008)
    m.timber((0.03, 0, 1.55), (0.36, 0, 2.0), 0.08, 0.08, OAK, pieces=1)
    return [m.build(f'{name}_wood', surface('oak')), *lantern(name, 0.54, 0, 1.98, 1.15)]


def fence(name):
    craft.rng = np.random.default_rng(9)
    m = Mesh()
    for i in range(5):
        x = i * 0.42 - 0.84
        m.timber((x, 0, -0.15), (x + craft.rng.uniform(-0.05, 0.05), 0, craft.rng.uniform(0.62, 0.82)), 0.15, 0.06, PALE, pieces=2, tip=0.72)
    for z in (0.22, 0.52):
        m.timber((-1.06, 0.05, z + 0.02), (1.06, 0.05, z - 0.02), 0.10, 0.06, OAK, pieces=3)
    return [m.build(f'{name}_wood', surface('oak'))]


def crate(name):
    craft.rng = np.random.default_rng(4)
    m = Mesh()
    s = 0.34
    for axis in range(3):
        for sign in (-1, 1):
            n = V(0, 0, 0)
            n[axis] = sign
            u, w = V(*np.roll([1, 0, 0], (axis + 1) % 3)), V(*np.roll([1, 0, 0], (axis + 2) % 3))
            for i in range(3):
                o = w * (i - 1) * 0.215 + n * (s - 0.045) + V(0, 0, s)
                m.timber(o - u * (s - 0.03), o + u * (s - 0.03), 0.205, 0.045, PALE, n, 0.004, pieces=1)
            for i in (-1, 1):
                o = w * i * (s - 0.045) + n * (s - 0.012) + V(0, 0, s)
                m.timber(o - u * s, o + u * s, 0.10, 0.055, OAK, n, 0.004, pieces=1)
    return [m.build(f'{name}_wood', surface('oak'))]


def barrel(name):
    f = Field((-0.4, -0.4, -0.05), (0.4, 0.4, 0.95), 0.016)
    f.add((lambda p: np.maximum(np.linalg.norm(p[..., :2], axis=-1) - (0.285 + 0.055 * np.cos((p[..., 2] - 0.44) * 3.1)), np.abs(p[..., 2] - 0.44) - 0.44) * 0.95, V(-0.4, -0.4, -0.03), V(0.4, 0.4, 0.93)))
    f.cut(disc((0, 0, 0.92), 0.245, 0.075, 0.02))
    f.displace(lambda p: -0.011 * (np.abs(np.sin(np.arctan2(p[:, 1], p[:, 0]) * 7)) < 0.10))
    h = Field((-0.4, -0.4, -0.05), (0.4, 0.4, 0.95), 0.014)
    for z in (0.17, 0.71):
        h.add(disc((0, 0, z), 0.340 if z < 0.2 else 0.340, 0.032, 0.01))
        h.cut(disc((0, 0, z), 0.29, 0.2, 0.01))
    return [tube_uv(st.sculpted(f'{name}_wood', f, surface('oak'), 700, plain('#dcb487', '#94705c', 0, 0.6)), 0.9), st.sculpted(f'{name}_hoops', h, metal(), 420, plain('#8f8794'))]


def well(name):
    craft.rng = np.random.default_rng(12)
    f = Field((-1.0, -1.0, -0.15), (1.0, 1.0, 0.95), 0.03)
    for k in range(4):
        n = 11
        for i in range(n):
            a = (i + 0.5 * (k % 2)) * 2 * np.pi / n
            f.add(egg((np.cos(a) * 0.70, np.sin(a) * 0.70, 0.08 + k * 0.205), (0.165, 0.235, 0.125), (0, 0, np.degrees(a))), 0.012)
    f.add(ring((0, 0, 0.4), 0.70, 0.13, None, 0.3), 0.01)
    f.displace(lambda p: 0.010 * noise(p, 12, 6))
    stones = box_uv(st.sculpted(f'{name}_stones', f, surface('rock'), 2000, lambda v: plain('#fff3e2', '#8d86a6', 0, 0.7)(v) * (1 + 0.16 * noise(v, 5, 1)[:, None])), 1.4)
    m = Mesh()
    for s in (-1, 1):
        m.timber((s * 0.78, 0, 0.5), (s * 0.80, 0, 2.1), 0.15, 0.15, OAK)
        m.timber((s * 0.80, 0, 1.75), (s * 0.35, 0, 2.12), 0.09, 0.09, OAK, pieces=1)
    m.timber((-0.95, 0, 1.55), (0.95, 0, 1.55), 0.13, 0.13, OAK)
    m.timber((-1.05, 0, 2.12), (1.05, 0, 2.12), 0.13, 0.13, OAK)
    r = Mesh()
    for s in (-1, 1):
        up = _unit(V(0, s * 0.62, 0.78))
        for i in range(3):
            for k in range(5):
                x0, x1 = -1.15 + k * 0.46 + (0.2 if i % 2 else 0), -1.15 + (k + 1) * 0.46 + (0.2 if i % 2 else 0) - 0.02
                x0, x1 = np.clip([x0, x1], -1.15, 1.17)
                at = lambda x, v: V(x, s * (0.85 - 0.85 * v), 2.02 + 0.68 * v)
                v0, v1 = i / 3 - 0.05, min(1, (i + 1.3) / 3)
                p = [at(x0, v1), at(x0, v0) + up * 0.05, at((x0 + x1) / 2, v0 - 0.05) + up * 0.05, at(x1, v0) + up * 0.05, at(x1, v1)]
                r.slab(p if s < 0 else p[::-1], 0.04, up, craft.rng.choice(['#ffffff', '#dfe6fb', '#cfe0c0']), 1.2)
    f = Field((-0.2, -0.2, 1.0), (0.2, 0.2, 1.5), 0.012)
    f.add((lambda p: np.maximum(np.linalg.norm(p[..., :2], axis=-1) - 0.09 - 0.12 * (p[..., 2] - 1.02), np.abs(p[..., 2] - 1.16) - 0.13) * 0.95, V(-0.2, -0.2, 1.0), V(0.2, 0.2, 1.32)))
    f.cut(disc((0, 0, 1.32), 0.105, 0.09, 0.01))
    f.add(ring((0, 0, 1.28), 0.12, 0.010, (90, 0, 0)))
    return [stones, m.build(f'{name}_wood', surface('oak')), r.build(f'{name}_roof', surface('slate', roughness=0.8)),
            tube_uv(st.sculpted(f'{name}_bucket', f, surface('oak'), 380, plain('#dcb487')), 0.8)]


def gate(name):
    """An old stone arch over the road."""
    f = Field((-2.1, -0.65, -0.2), (2.1, 0.65, 3.6), 0.042)
    r = np.random.default_rng(3)
    for s in (-1, 1):
        for k in range(6):
            f.add(box((s * 1.5 + r.uniform(-0.04, 0.04), r.uniform(-0.03, 0.03), 0.16 + k * 0.34), (r.uniform(0.36, 0.43), 0.38, 0.165), 0.07, (0, r.uniform(-2, 2), r.uniform(-4, 4))), 0.015)
    for i in range(9):
        a = np.pi * (i + 0.5) / 9
        f.add(box((np.cos(a) * 1.48, 0, 2.0 + np.sin(a) * 1.15), (0.33, 0.36 + (0.06 if i == 4 else 0), 0.255 + (0.05 if i == 4 else 0)), 0.07, (0, -np.degrees(a), 0)), 0.015)
    f.displace(lambda p: 0.022 * noise(p, 5, 3) + 0.008 * noise(p, 17, 4))
    def colour(v):
        n = f.normals(v)
        moss = np.clip((n[:, 2] - 0.4) * 1.8 + 0.6 * noise(v, 4, 2), 0, 1)[:, None]
        base = plain('#fff2de', '#8d86a6', 0, 1.6)(v) * (1 + 0.14 * noise(v, 3, 9)[:, None])
        return base * (1 - moss * 0.8) + st.linear('#9db35c') * moss * 0.8
    return [box_uv(st.sculpted(f'{name}_stones', f, surface('rock'), 2900, colour), 1.7)]


def sign(name):
    m = Mesh()
    m.timber((0, 0, -0.2), (-0.02, 0, 1.45), 0.13, 0.13, OAK, pieces=3)
    m.timber((-0.36, -0.08, 1.22), (0.42, -0.08, 1.16), 0.24, 0.05, PALE, pieces=2)
    m.timber((-0.44, -0.08, 0.92), (0.30, -0.08, 0.96), 0.22, 0.05, PALE, pieces=2)
    return [m.build(f'{name}_wood', surface('oak'))]


VILLAGE = {'post': post, 'fence': fence, 'crate': crate, 'barrel': barrel, 'well': well, 'gate': gate, 'sign': sign}

if __name__ == '__main__':
    st.reset()
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if which in ('all', 'houses'):
        first = House().all('houseA')
        second = House(2.8, 2.9, 2.45, 2.2, -1.2, plaster='#ffe0c4', door=0.62, seed=4)
        second.openings = lambda: [(0.55, 0.42, 0.36, 1.32, 'door'), (-0.62, 1.05, 0.36, 0.70, 'window')]
        both = {**first, **second.all('houseB', (-0.8, 0.4))}
        # Contact shadows of a house belong to the finished house, so all its parts are baked together.
        for prefix in ('houseA', 'houseB'):
            parts = [o for k, p in both.items() if k.startswith(prefix) for o in p]
            for k, p in both.items():
                for o in p:
                    o.hide_render = o not in parts
            st.bake_ao([o for o in parts if not o.data.materials[0].name.startswith('glow')], 0.8, 0.7, floor=0.0, samples=24)
        for p in both.values():
            for o in p:
                o.hide_render = False
        empties = {k: craft.group(k, p) for k, p in both.items()}
        print({k: sum(len(o.data.polygons) for o in p) for k, p in both.items()})
        st.export('houses', [*empties.values(), *[o for p in both.values() for o in p]])
        for k, e in empties.items():
            if k.startswith('houseB'):
                e.location = (4.9, 0, 0)
        st.light(power=4.4, sun=(52, 0, -48), strength=0.75, colour='#ffdfa8')
        st.shoot('houses', (2.4, 0, 2.0), 13.5, [(-16, 9), (38, 12)], 1150, 760, 50, 28, '#7d9a4e')
    if which in ('all', 'village'):
        if which == 'all':
            st.reset()
        empties = craft.finish('village', {k: fn(k) for k, fn in VILLAGE.items()})
        x = 0
        for name, e in empties.items():
            wide = {'gate': 4.4, 'well': 2.7, 'fence': 2.4}.get(name, 1.2)
            e.location = (x + wide / 2, 0, 0)
            x += wide
        st.light(power=4.4, sun=(52, 0, -48), strength=0.75, colour='#ffdfa8')
        st.shoot('village', (x / 2, 0, 1.4), x * 1.45, [(-6, 8)], 1900, 640, 50, 24, '#7d9a4e')
