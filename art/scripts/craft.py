"""Carpentry: single timbers, shingles and stones. Cheap in triangles and still never a raw box."""
import numpy as np

import studio as st
from paint import ROOT
from sculpt import V

TEX = st.CACHE / 'textures'
rng = np.random.default_rng(5)


def surface(name, **more):
    """A painted surface as a shared material."""
    return st.bpy.data.materials.get(name) or st.material(name, image=TEX / f'{name}.png', normal=TEX / f'{name}_n.png', **{'roughness': 0.9, **more})


class Mesh:
    """Collects many small parts into one mesh with its own texture positions and colours."""

    def __init__(self):
        self.v, self.n, self.uv, self.c, self.f = [], [], [], [], []

    def patch(self, points, faces, uv, colour, smooth=None):
        """Flat shaded unless `smooth` gives a normal for each point."""
        points, uv = np.asarray(points, np.float32), np.asarray(uv, np.float32)
        colour = np.broadcast_to(colour, points.shape)
        for face in faces:
            a, b, c = points[face[0]], points[face[1]], points[face[2]]
            flat = np.cross(b - a, c - a)
            flat = flat / max(np.linalg.norm(flat), 1e-9)
            k = len(self.v)
            for i in face:
                self.v.append(points[i])
                self.n.append(flat if smooth is None else smooth[i])
                self.uv.append(uv[i])
                self.c.append(colour[i])
            self.f += [(k, k + i, k + i + 1) for i in range(1, len(face) - 1)]

    def timber(self, a, b, wide, thick, colour='#ffffff', side=(0, -1, 0), wobble=0.012, grain=0.9, bevel=0.22, pieces=3, tip=1.0):
        """A beam from a to b. `side` is the direction its wide face looks to."""
        a, b, side = V(*a), V(*b), V(*side)
        length = np.linalg.norm(b - a)
        d = (b - a) / length
        side = side - d * (side @ d)
        side /= np.linalg.norm(side)
        across = np.cross(side, d)
        w, t, e = wide / 2, thick / 2, min(wide, thick) * bevel
        ring = np.array([(-w + e, t), (w - e, t), (w, t - e), (w, -t + e), (w - e, -t), (-w + e, -t), (-w, -t + e), (-w, t - e)])
        around = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([ring, ring[:1]]), axis=0), axis=1))])
        shift = rng.uniform(0, 5, 2)
        tone = st.linear(colour) * rng.uniform(0.84, 1.12)
        rows = []
        for i in range(pieces + 1):
            s = i / pieces
            end = 0.9 if i in (0, pieces) else 1.0  # worn ends
            size = end * (1 + (tip - 1) * s)
            off = rng.normal(0, wobble, 2) if 0 < i < pieces else np.zeros(2)
            rows.append(a + d * length * s + (ring[:, :1] * size + off[0]) * across + (ring[:, 1:] * size + off[1]) * side)
        for i in range(pieces):
            for k in range(8):
                j = (k + 1) % 8
                p = [rows[i][k], rows[i][j], rows[i + 1][j], rows[i + 1][k]]
                u0, u1 = around[k], around[k + 1]
                y0, y1 = length * i / pieces, length * (i + 1) / pieces
                self.patch(p, [(0, 1, 2, 3)], np.array([(u0, y0), (u1, y0), (u1, y1), (u0, y1)]) / grain + shift, tone)
        for row, order in ((rows[0], range(7, -1, -1)), (rows[-1], range(8))):
            self.patch(row, [tuple(order)], ring / grain + shift, tone * 0.8)
        return self

    def slab(self, corners, thick, up, colour, texture=0.9, bevel=0.03, lift=0.0):
        """A shingle or tile: four or more corners of its top side, thinner at the edges."""
        corners, up = np.asarray(corners, np.float32), V(*up)
        middle = corners.mean(0)
        inner = middle + (corners - middle) * (1 - bevel / np.linalg.norm(corners - middle, axis=1, keepdims=True)) + up * (thick + lift)
        rim = corners + up * (thick * 0.55 + lift)
        low = corners - up * thick * 0.5
        along = corners[1] - corners[0]
        along /= np.linalg.norm(along)
        other = np.cross(up, along)
        shift = rng.uniform(0, 5, 2)
        flat = lambda p: np.stack([(p - middle) @ along, (p - middle) @ other], 1) / texture + shift
        tone = st.linear(colour) * rng.uniform(0.8, 1.16) * (1 + rng.normal(0, 0.03, 3))
        n = len(corners)
        self.patch(inner, [tuple(range(n))], flat(inner), tone)
        for a, b, shade in ((rim, inner, 1.12), (low, rim, 0.72)):
            for i in range(n):
                j = (i + 1) % n
                p = [a[i], a[j], b[j], b[i]]
                self.patch(p, [(0, 1, 2, 3)], flat(np.array(p)) + (0.07 if a is low else 0), tone * shade)
        return self

    def build(self, name, mat):
        o = st.add_mesh(name, np.array(self.v), self.f, mat, np.array(self.n), np.array(self.c), np.array(self.uv))
        return o


def group(name, parts):
    """Puts parts under one name, which the game uses to find them."""
    for o in parts:
        o.name = f'mesh_{o.name}'
    empty = st.bpy.data.objects.new(name, None)
    st.bpy.context.scene.collection.objects.link(empty)
    for o in parts:
        o.parent = empty
    return empty


def finish(file, sets, floor=0.0, ao=0.75, distance=0.6, together=True):
    """Bakes soft contact shadows for each set of groups, then writes one file. `sets` = {group name: parts}."""
    everything = [o for parts in sets.values() for o in parts]
    for name, parts in sets.items():
        solid = [o for o in parts if not o.data.materials[0].name.startswith(('glow', 'leaf', 'glass'))]
        for o in everything:
            o.hide_render = o not in parts
        if solid:
            st.bake_ao(solid, ao, distance, floor=floor, samples=24)
    for o in everything:
        o.hide_render = False
    empties = {name: group(name, parts) for name, parts in sets.items()}
    print({name: sum(len(o.data.polygons) for o in parts) for name, parts in sets.items()})
    st.export(file, [*empties.values(), *everything])
    return empties
