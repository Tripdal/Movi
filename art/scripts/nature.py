"""Trees, bushes, rocks, flowers and small things for both worlds."""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import studio as st
from paint import kuwahara, srgb
from sculpt import Field, V, ball, box, cone, curve, disc, egg, noise, ring, rotation, tube

TEX = st.CACHE / 'textures'


def box_uv(o, metres=1.0, turn=0):
    """Projects a repeating texture from the side each face looks to. `metres` is the size of one repeat."""
    me = o.data
    layer = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    v = st.positions(o)
    loops = np.empty(len(me.loops), int)
    me.loops.foreach_get('vertex_index', loops)
    n = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get('normal', n)
    n = np.repeat(np.abs(n.reshape(-1, 3)), 3, 0)
    p = v[loops] / metres
    x, y, z = p.T
    axis = np.argmax(n * V(1, 1, 1.05), 1)
    uv = np.where((axis == 0)[:, None], np.stack([y, z], 1), np.where((axis == 1)[:, None], np.stack([x, z], 1), np.stack([x, y], 1)))
    if turn:
        uv = uv[:, ::-1]
    layer.data.foreach_set('uv', uv.astype(np.float32).ravel())
    return o


def tube_uv(o, metres=1.0):
    """Wraps a texture around standing things such as trunks."""
    me = o.data
    layer = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    v = st.positions(o)
    loops = np.empty(len(me.loops), int)
    me.loops.foreach_get('vertex_index', loops)
    a = np.arctan2(v[:, 1], v[:, 0]) / (2 * np.pi)
    a = a[loops].reshape(-1, 3)
    a = np.where(a.max(1, keepdims=True) - a.min(1, keepdims=True) > 0.5, np.where(a < 0, a + 1, a), a)
    uv = np.stack([a.ravel() * 2, v[loops][:, 2] / metres], 1)
    layer.data.foreach_set('uv', uv.astype(np.float32).ravel())
    return o


# --- leaves ------------------------------------------------------------------------------------------------------
def leaf_picture(name, dark, middle, light, accent, shape='oak', seed=1, count=95):
    """A cluster of painted leaves with a clear edge, 512 pixels."""
    n, k = 512, 3
    rng = np.random.default_rng(seed)
    img = Image.new('RGBA', (n * k, n * k), (0, 0, 0, 0))
    c = n * k / 2
    outline = {
        'oak': [(0, -1), (0.30, -0.72), (0.24, -0.50), (0.48, -0.25), (0.34, 0.0), (0.46, 0.28), (0.20, 0.55), (0, 0.86)],
        'round': [(0, -1), (0.36, -0.62), (0.52, -0.12), (0.44, 0.38), (0.20, 0.72), (0, 0.90)],
        'long': [(0, -1), (0.20, -0.55), (0.27, 0.0), (0.18, 0.5), (0, 0.95)],
    }[shape]
    pts = curve([(x, y, 0) for x, y in outline], 6)[:, :2]
    pts = np.vstack([pts, (pts * [-1, 1])[::-1]])
    order = np.linspace(0, 1, count)
    for i, t in enumerate(order):  # the outer and darker leaves first
        r = (1 - t) ** 0.8 * n * k * 0.36 * rng.uniform(0.75, 1.08)
        a = i * 2.39996 + rng.uniform(-0.3, 0.3)
        x, y = c + np.cos(a) * r, c + np.sin(a) * r
        size = n * k * rng.uniform(0.070, 0.098)
        turn = a + np.pi / 2 + rng.uniform(-0.7, 0.7)
        m = np.array([[np.cos(turn), -np.sin(turn)], [np.sin(turn), np.cos(turn)]])
        p = pts * size @ m.T + [x, y]
        tone = np.clip(t * 0.75 + rng.uniform(-0.15, 0.25), 0, 1)
        col = srgb(dark) + (srgb(middle) - srgb(dark)) * min(1, tone * 2) if tone < 0.5 else srgb(middle) + (srgb(light) - srgb(middle)) * (tone * 2 - 1)
        if rng.random() < 0.06:
            col = srgb(accent) * 0.7 + col * 0.3
        d = ImageDraw.Draw(img)
        rgb = lambda q: tuple(int(255 * np.clip(z, 0, 1)) for z in q)
        d.polygon([tuple(q + [0, size * 0.10]) for q in p], fill=(*rgb(col * 0.62), 255))
        d.polygon([tuple(q) for q in p], fill=(*rgb(col), 255))
        half = np.vstack([pts[: len(pts) // 2], [[0, 0.9]]]) * size * [0.92, 0.95] @ m.T + [x, y]
        d.polygon([tuple(q) for q in half], fill=(*rgb(col * 1.13), 255))
        tip, end = np.array([0, -0.8]) * size @ m.T + [x, y], np.array([0, 0.9]) * size @ m.T + [x, y]
        d.line([tuple(tip), tuple(end)], fill=(*rgb(col * 0.72), 255), width=k * 2)
    small = np.asarray(img.resize((n, n), Image.LANCZOS), np.float32) / 255
    solid = small[..., 3:] > 0.5
    rgb = small[..., :3] / np.maximum(small[..., 3:], 1e-3)
    # Fill the empty part with the nearest leaf colour, otherwise dark rims show up from far away.
    filled, mask = rgb * solid, solid.astype(np.float32)
    from scipy.ndimage import distance_transform_edt

    near = distance_transform_edt(~solid[..., 0], return_distances=False, return_indices=True)
    filled = filled[near[0], near[1]]
    out = np.concatenate([filled, small[..., 3:]], -1)
    path = TEX.parent / f'leaf-{name}.png'
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(path)
    return path


def cards(name, blobs, per, size, mat, seed=1, low=0.0, top=1.0, tint_low='#8a93a4', tint_top='#ffffff'):
    """Leaf clusters around soft balls. Normals point away from the crown, so the light falls on it as on one soft shape."""
    rng = np.random.default_rng(seed)
    v, n, c, uv, f = [], [], [], [], []
    middle = np.average([b[0] for b in blobs], 0, [b[1] for b in blobs])
    for centre, r in blobs:
        count = max(5, int(per * (r / 0.7) ** 2))
        for i in range(count):
            z = 1 - 2 * (i + 0.5) / count
            a = i * 2.39996 + rng.uniform(0, 0.4)
            d = V(np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z)
            if d[2] < -0.75:
                continue
            p = V(*centre) + d * r * rng.uniform(0.72, 1.0)
            # Skip what is deep inside another ball.
            if any(np.linalg.norm(p - V(*c2)) < r2 * 0.62 for c2, r2 in blobs if c2 is not centre):
                continue
            face = d + rng.normal(size=3) * 0.42
            face /= np.linalg.norm(face)
            side = np.cross(face, rng.normal(size=3))
            side /= np.linalg.norm(side)
            up = np.cross(side, face)
            s = size * rng.uniform(0.8, 1.2)
            soft = d * 0.75 + (p - middle) / np.linalg.norm(p - middle) * 0.5 + V(0, 0, 0.18)
            soft /= np.linalg.norm(soft)
            height = np.clip((p[2] - low) / (top - low), 0, 1)
            depth = np.clip(np.linalg.norm(p - V(*centre)) / r, 0, 1)
            shade = (st.linear(tint_low) * (1 - height) + st.linear(tint_top) * height) * (0.66 + 0.34 * depth) * rng.uniform(0.86, 1.10)
            k = len(v)
            for a1, b1 in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v.append(p + side * a1 * s + up * b1 * s)
                n.append(soft * 0.85 + (side * a1 + up * b1) * 0.18)
                c.append(shade)
                uv.append((0.5 + a1 / 2, 0.5 + b1 / 2))
            f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    n = np.array(n) / np.linalg.norm(n, axis=1, keepdims=True)
    return st.add_mesh(name, np.array(v), f, mat, n, np.array(c), np.array(uv))


def bark_mat():
    return st.material('bark', image=TEX / 'bark.png', normal=TEX / 'bark_n.png', roughness=0.95)


def painted(lowest, highest, dark='#6b5f86', light='#ffffff'):
    """Darker and bluer at the bottom, as if the light came from above."""
    def colour(v):
        t = np.clip((v[:, 2] - lowest) / (highest - lowest), 0, 1)[:, None]
        return st.linear(dark) * (1 - t) + st.linear(light) * t
    return colour


def oak(name, seed, height=4.2, lean=0.25, triangles=1900, leaf='ember', far=False):
    """An old crooked tree: wide roots, a bent trunk and heavy arms that carry the crown."""
    rng = np.random.default_rng(seed)
    f = Field((-1.9, -1.9, -0.15), (1.9, 1.9, height * 0.92), 0.034)
    top = V(lean, 0.1, height * 0.52)
    f.add(tube([(0, 0, -0.1), (0.04 - lean * 0.4, 0, height * 0.17), (lean * 0.2, 0.06, height * 0.34), top], [0.40, 0.25, 0.21, 0.19], 9))
    for i in range(6):
        a = i * 1.047 + rng.uniform(-0.25, 0.25)
        d = V(np.cos(a), np.sin(a), 0)
        f.add(tube([d * 0.16 + V(0, 0, 0.42), d * 0.42 + V(0, 0, 0.12), d * rng.uniform(0.72, 1.0) + V(0, 0, -0.06)], [0.15, 0.12, 0.045], 7), 0.12)
    ends = []
    count = 5
    for i in range(count):
        a = i * 2 * np.pi / count + rng.uniform(-0.3, 0.3)
        reach, rise = rng.uniform(0.75, 1.25), rng.uniform(0.14, 0.34) * height
        d = V(np.cos(a), np.sin(a), 0)
        start = V(lean * 0.6, 0.06, height * rng.uniform(0.36, 0.48))
        end = top + d * reach + V(0, 0, rise - 0.25)
        f.add(tube([start, start * 0.4 + end * 0.6 + V(0, 0, -0.10) + d * 0.1, end], [0.15, 0.095, 0.045], 7), 0.09)
        ends.append(end)
    f.add(tube([top - V(0, 0, 0.2), top + V(0.05, 0, height * 0.24)], [0.17, 0.06], 5), 0.08)
    f.cut(egg((lean * 0.05, -0.27, height * 0.20), (0.085, 0.09, 0.13)), 0.05)
    f.displace(lambda p: 0.022 * np.sin(np.arctan2(p[:, 1], p[:, 0]) * 9 + p[:, 2] * 2.2 + noise(p, 3, seed)) + 0.012 * noise(p, 14, seed + 2))
    trunk = tube_uv(st.sculpted(f'{name}_trunk', f, bark_mat(), triangles, painted(-0.1, height * 0.6, '#77698f')), 1.1)
    blobs = [(tuple(e + V(0, 0, 0.18)), rng.uniform(0.66, 0.90)) for e in ends]
    blobs += [(tuple(top + V(0.05, 0.05, height * 0.30)), 0.98), (tuple(top + V(-0.35, 0.3, height * 0.17)), 0.80), (tuple(top + V(0.45, -0.25, height * 0.19)), 0.78)]
    low, high = min(b[0][2] - b[1] for b in blobs), max(b[0][2] + b[1] for b in blobs)
    leaves = cards(f'{name}_leaves', blobs, 11 if far else 26, 0.60 if far else 0.40, leaf_mat(leaf), seed, low, high)
    core = Field((-2.6, -2.6, height * 0.35), (2.6, 2.6, height * 1.25), 0.07)
    for c, r in blobs:
        core.add(ball(c, r * 0.66), 0.25)
    core.displace(lambda p: 0.05 * noise(p, 5, seed))
    dark = {'ember': ('#3d5236', '#6d8a42'), 'autumn': ('#7a4030', '#d07c36')}[leaf]
    inner = st.sculpted(f'{name}_core', core, st.material('leafCore', roughness=1), 150 if far else 420, painted(low, high, *dark))
    return [trunk, leaves, inner]


LEAVES = {
    'ember': ('#2f4d33', '#5c8440', '#a8b557', '#e0a040', 'oak', 1),
    'autumn': ('#8a3d22', '#d9762f', '#f7bc56', '#c23b28', 'oak', 2),
    'bush': ('#33563a', '#5f9148', '#a9c462', '#f2a7a0', 'round', 3),
    'vine': ('#3a5c3a', '#74944a', '#b8bf62', '#e0a040', 'long', 4),
}


def leaf_mat(name):
    found = st.bpy.data.materials.get(f'leaf-{name}')
    return found or st.material(f'leaf-{name}', image=leaf_picture(name, *LEAVES[name][:5], seed=LEAVES[name][5]), roughness=0.9, alpha=True, double=True)


def bush(name, seed, leaf='bush'):
    rng = np.random.default_rng(seed)
    blobs = [((0, 0, 0.28), 0.42)] + [((np.cos(a) * 0.40, np.sin(a) * 0.36, 0.17), rng.uniform(0.24, 0.34)) for a in (0.3, 1.9, 3.5, 5.0)]
    core = Field((-0.9, -0.9, -0.15), (0.9, 0.9, 0.9), 0.04)
    for c, r in blobs:
        core.add(ball(c, r * 0.68), 0.1)
    return [cards(f'{name}_leaves', blobs, 46, 0.19, leaf_mat(leaf), seed, -0.05, 0.7),
            st.sculpted(f'{name}_core', core, st.material('leafCore', roughness=1), 200, painted(-0.1, 0.7, *{'bush': ('#3a5a3c', '#6f9a4a'), 'ember': ('#3d5236', '#6d8a42')}[leaf]))]


def rock(name, seed, size=(0.7, 0.55, 0.5), triangles=900):
    """A boulder cut by a few flat blows, then worn round."""
    rng = np.random.default_rng(seed)
    m = max(size) * 1.35
    f = Field((-m, -m, -0.25), (m, m, size[2] * 1.7), m / 42)
    f.add(egg((0, 0, size[2] * 0.42), size))
    for _ in range(4):
        a = rng.uniform(0, 6.28)
        f.add(egg((np.cos(a) * size[0] * 0.55, np.sin(a) * size[1] * 0.55, size[2] * rng.uniform(0.05, 0.35)), V(*size) * rng.uniform(0.35, 0.6)), 0.05)
    for _ in range(11):
        d = rng.normal(size=3)
        d[2] = abs(d[2]) * 0.8
        d /= np.linalg.norm(d)
        far = np.linalg.norm(d * V(*size)) * rng.uniform(0.72, 0.92)
        d32 = d.astype(np.float32)
        plane = (lambda p, d=d32, far=far: far - (p - V(0, 0, size[2] * 0.42)) @ d, V(-m, -m, -1), V(m, m, m * 2))
        f.cut(plane, 0.025 * m)
    f.displace(lambda p: 0.022 * m * noise(p, 7 / m, seed) + 0.006 * m * noise(p, 26 / m, seed + 4))
    def colour(v):
        n = f.normals(v)
        moss = np.clip((n[:, 2] - 0.55) * 2.6 + 0.5 * noise(v, 6, seed), 0, 1)[:, None]
        base = painted(-0.1, size[2] * 1.2, '#7a78a8')(v)
        return base * (1 - moss) + st.linear('#b7cf72') * base * moss * 1.15
    o = st.sculpted(name, f, st.material('rock', image=TEX / 'rock.png', normal=TEX / 'rock_n.png', roughness=0.95), triangles, colour)
    return [box_uv(o, 1.4)]


def mushroom(name, seed, cap='#d8483a'):
    rng = np.random.default_rng(seed)
    f, s, d = Field((-0.3, -0.3, -0.05), (0.3, 0.3, 0.42), 0.0085), Field((-0.3, -0.3, -0.05), (0.3, 0.3, 0.42), 0.0085), Field((-0.3, -0.3, -0.05), (0.3, 0.3, 0.45), 0.006)
    for x, y, h, r in ((0, 0, 0.24, 0.125), (0.13, -0.06, 0.13, 0.075), (-0.11, -0.05, 0.10, 0.060)):
        s.add(tube([(x, y, -0.03), (x + 0.012, y, h * 0.5), (x, y, h)], [r * 0.40, r * 0.27, r * 0.30], 6), 0.01)
        f.add(egg((x, y, h), (r, r, r * 0.72)))
        f.cut(egg((x, y, h - r * 0.52), (r * 0.95, r * 0.95, r * 0.62)), 0.012)
        for _ in range(6):
            a, e = rng.uniform(0, 6.28), rng.uniform(0.35, 1.35)
            p = V(x + np.cos(a) * np.cos(e) * r, y + np.sin(a) * np.cos(e) * r, h + np.sin(e) * r * 0.72)
            d.add(ball(p, r * rng.uniform(0.09, 0.16)))
    mat = st.material('small', roughness=0.7)
    return [st.sculpted(f'{name}_cap', f, mat, 620, painted(0.0, 0.3, '#7c2540', cap)), st.sculpted(f'{name}_stem', s, mat, 300, painted(-0.03, 0.2, '#a58f9c', '#fff0d8')),
            st.sculpted(f'{name}_dots', d, mat, 420, lambda v: np.tile(st.linear('#fff4df'), (len(v), 1)))]


def flowers(name, seed, colour, middle='#ffd76a', count=7, height=0.26):
    """A small bunch with real petals."""
    rng = np.random.default_rng(seed)
    v, f, c, n = [], [], [], []
    def quad(points, col, normal):
        k = len(v)
        v.extend(points)
        c.extend(col)
        n.extend([normal] * len(points))
        return k
    for _ in range(count):
        a, r = rng.uniform(0, 6.28), rng.uniform(0.02, 0.17)
        base = V(np.cos(a) * r, np.sin(a) * r, 0)
        h = height * rng.uniform(0.65, 1.1)
        tip = base * 1.5 + V(0, 0, h)
        w = 0.005
        k = quad([base - V(w, 0, 0), base + V(w, 0, 0), tip + V(w * 0.6, 0, 0), tip - V(w * 0.6, 0, 0)], [st.linear('#46743a')] * 2 + [st.linear('#7fae4c')] * 2, V(0, -0.3, 0.95))
        f.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)])
        for s in (-1, 1):  # leaves
            q = base + V(0, 0, h * 0.25)
            e = q + V(s * 0.05, rng.uniform(-0.03, 0.03), 0.05)
            k = quad([q, q * 0.5 + e * 0.5 + V(0, 0.012, 0.012), e, q * 0.5 + e * 0.5 + V(0, -0.012, 0.012)], [st.linear('#5b8c40')] * 4, V(0, 0, 1))
            f.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)])
        m = rotation(rng.uniform(-35, 15), rng.uniform(-25, 25), rng.uniform(0, 360))
        size = rng.uniform(0.030, 0.042)
        tone = rng.uniform(0.85, 1.1)
        for i in range(5):
            t = i * 2 * np.pi / 5
            d, q = V(np.cos(t), np.sin(t), 0), V(-np.sin(t), np.cos(t), 0)
            pts = [V(0, 0, 0), d * 0.6 + q * 0.42 + V(0, 0, 0.18), d * 1.05 + q * 0.2 + V(0, 0, 0.22), d * 1.05 - q * 0.2 + V(0, 0, 0.22), d * 0.6 - q * 0.42 + V(0, 0, 0.18)]
            k = quad([tip + m @ (p * size) for p in pts], [st.linear(colour) * 0.7 * tone] + [st.linear(colour) * tone] * 4, (m @ V(0, 0, 1)) * 0.6 + V(0, 0, 0.5))
            f.extend([(k, k + 2, k + 1), (k, k + 3, k + 2), (k, k + 4, k + 3)])
        k = quad([tip + m @ (V(np.cos(t), np.sin(t), 0.9) * size * 0.30) for t in np.arange(6) * np.pi / 3], [st.linear(middle)] * 6, V(0, 0, 1))
        f.extend([(k, k + i, k + i + 1) for i in range(1, 5)])
    return [st.add_mesh(name, np.array(v), f, st.material('petals', roughness=0.8, double=True), np.array(n) / np.linalg.norm(n, axis=1, keepdims=True), np.array(c))]


def stump(name):
    f = Field((-0.7, -0.7, -0.12), (0.7, 0.7, 0.75), 0.016)
    f.add(tube([(0, 0, -0.1), (0, 0, 0.52)], [0.36, 0.29], 3))
    for i in range(6):
        a = i * 1.05 + 0.3
        d = V(np.cos(a), np.sin(a), 0)
        f.add(tube([d * 0.2 + V(0, 0, 0.26), d * 0.4 + V(0, 0, 0.07), d * 0.60 + V(0, 0, -0.06)], [0.11, 0.09, 0.03], 6), 0.08)
    f.cut(box((0, 0, 0.92), (1, 1, 0.42), 0.01, (7, 4, 0)), 0.02)
    f.displace(lambda p: 0.012 * np.sin(np.arctan2(p[:, 1], p[:, 0]) * 13) * (p[:, 2] < 0.46) + 0.006 * noise(p, 20, 2) + 0.004 * np.sin(np.linalg.norm(p[:, :2], axis=1) * 130) * (p[:, 2] > 0.46))
    def colour(v):
        ring_t = (f.normals(v)[:, 2] > 0.75) & (v[:, 2] > 0.4)
        c = painted(-0.1, 0.5, '#77698f')(v)
        c[ring_t] = st.linear('#ffe2b0') * 1.7
        return c
    return [tube_uv(st.sculpted(name, f, bark_mat(), 800, colour), 1.0)]


ITEMS = {
    'oak-a': lambda: oak('oak-a', 3), 'oak-b': lambda: oak('oak-b', 8, 5.2, -0.35), 'oak-c': lambda: oak('oak-c', 12, 3.6, 0.15, 1700, 'autumn'),
    'oak-a-far': lambda: oak('oak-a-far', 3, triangles=420, far=True), 'oak-b-far': lambda: oak('oak-b-far', 8, 5.2, -0.35, 420, far=True),
    'oak-c-far': lambda: oak('oak-c-far', 12, 3.6, 0.15, 420, 'autumn', True),
    'bush-a': lambda: bush('bush-a', 2), 'bush-b': lambda: bush('bush-b', 6, 'ember'),
    'rock-a': lambda: rock('rock-a', 2, triangles=560), 'rock-b': lambda: rock('rock-b', 5, (0.45, 0.6, 0.85), 560), 'rock-c': lambda: rock('rock-c', 9, (1.1, 0.8, 0.45), 700),
    'mushroom': lambda: mushroom('mushroom', 1),
    'flowers-a': lambda: flowers('flowers-a', 1, '#fff3e4'), 'flowers-b': lambda: flowers('flowers-b', 4, '#b58cf0'), 'flowers-c': lambda: flowers('flowers-c', 7, '#ff8f6e'),
    'stump': lambda: stump('stump'),
}

if __name__ == '__main__':
    st.reset()
    groups = []
    chosen = sys.argv[1:] or list(ITEMS)
    everything = []
    for name in chosen:
        parts = ITEMS[name]()
        solid = [o for o in parts if not o.name.endswith(('_leaves', '_core')) and not name.startswith('flowers')]
        for o in everything:
            o.hide_render = True
        if solid:
            st.bake_ao(solid, 0.7, 0.5, floor=0.0, samples=24)
        for o in everything:
            o.hide_render = False
        everything += parts
        for o in parts:
            o.name = f'mesh_{o.name}'  # the group keeps the plain name
        empty = st.bpy.data.objects.new(name, None)
        st.bpy.context.scene.collection.objects.link(empty)
        for o in parts:
            o.parent = empty
        groups.append((name, empty, parts))
    print({name: sum(len(o.data.polygons) for o in parts) for name, _, parts in groups})
    if not sys.argv[1:]:
        st.export('nature', [o for _, e, parts in groups for o in (e, *parts)])
    x = 0
    for name, empty, _ in groups:
        wide = 3.8 if name.startswith('oak') else 1.5 if 'rock' in name or 'bush' in name else 0.8
        empty.location = (x + wide / 2, 0 if name.startswith('oak') else -1.2, 0)
        x += wide
    st.light(power=4.2, sun=(52, 0, 40), strength=0.75, colour='#ffe2b0')
    st.shoot('nature', (x / 2, 0, 1.9), x * 1.42, [(0, 7)], 1900, 760, 50, 24, '#7d9a4e')
