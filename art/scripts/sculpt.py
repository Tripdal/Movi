"""Sculpting with smooth merged shapes. A Field is a grid of distances. Shapes are merged into it with a soft seam,
then the surface becomes one clean mesh. Units are metres, Z is up, characters face -Y."""
import numpy as np
from scipy.ndimage import map_coordinates
from skimage.measure import marching_cubes

V = lambda *p: np.array(p, np.float32)


def smooth_min(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def rotation(x=0, y=0, z=0):
    """Degrees, applied X, then Y, then Z."""
    x, y, z = np.radians([x, y, z])
    rx = np.array([[1, 0, 0], [0, np.cos(x), -np.sin(x)], [0, np.sin(x), np.cos(x)]])
    ry = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
    rz = np.array([[np.cos(z), -np.sin(z), 0], [np.sin(z), np.cos(z), 0], [0, 0, 1]])
    return (rz @ ry @ rx).astype(np.float32)


class Field:
    def __init__(self, low, high, step):
        self.low, self.step = V(*low), step
        n = np.ceil((V(*high) - self.low) / step).astype(int) + 1
        self.axes = [self.low[i] + step * np.arange(n[i], dtype=np.float32) for i in range(3)]
        self.d = np.full(n, 1.0, np.float32)

    # --- merging -------------------------------------------------------------------------------------------------
    def _window(self, low, high, margin):
        cut = []
        for i in range(3):
            a = int(np.clip(np.floor((low[i] - margin - self.low[i]) / self.step), 0, len(self.axes[i]) - 1))
            b = int(np.clip(np.ceil((high[i] + margin - self.low[i]) / self.step) + 1, a + 1, len(self.axes[i])))
            cut.append(slice(a, b))
        cut = tuple(cut)
        grid = np.meshgrid(*[self.axes[i][cut[i]] for i in range(3)], indexing='ij')
        return cut, np.stack(grid, -1)

    def merge(self, shape, k=0.0, mode='add'):
        """`shape` is (function, low corner, high corner). Modes: add, cut, keep (intersection)."""
        fn, low, high = shape
        if mode == 'keep':
            low, high = self.low, V(*[a[-1] for a in self.axes])
        cut, p = self._window(low, high, max(k * 1.2, self.step * 4) + 0.012)
        d, old = fn(p).astype(np.float32), self.d[cut]
        if mode == 'add':
            self.d[cut] = smooth_min(old, d, k)
        elif mode == 'cut':
            self.d[cut] = -smooth_min(-old, d, k)
        else:
            self.d[cut] = -smooth_min(-old, -d, k)
        return self

    def add(self, shape, k=0.0):
        return self.merge(shape, k)

    def cut(self, shape, k=0.0):
        return self.merge(shape, k, 'cut')

    def keep(self, shape, k=0.0):
        return self.merge(shape, k, 'keep')

    def displace(self, fn):
        """Moves the surface outwards by fn(points), in metres. For folds, dents and chisel marks."""
        near = np.abs(self.d) < self.step * 6 + 0.03
        index = np.nonzero(near)
        p = np.stack([self.axes[i][index[i]] for i in range(3)], -1)
        self.d[index] -= fn(p).astype(np.float32)
        return self

    # --- reading -------------------------------------------------------------------------------------------------
    def sample(self, p, grid=None):
        q = ((np.asarray(p) - self.low) / self.step).T
        return map_coordinates(self.d if grid is None else grid, q, order=1, mode='nearest')

    def mesh(self):
        """Vertices, triangles and exact normals."""
        v, f, _, _ = marching_cubes(self.d, 0.0, spacing=(self.step,) * 3)
        v = v.astype(np.float32) + self.low
        return v, f, self.normals(v)

    def normals(self, v, reach=1.0):
        e = self.step * reach
        g = np.stack([self.sample(v + np.eye(3)[i] * e) - self.sample(v - np.eye(3)[i] * e) for i in range(3)], -1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


# --- shapes ------------------------------------------------------------------------------------------------------
def ball(c, r):
    c = V(*c)
    return (lambda p: np.linalg.norm(p - c, axis=-1) - r), c - r, c + r


def egg(c, r, turn=None):
    """Ellipsoid with three radii, optionally turned."""
    c, r = V(*c), V(*r)
    m = np.eye(3, dtype=np.float32) if turn is None else rotation(*turn)

    def fn(p):
        q = (p - c) @ m
        a, b = np.linalg.norm(q / r, axis=-1), np.linalg.norm(q / (r * r), axis=-1)
        return a * (a - 1) / np.maximum(b, 1e-6)

    reach = np.sqrt(((m * r) ** 2).sum(1))
    return fn, c - reach, c + reach


def cone(a, b, ra, rb):
    """Capsule with a different radius at each end."""
    a, b = V(*a), V(*b)
    ab = b - a
    n = max(float(ab @ ab), 1e-9)

    def fn(p):
        t = np.clip(((p - a) @ ab) / n, 0, 1)
        return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)

    r = max(ra, rb)
    return fn, np.minimum(a, b) - r, np.maximum(a, b) + r


def box(c, half, r=0.01, turn=None):
    """Box with rounded edges. `half` is measured from the middle to the side."""
    c, half = V(*c), V(*half)
    m = np.eye(3, dtype=np.float32) if turn is None else rotation(*turn)

    def fn(p):
        q = np.abs((p - c) @ m) - (half - r)
        return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r

    reach = np.abs(m) @ half
    return fn, c - reach, c + reach


def disc(c, radius, half, r=0.01, turn=None):
    """Cylinder with rounded edges, standing on Z."""
    c = V(*c)
    m = np.eye(3, dtype=np.float32) if turn is None else rotation(*turn)

    def fn(p):
        q = (p - c) @ m
        a, b = np.linalg.norm(q[..., :2], axis=-1) - radius + r, np.abs(q[..., 2]) - half + r
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r

    reach = np.abs(m) @ V(radius, radius, half)
    return fn, c - reach, c + reach


def ring(c, radius, r, turn=None, squash=1.0):
    c = V(*c)
    m = np.eye(3, dtype=np.float32) if turn is None else rotation(*turn)

    def fn(p):
        q = (p - c) @ m
        return np.hypot(np.linalg.norm(q[..., :2], axis=-1) - radius, q[..., 2] * squash) - r

    reach = np.abs(m) @ V(radius + r, radius + r, r / min(squash, 1))
    return fn, c - reach, c + reach


def curve(points, n=9):
    """Smooth line through the points (Catmull-Rom)."""
    p = np.array(points, np.float32)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = p[i - 1 : i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    out.append(p[-2])
    return np.array(out, np.float32)


def tube(points, radii, n=6, flat=None):
    """Bent tube with a changing radius: locks of hair, branches, tentacles. `flat` = (normal, factor) squeezes it."""
    line = curve(points, n)
    r = np.interp(np.linspace(0, 1, len(line)), np.linspace(0, 1, len(radii)), radii).astype(np.float32)
    axis = None if flat is None else V(*flat[0]) / np.linalg.norm(flat[0])

    def fn(p):
        best = np.full(p.shape[:-1], 9.0, np.float32)
        for i in range(len(line) - 1):
            a, ab = line[i], line[i + 1] - line[i]
            t = np.clip(((p - a) @ ab) / max(float(ab @ ab), 1e-9), 0, 1)
            q = p - a - t[..., None] * ab
            if axis is not None:
                q = q + (q @ axis)[..., None] * axis * (flat[1] - 1)
            best = np.minimum(best, np.linalg.norm(q, axis=-1) - (r[i] + (r[i + 1] - r[i]) * t))
        return best

    m = r.max()
    return fn, line.min(0) - m, line.max(0) + m


def noise(p, scale, seed=0):
    """Soft bumps between -1 and 1."""
    rng = np.random.default_rng(seed)
    out = 0
    for _ in range(5):
        w = rng.normal(size=3)
        w /= np.linalg.norm(w)
        out = out + np.sin((p @ w.astype(np.float32)) * scale * rng.uniform(0.6, 1.5) + rng.uniform(0, 6.28))
    return out / 3.2
