"""Pim, the hero of both games. Modelled around the skeleton in BONES. Metres, Z up, facing -Y."""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import studio as st
from sculpt import Field, V, ball, box, cone, curve, disc, egg, noise, ring, tube

HEAD = V(0, 0, 1.04)
EYE = V(0.074, -0.139, 1.018)
EYE_R = V(0.041, 0.034, 0.050)
EYE_TURN = 0.30
SKIN = '#ffbf8f'
HAIR = '#b8481f'


def head_field():
    f = Field((-0.27, -0.27, 0.74), (0.27, 0.25, 1.28), 0.0042)
    f.add(egg((0, 0.012, 1.065), (0.188, 0.180, 0.172)))
    f.add(egg((0, -0.045, 0.975), (0.150, 0.128, 0.110)), 0.07)
    for s in (-1, 1):
        f.add(ball((s * 0.088, -0.092, 0.968), 0.066), 0.055)
    f.add(ball((0, -0.112, 0.905), 0.040), 0.055)
    f.add(egg((0, -0.150, 1.105), (0.11, 0.035, 0.05)), 0.06)
    for s in (-1, 1):
        f.cut(egg((s * EYE[0], EYE[1] - 0.030, EYE[2]), (0.046, 0.026, 0.054)), 0.022)
    f.add(egg((0, -0.186, 0.985), (0.023, 0.021, 0.018)), 0.016)
    for s in (-1, 1):
        f.add(egg((s * 0.190, 0.022, 1.005), (0.022, 0.036, 0.048), (0, s * 14, s * -24)), 0.012)
        f.cut(egg((s * 0.212, 0.006, 1.008), (0.016, 0.020, 0.030), (0, s * 14, s * -24)), 0.010)
    f.add(cone((0, 0.02, 0.90), (0, 0.012, 0.76), 0.042, 0.048), 0.03)
    return f


def face_uv(v):
    """Projection from the front. The back of the head falls outside of the drawing, where the picture is plain skin."""
    u = 0.5 + v[:, 0] / 0.46
    w = (v[:, 2] - 0.80) / 0.46
    back = v[:, 1] > 0.02
    return np.stack([np.where(back, 0.02, np.clip(u, 0, 1)), np.where(back, 0.02, np.clip(w, 0, 1))], 1)


def face_picture():
    """Blush, freckles and a soft warm nose, painted with code."""
    n = 1024
    rgb = [int(SKIN[i : i + 2], 16) for i in (1, 3, 5)]
    base = Image.new('RGB', (n, n), tuple(rgb))
    at = lambda x, z: ((0.5 + x / 0.46) * n, (1 - (z - 0.80) / 0.46) * n)
    scale = n / 0.46

    def soft(shapes, colour, blur, amount):
        mask = Image.new('L', (n, n), 0)
        d = ImageDraw.Draw(mask)
        for x, z, rx, rz in shapes:
            cx, cy = at(x, z)
            d.ellipse([cx - rx * scale, cy - rz * scale, cx + rx * scale, cy + rz * scale], fill=int(255 * amount))
        base.paste(Image.new('RGB', (n, n), colour), (0, 0), mask.filter(ImageFilter.GaussianBlur(blur)))

    soft([(s * 0.108, 0.962, 0.036, 0.024) for s in (-1, 1)], '#f0785c', 22, 0.75)
    soft([(0, 0.982, 0.020, 0.014)], '#ee8a68', 12, 0.6)
    soft([(s * 0.195, 1.005, 0.03, 0.05) for s in (-1, 1)], '#ee8a68', 16, 0.45)
    soft([(s * 0.074, 1.018, 0.052, 0.062) for s in (-1, 1)], '#e39a76', 14, 0.55)
    spots = [(0.078, 0.978), (0.098, 0.970), (0.118, 0.980), (0.088, 0.957), (0.110, 0.954), (0.066, 0.964), (0.128, 0.964)]
    soft([(s * x, z, 0.0032, 0.0032) for s in (-1, 1) for x, z in spots] + [(0.008, 0.990, 0.0028, 0.0028)], '#b9643c', 2, 0.85)
    path = st.CACHE / 'hero_face.png'
    base.resize((512, 512), Image.LANCZOS).save(path)
    return path


def eye_picture(name='hero_eye', dark=(0.04, 0.34, 0.40), light=(0.12, 0.42, 0.34), rim=(0.02, 0.16, 0.20), pupil=0.37, size=0.70, white=(0.985, 0.965, 0.94), slit=1.0):
    n = 768
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n * 2 - 1
    y = -y
    out = np.ones((n, n, 3), np.float32) * np.array(white)
    out *= (1 - 0.30 * np.clip((y - 0.35) / 0.65, 0, 1))[..., None]
    mix = lambda a, c, m: a * (1 - m[..., None]) + np.array(c, np.float32) * m[..., None]
    edge = lambda d, w=0.02: np.clip(0.5 - d / w, 0, 1)
    r = np.hypot(x / size, y / size)
    out = mix(out, rim, edge(r - 1))
    glow = np.clip(-y * 1.1 + 0.35, 0, 1)
    ray = 0.5 + 0.5 * np.sin(np.arctan2(y, x) * 26)
    iris = np.stack([a + b * glow + 0.04 * ray for a, b in zip(dark, light)], -1)
    m = edge(r - 0.90, 0.06)[..., None]
    out = out * (1 - m) + iris * m
    out = mix(out, (0.015, 0.05, 0.075), edge(np.hypot(x / slit, y) - pupil))
    out = mix(out, (1, 1, 1), edge(np.hypot(x + 0.23, y - 0.27) - 0.17))
    out = mix(out, (0.85, 1, 1), edge(np.hypot(x - 0.25, y + 0.32) - 0.08) * 0.8)
    path = st.CACHE / f'{name}.png'
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS).save(path)
    return path


def eye_point(s, a, b, grow=1.0):
    """Point on the eye. a: sideways -1..1, b: up -1..1, both on the unit circle seen from the front."""
    r = np.minimum(np.hypot(a, b), 0.999)
    y = -np.sqrt(1 - r * r)
    p = np.stack([a, y, b], -1) * EYE_R * grow
    turn = -s * EYE_TURN  # the eyes sit on a round head, so they look slightly outwards
    c, q = np.cos(turn), np.sin(turn)
    p = np.stack([p[..., 0] * c - p[..., 1] * q, p[..., 0] * q + p[..., 1] * c, p[..., 2]], -1)
    return p + EYE * V(s, 1, 1)


def grid_faces(rows, cols, flip=False):
    f = []
    for i in range(rows - 1):
        for j in range(cols - 1):
            a, b, c, d = i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j
            f += [(a, b, c), (a, c, d)] if not flip else [(a, c, b), (a, d, c)]
    return f


def eyes(mat):
    out = []
    for s in (-1, 1):
        rings, seg = 12, 32
        r = np.sin(np.linspace(0, np.pi / 2, rings))[:, None]
        t = np.linspace(0, 2 * np.pi, seg)[None, :]
        a, b = (r * np.cos(t)).ravel(), (r * np.sin(t)).ravel()
        v = eye_point(s, a, b)
        uv = np.stack([0.5 + a / 2, 0.5 + b / 2], 1)
        o = st.add_mesh(f'eye{s}', v, st.facing(v, grid_faces(rings, seg), v - (EYE * V(s, 1, 1) + V(0, 0.02, 0))), mat, uv=uv)
        out.append(o)
    return out


def lids(mat, skin='#fbb587', lash='#3b1c17', open=0.17, arch=0.10):
    """Upper and lower lids. Shape keys: blink closes, happy raises the lower lid."""
    out = []
    cols, rows = 26, 10
    lash, skin = st.linear(lash), st.linear(skin)

    def cover(s, top, amount, arch):
        """A patch of the eye from the rim to a line at height `edge`."""
        u = np.linspace(-1, 1, cols)
        a = np.sin(u * np.pi / 2) * 0.995
        rim = np.sqrt(np.maximum(0, 1 - a * a))
        edge = np.clip((1 - 2 * amount) + arch * (1 - a * a), -1, 1) * rim if top else np.clip((-1 + 2 * amount) + arch * (1 - a * a), -1, 1) * rim
        start = rim if top else -rim
        pts = []
        for i in range(rows):
            k = i / (rows - 1)
            # The last rows are the lash line: it sticks out a little and then turns inwards.
            grow = (1.085, 1.13 if top else 1.09, 1.0)[max(0, i - rows + 3)]
            kk = min(1, i / (rows - 3) * 0.925 if i < rows - 2 else 1)
            pts.append(eye_point(s, a, start + (edge - start) * kk, grow))
        return np.concatenate(pts)

    for s in (-1, 1):
        for top in (True, False):
            rest = cover(s, top, open if top else 0.03, arch if top else -0.02)
            tint = np.repeat([skin] * (rows - 4) + ([skin, lash * 0.6 + skin * 0.4, lash, lash] if top else [skin, skin, skin * 0.8, skin * 0.6]), cols, 0)
            # An open lid is folded so flat that its front and back cannot be told apart. The closed one shows it.
            shut = cover(s, top, 0.80, -0.12)
            round_ = (shut - EYE * V(s, 1, 1)) / (EYE_R * EYE_R)
            round_ /= np.linalg.norm(round_, axis=1, keepdims=True)
            o = st.add_mesh(f'lid{s}{top}', rest, st.facing(shut, grid_faces(rows, cols), shut - (EYE * V(s, 1, 1) + V(0, 0.02, 0))), mat, normals=round_, colours=tint)
            o.shape_key_add(name='Basis')
            for key, amount, curve in (('blink', 0.80 if top else 0.20, -0.12), ('happy', 0.14 if top else 0.40, 0.12 if top else 0.42), ('angry', 0.34 if top else 0.14, -0.02)):
                k = o.shape_key_add(name=key)
                k.value = 0
                k.data.foreach_set('co', cover(s, top, amount, curve).astype(np.float32).ravel())
            out.append(o)
    return out


def hair_field():
    f = Field((-0.33, -0.33, 0.82), (0.33, 0.33, 1.44), 0.0048)
    f.add(egg((0, 0.030, 1.082), (0.205, 0.192, 0.185)))
    f.add(egg((0, 0.095, 1.00), (0.165, 0.125, 0.135)), 0.05)
    # The hairline: free the face and the neck.
    f.cut(egg((0, -0.185, 1.00), (0.170, 0.165, 0.128)), 0.02)
    f.cut(box((0, 0.0, 0.835), (0.3, 0.3, 0.065), 0.01), 0.02)
    f.cut(egg((0, 0.20, 0.86), (0.13, 0.06, 0.05)), 0.02)
    f.displace(lambda p: 0.0035 * np.sin(np.arctan2(p[:, 0], p[:, 1] - 0.03) * 22 + p[:, 2] * 30))
    crown = V(0.03, 0.055, 1.235)

    def lock(points, radii, flat=0.62, k=0.010):
        mid = np.mean(points, 0) - HEAD
        f.add(tube(points, radii, 7, ((mid[0], mid[1], mid[2] * 0.6), 1 / flat)), k)

    # Fringe: swept from a parting over the left eye to the right, every chunk different.
    part = V(-0.055, -0.075, 1.245)
    for (x, y, z), r, bow in (
        ((-0.198, -0.070, 1.075), 0.040, -0.030), ((-0.150, -0.138, 1.128), 0.036, -0.022),
        ((-0.018, -0.186, 1.158), 0.030, 0.010), ((0.062, -0.190, 1.128), 0.040, 0.018), ((0.128, -0.158, 1.104), 0.040, 0.022),
        ((0.190, -0.085, 1.066), 0.040, 0.026), ((0.105, -0.170, 1.166), 0.032, 0.020),
    ):
        tip = V(x, y, z)
        lift = V(0, -0.030, 0.0)
        a, b = part * 0.62 + tip * 0.38 + lift + V(bow, 0, 0.034), part * 0.24 + tip * 0.76 + lift * 0.5 + V(bow, 0, 0.022)
        lock([part, a, b, tip], [0.026, r, r * 0.80, 0.003], 0.55)
    # Sides and back: three uneven layers, long at the neck, flicking outwards here and there.
    rng = np.random.default_rng(4)
    for level, reach, length, count, shift in ((1.150, 0.196, 0.115, 9, 0.3), (1.075, 0.196, 0.125, 11, 0.0), (1.000, 0.178, 0.105, 10, 0.5)):
        for i in range(count):
            a = np.radians(70 + (i + shift + rng.uniform(-0.18, 0.18)) * (222 / count))
            d, side = V(np.sin(a), -np.cos(a), 0), V(np.cos(a), np.sin(a), 0)
            size, turn = rng.uniform(0.85, 1.2), rng.uniform(-0.030, 0.030)
            p = d * reach + V(0, 0.028, 0)
            lock([d * 0.10 + V(0, 0.03, level + 0.085), p + V(0, 0, level + 0.035), p + d * 0.008 + side * turn * 0.4 + V(0, 0, level - length * 0.5 * size),
                  p + d * rng.uniform(0.006, 0.055) + side * turn + V(0, 0, level - length * size)], [0.026, 0.042 * size, 0.036 * size, 0.003], 0.58)
    # Top: a messy whirl, and two strands that never lie flat.
    for i in range(8):
        a = np.radians(i * 45 + 12)
        d, side = V(np.sin(a), -np.cos(a), 0), V(np.cos(a), np.sin(a), 0)
        drop = rng.uniform(-0.060, -0.020)
        lock([crown, crown + d * 0.060 + V(0, 0, 0.016), crown + d * 0.115 + side * 0.022 + V(0, 0, 0.0), crown + d * 0.165 + side * 0.050 + V(0, 0, drop)],
             [0.022, 0.034, 0.030, 0.003], 0.62)
    lock([crown + V(0, 0, -0.01), crown + V(-0.020, -0.012, 0.045), crown + V(-0.006, -0.030, 0.082), crown + V(0.040, -0.040, 0.094)], [0.030, 0.024, 0.016, 0.003], 0.7, 0.03)
    lock([crown + V(0.01, 0.01, -0.01), crown + V(0.030, 0.012, 0.036), crown + V(0.062, 0.006, 0.054), crown + V(0.092, 0.0, 0.044)], [0.028, 0.020, 0.013, 0.003], 0.7, 0.03)
    # Fine grooves that follow the strands, and no holes between the layers at the back.
    f.add(egg((0, 0.045, 1.085), (0.202, 0.192, 0.182)), 0.012)
    def grooves(p):
        a = np.arctan2(p[:, 0] - 0.01, p[:, 1] - 0.045)
        bend = a + 0.22 * np.sin(p[:, 2] * 14)
        fade = np.clip((1.225 - p[:, 2]) / 0.05, 0, 1)
        return fade * (0.0022 * np.sin(bend * 46) + 0.0013 * np.sin(bend * 83 + 1.3))
    f.displace(grooves)
    return f


def hair_colour(v):
    base, tip, deep = st.linear('#c9521f'), st.linear('#ff9a3d'), st.linear('#8a3018')
    h = np.clip((v[:, 2] - 0.95) / 0.33, 0, 1)[:, None]
    streak = (0.5 + 0.5 * np.sin(np.arctan2(v[:, 0], v[:, 1] - 0.03) * 17 + v[:, 2] * 9))[:, None]
    return (deep * (1 - h) + base * h) * 0.75 + tip * (0.10 + 0.22 * streak * h)


def brows(mat):
    out = []
    for s in (-1, 1):
        f = Field((-0.2, -0.27, 1.05), (0.2, -0.05, 1.19), 0.0026)
        f.add(tube([(s * 0.036, -0.186, 1.098), (s * 0.080, -0.184, 1.108), (s * 0.128, -0.152, 1.086)], [0.0080, 0.0115, 0.004], 6))
        out.append(st.sculpted(f'brow{s}', f, mat, 260, lambda v: np.tile(st.linear('#7a2f17'), (len(v), 1))))
    return out


MOUTHS = ['smile', 'grin', 'oh', 'ouch', 'flat', 'joy', 'focus', 'smirk']


def mouth_picture():
    """Eight mouths in one picture, 4 by 2. Drawn large and scaled down for clean edges."""
    n, k = 256, 4
    sheet = Image.new('RGBA', (n * 4 * 2, n * 2 * 2), (0, 0, 0, 0))
    line, inside, tongue, teeth = (92, 34, 30, 255), (112, 32, 38, 255), (236, 110, 104, 255), (255, 250, 240, 255)
    size = n * k // 2 * 1

    def arc(d, p, w):
        pts = curve([(x, y, 0) for x, y in p], 14)[:, :2] * size
        for a, b in zip(pts[:-1], pts[1:]):
            d.line([tuple(a), tuple(b)], fill=line, width=int(w * size))
        for q in pts:
            r = w * size / 2
            d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=line)

    def opened(img, top, bottom, tooth=True, tong=True):
        pts = np.vstack([curve([(x, y, 0) for x, y in top], 14)[:, :2], curve([(x, y, 0) for x, y in bottom], 14)[:, :2]]) * size
        mask = Image.new('L', img.size, 0)
        ImageDraw.Draw(mask).polygon([tuple(p) for p in pts], fill=255)
        fill = Image.new('RGBA', img.size, inside)
        d = ImageDraw.Draw(fill)
        low, high, left, right = pts[:, 1].max(), pts[:, 1].min(), pts[:, 0].min(), pts[:, 0].max()
        cx = (left + right) / 2
        if tong:
            d.ellipse([cx - (right - left) * 0.30, low - (low - high) * 0.42, cx + (right - left) * 0.30, low + (low - high) * 0.35], fill=tongue)
        if tooth:
            d.rounded_rectangle([left - 9, high - 60, right + 9, high + (low - high) * 0.27], 20, fill=teeth)
        img.paste(fill, (0, 0), mask)
        arc(ImageDraw.Draw(img), top, 0.030)
        arc(ImageDraw.Draw(img), bottom, 0.030)

    for i, name in enumerate(MOUTHS):
        img = Image.new('RGBA', (size, size), (*line[:3], 0))
        d = ImageDraw.Draw(img)
        if name == 'smile':
            arc(d, [(0.24, 0.42), (0.36, 0.55), (0.5, 0.59), (0.64, 0.55), (0.76, 0.42)], 0.045)
        elif name == 'grin':
            opened(img, [(0.20, 0.36), (0.5, 0.42), (0.80, 0.36)], [(0.80, 0.36), (0.70, 0.62), (0.5, 0.72), (0.30, 0.62), (0.20, 0.36)])
        elif name == 'joy':
            opened(img, [(0.17, 0.28), (0.5, 0.33), (0.83, 0.28)], [(0.83, 0.28), (0.76, 0.66), (0.5, 0.86), (0.24, 0.66), (0.17, 0.28)])
        elif name == 'oh':
            opened(img, [(0.36, 0.50), (0.40, 0.34), (0.5, 0.29), (0.60, 0.34), (0.64, 0.50)], [(0.64, 0.50), (0.60, 0.68), (0.5, 0.74), (0.40, 0.68), (0.36, 0.50)], tooth=False)
        elif name == 'ouch':
            opened(img, [(0.20, 0.62), (0.32, 0.42), (0.5, 0.38), (0.68, 0.42), (0.80, 0.62)], [(0.80, 0.62), (0.66, 0.58), (0.5, 0.64), (0.34, 0.58), (0.20, 0.62)], tong=False)
        elif name == 'flat':
            arc(d, [(0.33, 0.50), (0.5, 0.49), (0.67, 0.50)], 0.042)
        elif name == 'focus':
            arc(d, [(0.34, 0.54), (0.44, 0.48), (0.55, 0.50), (0.66, 0.44)], 0.045)
            arc(d, [(0.50, 0.60), (0.56, 0.60)], 0.028)
        else:
            arc(d, [(0.32, 0.50), (0.48, 0.55), (0.62, 0.50), (0.72, 0.38)], 0.045)
        small = img.resize((n * 2 // 2, n * 2 // 2), Image.LANCZOS)
        sheet.paste(small, ((i % 4) * n, (i // 4) * n))
    sheet = sheet.crop((0, 0, n * 4, n * 2))
    # Transparent pixels keep the line colour, otherwise a bright rim shows up.
    a = np.array(sheet)
    a[a[..., 3] == 0, :3] = line[:3]
    path = st.CACHE / 'hero_mouth.png'
    Image.fromarray(a).save(path)
    return path


def mouth(mat, head):
    """A patch that hugs the face. The game shows one of the eight drawings by moving the texture."""
    n = 13
    u, w = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n), indexing='xy')
    x, z = u.ravel() * 0.066, 0.923 + w.ravel() * 0.066
    y = np.full_like(x, -0.30)
    for _ in range(40):  # walk forward until the surface is reached
        d = head.sample(np.stack([x, y, z], 1))
        y += np.clip(d - 0.0016, -0.02, 0.02) * 0.8
    uv = np.stack([(u.ravel() + 1) / 8, 0.5 + (w.ravel() + 1) / 4], 1)
    p = np.stack([x, y, z], 1)
    return st.add_mesh('mouth', p, st.facing(p, grid_faces(n, n), V(0, -1, 0)), mat, uv=uv)


def build_head():
    skin = st.material('skin', image=face_picture(), roughness=0.62)
    plain = st.material('skinPlain', roughness=0.62)
    eye = st.material('eye', image=eye_picture(), roughness=0.12, vertex_colours=False)
    hair = st.material('hair', roughness=0.55)
    lips = st.material('mouth', image=mouth_picture(), roughness=0.7, vertex_colours=False, alpha=True)
    field = head_field()
    head = st.sculpted('head', field, skin, 5200, uv=face_uv)
    parts = {'head': head, 'hair': st.sculpted('hair', hair_field(), hair, 9000, hair_colour)}
    parts['eyes'] = eyes(eye)
    parts['lids'] = lids(plain)
    parts['brows'] = brows(hair)
    parts['mouth'] = mouth(lips, field)
    return parts


# --- skeleton ----------------------------------------------------------------------------------------------------
ARM = V(0.7071, 0, -0.7071)
SHOULDER, ELBOW, WRIST = V(0.112, 0.006, 0.768), V(0.232, 0.010, 0.648), V(0.345, 0.0, 0.535)
HIP, KNEE, ANKLE = V(0.066, 0, 0.440), V(0.072, -0.006, 0.250), V(0.076, 0.012, 0.075)
KNUCKLE = WRIST + ARM * 0.066
mirrored = lambda p: V(-1, 1, 1) * p

BONES = {  # name: (parent, head, tail)
    'root': (None, V(0, 0, 0), V(0, 0, 0.1)),
    'hips': ('root', V(0, 0, 0.455), V(0, 0, 0.53)),
    'spine': ('hips', V(0, 0, 0.53), V(0, 0, 0.64)),
    'chest': ('spine', V(0, 0, 0.64), V(0, 0, 0.79)),
    'neck': ('chest', V(0, 0.012, 0.79), V(0, 0.014, 0.865)),
    'head': ('neck', V(0, 0.014, 0.865), V(0, 0.014, 1.20)),
    'hairTop': ('head', V(0.03, 0.055, 1.225), V(0.04, 0.03, 1.32)),
}
for n, m in (('R', lambda p: p), ('L', mirrored)):
    BONES |= {
        f'shoulder{n}': ('chest', m(V(0.03, 0.006, 0.775)), m(SHOULDER)),
        f'upperArm{n}': (f'shoulder{n}', m(SHOULDER), m(ELBOW)),
        f'foreArm{n}': (f'upperArm{n}', m(ELBOW), m(WRIST)),
        f'hand{n}': (f'foreArm{n}', m(WRIST), m(KNUCKLE)),
        f'fingers{n}': (f'hand{n}', m(KNUCKLE), m(KNUCKLE + ARM * 0.032)),
        f'tips{n}': (f'fingers{n}', m(KNUCKLE + ARM * 0.032), m(KNUCKLE + ARM * 0.066)),
        f'thigh{n}': ('hips', m(HIP), m(KNEE)),
        f'shin{n}': (f'thigh{n}', m(KNEE), m(ANKLE)),
        f'foot{n}': (f'shin{n}', m(ANKLE), m(V(0.080, -0.095, 0.035))),
        f'brow{n}': ('head', m(V(0.080, -0.17, 1.102)), m(V(0.080, -0.21, 1.102))),
    }
for i, x in enumerate((-0.10, 0.0, 0.10)):
    spots = [V(x, 0.085, 0.745), V(x * 1.35, 0.130, 0.56), V(x * 1.7, 0.160, 0.37), V(x * 1.95, 0.180, 0.17)]
    for j in range(3):
        BONES[f'cape{i}{j}'] = ('chest' if j == 0 else f'cape{i}{j - 1}', spots[j], spots[j + 1])
# In the picture the hero's right hand is at +x when seen from behind, which is -x when the hero faces us.
# "R" means +x here. The game maps sides, because it also mirrors.

step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))


def along(v, a, b):
    return (v - a) @ ((b - a) / np.linalg.norm(b - a))


def segment(v, a, b):
    ab = b - a
    t = np.clip(((v - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(v - a - t[:, None] * ab, axis=1)


def torso_weights(v):
    z = v[:, 2]
    a, b, c = step(z, 0.48, 0.57), step(z, 0.60, 0.69), step(z, 0.785, 0.84)
    return {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b * (1 - c), 'neck': a * b * c}


def arm_weights(v, n):
    m = (lambda p: p) if n == 'R' else mirrored
    e, w = step(along(v, m(ELBOW), m(WRIST)), -0.030, 0.030), step(along(v, m(WRIST), m(KNUCKLE)), -0.014, 0.014)
    s = step(along(v, m(SHOULDER), m(ELBOW)), -0.030, 0.035)
    return {f'shoulder{n}': 1 - s, f'upperArm{n}': s * (1 - e), f'foreArm{n}': s * e * (1 - w), f'hand{n}': s * e * w}


def leg_weights(v, n):
    m = (lambda p: p) if n == 'R' else mirrored
    h = step(along(v, m(HIP), m(KNEE)), -0.035, 0.045)
    k, a = step(along(v, m(KNEE), m(ANKLE)), -0.028, 0.028), step(along(v, m(ANKLE), m(V(0.076, 0.012, 0))), -0.030, 0.008)
    return {'hips': 1 - h, f'thigh{n}': h * (1 - k), f'shin{n}': h * k * (1 - a), f'foot{n}': h * k * a}


def mixed(parts):
    """[(amount, weights)] into one set."""
    out = {}
    total = sum(a for a, _ in parts) + 1e-6
    for a, w in parts:
        for k, x in w.items():
            out[k] = out.get(k, 0) + x * a / total
    return out


def top_weights(v):
    """Clothes with sleeves: the closer surface wins, with a soft border at the armpit."""
    body = np.linalg.norm((v - V(0, 0, 0.62)) / V(0.112, 0.085, 0.20), axis=1) - 1
    parts = []
    near = []
    for n, m in (('R', lambda p: p), ('L', mirrored)):
        d = np.minimum(segment(v, m(SHOULDER), m(ELBOW)), segment(v, m(ELBOW), m(WRIST))) - 0.045
        near.append(step(body * 0.10 - d, -0.012, 0.030) * (v[:, 0] * (1 if n == 'R' else -1) > 0.055))
        parts.append((near[-1], arm_weights(v, n)))
    parts.append((1 - np.maximum(*near), torso_weights(v)))
    return mixed(parts)


def bottom_weights(v):
    s = step(v[:, 0], -0.022, 0.022)
    return mixed([(s, leg_weights(v, 'R')), (1 - s, leg_weights(v, 'L'))])


def hand_weights(v, n):
    m = (lambda p: p) if n == 'R' else mirrored
    a = along(v, m(WRIST), m(KNUCKLE))
    thumb = (v[:, 1] < -0.020) & (a < 0.075)
    f, t = np.where(thumb, 0, step(a, 0.052, 0.080)), np.where(thumb, 0, step(a, 0.088, 0.110))
    w = step(a, -0.014, 0.014)
    return {f'foreArm{n}': 1 - w, f'hand{n}': w * (1 - f), f'fingers{n}': w * f * (1 - t), f'tips{n}': w * f * t}


def cape_weights(v):
    out = {}
    side = np.clip((v[:, 0] / (0.11 + (0.76 - v[:, 2]) * 0.16) + 1), 0, 2)
    down = np.clip((0.745 - v[:, 2]) / 0.190, 0, 2.6)
    hold = step(v[:, 2], 0.70, 0.76)
    for i in range(3):
        across = np.clip(1 - np.abs(side - i), 0, 1)
        for j in range(3):
            out[f'cape{i}{j}'] = across * np.clip(1 - np.abs(down - 0.35 - j) if 0 < j < 2 else (1.35 - down if j == 0 else down - 1.35), 0, 1) * (1 - hold)
    out['chest'] = hold
    return out


def head_weights(v):
    n = step(v[:, 2], 0.80, 0.90)
    return {'neck': 1 - n, 'head': n}


def hair_weights(v):
    t = step(v[:, 2], 1.245, 1.30)
    return {'head': 1 - t, 'hairTop': t}


def only(bone):
    return lambda v: {bone: np.ones(len(v))}


def build_rig():
    import bpy

    data = bpy.data.armatures.new('Rig')
    rig = bpy.data.objects.new('Rig', data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (parent, head, tail) in BONES.items():
        b = data.edit_bones.new(name)
        b.head, b.tail = head, tail
        if parent:
            b.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def skin(o, rig, weights):
    v = st.positions(o)
    w = weights(v)
    names = list(w)
    m = np.stack([np.broadcast_to(np.asarray(w[n], np.float32), len(v)) for n in names], 1)
    keep = np.argsort(-m, 1)[:, 4:]
    np.put_along_axis(m, keep, 0, 1)
    m /= np.maximum(m.sum(1, keepdims=True), 1e-6)
    for i, n in enumerate(names):
        g = o.vertex_groups.new(name=n)
        for j in np.nonzero(m[:, i] > 0.004)[0]:
            g.add([int(j)], float(m[j, i]), 'REPLACE')
    o.parent = rig
    o.modifiers.new('Rig', 'ARMATURE').object = rig


# --- body parts --------------------------------------------------------------------------------------------------
def place_hand(p, n):
    """From hand space (x along the arm, y towards the thumb side, z back of the hand) into the world."""
    p = np.asarray(p, np.float32)
    x, z = ARM, V(0.7071, 0, 0.7071)
    q = WRIST + p[..., :1] * x + p[..., 1:2] * V(0, -1, 0) + p[..., 2:3] * z
    return q if n == 'R' else q * V(-1, 1, 1)


def hand_field(n):
    c = place_hand((0.05, 0, 0), n)
    f = Field(c - V(0.12, 0.09, 0.12), c + V(0.12, 0.09, 0.12), 0.0024)
    q = lambda *p: place_hand(p, n)
    f.add(cone(q(-0.045, 0, 0), q(0.01, 0, 0), 0.0275, 0.0245))
    f.add(tube([q(0.020, 0.012, 0), q(0.060, 0.016, 0.002)], [0.0255, 0.0235], 3), 0.02)
    f.add(tube([q(0.020, -0.014, 0), q(0.060, -0.018, 0.0)], [0.0245, 0.0220], 3), 0.02)
    for y, length, r in ((0.026, 0.056, 0.0135), (0.000, 0.062, 0.0140), (-0.026, 0.052, 0.0130)):
        f.add(tube([q(0.058, y * 0.85, 0.004), q(0.058 + length * 0.55, y * 1.15, 0.003), q(0.058 + length, y * 1.22, -0.008)], [r * 1.08, r, r * 0.92], 5), 0.006)
    f.add(tube([q(0.016, 0.018, -0.006), q(0.036, 0.046, -0.012), q(0.066, 0.058, -0.016)], [0.0165, 0.0150, 0.0135], 5), 0.010)
    return f


def folds(p, seed=1, size=0.0035):
    return size * noise(p, 34, seed) + size * 0.5 * noise(p, 70, seed + 9)


def sleeve(f, m, r0, r1, end, k=0.030):
    e = ELBOW + (WRIST - ELBOW) * end
    f.add(cone(m(SHOULDER - ARM * 0.01), m(ELBOW), r0, r0 * 0.96), k)
    f.add(cone(m(ELBOW), m(e), r0 * 0.96, r1), 0.012)


SIDES = (('R', lambda p: V(*p)), ('L', lambda p: mirrored(V(*p))))


def hoodie_field():
    f = Field((-0.38, -0.20, 0.38), (0.38, 0.21, 0.92), 0.0042)
    f.add(egg((0, 0.0, 0.625), (0.126, 0.098, 0.185)))
    f.add(egg((0, -0.008, 0.545), (0.140, 0.116, 0.105)), 0.05)
    for _, m in SIDES:
        sleeve(f, m, 0.058, 0.052, 0.86)
    def wrinkles(p):
        arm = np.minimum(segment(p, SHOULDER, WRIST), segment(p, mirrored(SHOULDER), mirrored(WRIST))) < 0.075
        x = np.where(p[:, 0] > 0, along(p, SHOULDER, WRIST), along(p, mirrored(SHOULDER), mirrored(WRIST)))
        ring_folds = 0.0052 * noise(p + ARM * 0.0, 30, 3) + 0.0042 * np.sin(x * 120 + 5 * noise(p, 20, 4)) * np.exp(-(((x - 0.175) / 0.055) ** 2)) + 0.003 * np.sin(x * 190 + 4 * noise(p, 18, 8)) * np.clip((x - 0.25) / 0.05, 0, 1)
        return np.where(arm, ring_folds, folds(p, 2, 0.0030))
    f.displace(wrinkles)
    # Ribbed hem and cuffs.
    f.add(egg((0, -0.004, 0.468), (0.143, 0.119, 0.036)), 0.004)
    f.cut(egg((0, -0.004, 0.425), (0.128, 0.104, 0.040)), 0.004)
    for _, m in SIDES:
        c = m(ELBOW + (WRIST - ELBOW) * 0.90)
        s = 1 if c[0] > 0 else -1
        f.add(disc(c, 0.042, 0.018, 0.013, (0, s * 135, 0)), 0.004)
    # The hood lies on the back, open towards the neck.
    f.add(egg((0, 0.088, 0.800), (0.128, 0.070, 0.082), (-28, 0, 0)), 0.018)
    f.add(tube([(0.062, -0.082, 0.772), (0.098, -0.010, 0.822), (0.074, 0.075, 0.872), (0, 0.105, 0.888), (-0.074, 0.075, 0.872), (-0.098, -0.010, 0.822), (-0.062, -0.082, 0.772)],
               [0.020, 0.026, 0.028, 0.028, 0.028, 0.026, 0.020], 7), 0.014)
    f.cut(egg((0, 0.030, 0.872), (0.078, 0.066, 0.085), (-22, 0, 0)), 0.014)
    f.cut(cone((0, 0.005, 0.80), (0, -0.01, 0.95), 0.058, 0.070), 0.012)
    # Pocket.
    f.add(egg((0, -0.108, 0.530), (0.078, 0.016, 0.040)), 0.006)
    return f


def stripe_field(body):
    """A sewn band across the chest and the sleeves: a slightly raised copy of the hoodie."""
    f = Field((-0.38, -0.20, 0.38), (0.38, 0.21, 0.92), 0.0042)
    f.d = body.d - 0.0035
    slabs = Field((-0.38, -0.20, 0.38), (0.38, 0.21, 0.92), 0.0042)
    slabs.add(box((0, 0, 0.640), (0.142, 0.2, 0.023), 0.004))
    f.d = np.maximum(f.d, slabs.d)
    return f


def strings_field():
    f = Field((-0.08, -0.17, 0.62), (0.08, -0.05, 0.80), 0.0022)
    for s in (-1, 1):
        f.add(tube([(s * 0.030, -0.092, 0.765), (s * 0.034, -0.112, 0.735), (s * 0.036, -0.118, 0.690)], [0.0052, 0.0050, 0.0050], 6))
        f.add(egg((s * 0.036, -0.119, 0.682), (0.0085, 0.0085, 0.0125)), 0.003)
    return f


def shorts_field(length=0.62, wide=0.083):
    f = Field((-0.20, -0.15, 0.18), (0.20, 0.15, 0.56), 0.0042)
    f.add(egg((0, 0.004, 0.440), (0.116, 0.094, 0.070)))
    for _, m in SIDES:
        end = HIP + (KNEE - HIP) * length
        f.add(cone(m(HIP + V(0, 0.004, 0)), m(end), 0.076, wide), 0.022)
        f.cut(box(m(end - V(0, 0, 0.082)), (0.084, 0.12, 0.080), 0.004), 0.004)
        f.cut(cone(m(end + V(0, 0, 0.012)), m(end - V(0, 0, 0.05)), wide - 0.012, wide - 0.008), 0.004)
    f.displace(lambda p: folds(p, 5, 0.0032))
    return f


def legs_field(r0=0.050, r1=0.040, top=0.0):
    f = Field((-0.16, -0.10, 0.03), (0.16, 0.10, 0.50), 0.0040)
    for _, m in SIDES:
        f.add(cone(m(HIP + V(0, 0, top)), m(KNEE), r0 + 0.008, r0 - 0.004))
        f.add(cone(m(KNEE), m(ANKLE), r0 - 0.004, r1), 0.012)
        f.add(egg(m(KNEE + V(0, -0.024, 0.004)), (0.030, 0.026, 0.030)), 0.02)
        f.add(egg(m(V(0.074, 0.018, 0.180)), (0.040, 0.040, 0.066)), 0.02)
    return f


def socks_field():
    f = Field((-0.16, -0.08, 0.05), (0.16, 0.11, 0.20), 0.0032)
    for _, m in SIDES:
        f.add(cone(m(V(0.075, 0.013, 0.150)), m(ANKLE), 0.0530, 0.050))
        f.add(ring(m(V(0.075, 0.013, 0.156)), 0.045, 0.0135, squash=0.8), 0.006)
        f.displace(lambda p: 0.0016 * np.sin(p[:, 2] * 420))
    return f


def shoes_fields():
    """Chunky trainers: upper, sole, and the white parts."""
    size = ((-0.17, -0.17, -0.01), (0.17, 0.11, 0.16), 0.0032)
    upper, sole = Field(*size), Field(*size)
    for n, m in SIDES:
        t = 8 if n == 'R' else -8
        upper.add(egg(m(V(0.077, 0.018, 0.062)), (0.056, 0.066, 0.058), (0, 0, t)))
        upper.add(egg(m(V(0.082, -0.070, 0.044)), (0.057, 0.064, 0.043), (0, 0, t)), 0.040)
        upper.add(ring(m(V(0.076, 0.016, 0.106)), 0.044, 0.0165, (8, 0, 0), 0.9), 0.012)
        upper.add(egg(m(V(0.079, -0.052, 0.092)), (0.028, 0.044, 0.018), (28, 0, t)), 0.010)
        upper.cut(cone(m(V(0.076, 0.016, 0.085)), m(V(0.076, 0.016, 0.16)), 0.036, 0.042), 0.008)
        sole.add(tube([m(V(0.074, 0.054, 0.019)), m(V(0.077, -0.01, 0.019)), m(V(0.084, -0.092, 0.021))], [0.052, 0.050, 0.058], 8, ((0, 0, 1), 2.9)))
        sole.add(egg(m(V(0.086, -0.124, 0.040)), (0.042, 0.024, 0.026), (0, 0, t)), 0.012)
        for i in range(3):
            y = -0.040 - i * 0.021
            z = 0.112 - i * 0.0135
            sole.add(tube([m(V(0.053, y, z - 0.010)), m(V(0.080, y - 0.006, z + 0.002)), m(V(0.108, y, z - 0.010))], [0.0052, 0.0062, 0.0052], 4))
    sole.cut(box((0, 0, -0.05), (0.3, 0.3, 0.05), 0.002), 0.003)
    upper.cut(box((0, 0, -0.03), (0.3, 0.3, 0.05), 0.002), 0.003)
    return upper, sole


def tunic_field():
    f = Field((-0.38, -0.19, 0.26), (0.38, 0.19, 0.86), 0.0042)
    f.add(egg((0, 0.0, 0.640), (0.116, 0.088, 0.170)))
    f.add(cone((0, 0, 0.53), (0, 0.0, 0.36), 0.088, 0.128), 0.04)
    for _, m in SIDES:
        sleeve(f, m, 0.050, 0.066, 0.80)
        c = m(ELBOW + (WRIST - ELBOW) * 0.98)
        a = m(ELBOW + (WRIST - ELBOW) * 0.60)
        f.cut(cone(a, m(WRIST + ARM * 0.05), 0.032, 0.070), 0.006)
    f.cut(box((0, 0, 0.27), (0.3, 0.3, 0.055), 0.004), 0.006)
    f.cut(cone((0, 0, 0.30), (0, 0, 0.40), 0.125, 0.085), 0.006)
    def drape(p):
        a = np.arctan2(p[:, 0], p[:, 1])
        low = np.clip((0.52 - p[:, 2]) / 0.16, 0, 1) * (np.abs(p[:, 0]) < 0.16)
        return low * 0.0105 * np.sin(a * 9 + 0.6 * np.sin(p[:, 2] * 30)) + (1 - low) * folds(p, 7, 0.0032)
    f.displace(drape)
    f.cut(cone((0, 0.0, 0.79), (0, -0.01, 0.95), 0.050, 0.070), 0.010)
    return f


def belt_field():
    f = Field((-0.18, -0.16, 0.46), (0.18, 0.16, 0.58), 0.0030)
    f.add(ring((0, -0.001, 0.520), 0.100, 0.017, squash=0.62))
    f.d = f.d  # the belt is slightly oval, like the waist
    f.add(ring((0, -0.112, 0.520), 0.021, 0.0062, (90, 0, 0)), 0.0)
    f.add(tube([(0.018, -0.110, 0.512), (0.040, -0.112, 0.480), (0.046, -0.116, 0.470)], [0.011, 0.012, 0.008], 5, ((0, 1, 0), 2.2)))
    f.add(egg((-0.112, -0.030, 0.500), (0.026, 0.036, 0.036)), 0.006)  # pouch
    f.add(egg((-0.120, -0.030, 0.518), (0.024, 0.038, 0.020)), 0.0)
    return f


def boots_field():
    f = Field((-0.18, -0.17, -0.01), (0.18, 0.11, 0.27), 0.0034)
    for n, m in SIDES:
        t = 8 if n == 'R' else -8
        f.add(cone(m(V(0.074, 0.012, 0.205)), m(V(0.076, 0.016, 0.070)), 0.064, 0.055))
        f.add(egg(m(V(0.081, -0.058, 0.040)), (0.052, 0.076, 0.044), (0, 0, t)), 0.045)
        f.add(egg(m(V(0.084, -0.122, 0.052)), (0.026, 0.026, 0.024)), 0.028)
        f.add(ring(m(V(0.074, 0.012, 0.212)), 0.056, 0.019, (6, 0, 0), 0.6), 0.004)
        f.displace(lambda p: folds(p, 11, 0.0022))
        f.add(tube([m(V(0.076, 0.052, 0.013)), m(V(0.079, -0.01, 0.013)), m(V(0.084, -0.090, 0.014))], [0.047, 0.045, 0.052], 7, ((0, 0, 1), 3.6)), 0.0)
        f.add(tube([m(V(0.020, 0.0, 0.098)), m(V(0.046, -0.056, 0.100)), m(V(0.104, -0.056, 0.100)), m(V(0.133, 0.0, 0.098))], [0.0085] * 4, 6), 0.002)
    f.cut(box((0, 0, -0.05), (0.3, 0.3, 0.05), 0.002), 0.003)
    return f


def lantern_fields():
    c = V(0.128, -0.058, 0.430)
    frame, glass = Field(c - 0.06, c + V(0.06, 0.06, 0.11), 0.0021), Field(c - 0.05, c + 0.05, 0.0024)
    frame.add(disc(c + V(0, 0, 0.034), 0.027, 0.0075, 0.004)).add(disc(c - V(0, 0, 0.034), 0.027, 0.0065, 0.004))
    frame.add(cone(c + V(0, 0, 0.038), c + V(0, 0, 0.054), 0.017, 0.006), 0.004)
    frame.add(ring(c + V(0, 0, 0.066), 0.010, 0.0032, (90, 0, 0)))
    for a in range(4):
        x = V(np.cos(a * np.pi / 2 + 0.5), np.sin(a * np.pi / 2 + 0.5), 0) * 0.0245
        frame.add(cone(c + x - V(0, 0, 0.032), c + x + V(0, 0, 0.032), 0.0032, 0.0032))
    glass.add(egg(c, (0.0195, 0.0195, 0.030)))
    return frame, glass


def mantle_field():
    """Shoulder part of the cape with the hood, laid down on the back."""
    f = Field((-0.26, -0.20, 0.58), (0.26, 0.24, 0.92), 0.0042)
    f.add(egg((0, 0.008, 0.725), (0.176, 0.128, 0.092)))
    f.add(egg((0, 0.0, 0.775), (0.118, 0.100, 0.062)), 0.03)
    f.cut(egg((0, 0.0, 0.660), (0.168, 0.114, 0.092)), 0.006)
    f.cut(box((0, 0, 0.60), (0.3, 0.3, 0.058), 0.01, (6, 0, 0)), 0.012)
    f.cut(box((0, -0.16, 0.655), (0.026, 0.12, 0.10), 0.012), 0.02)
    f.add(egg((0, 0.105, 0.790), (0.138, 0.078, 0.092), (-30, 0, 0)), 0.018)
    f.add(tube([(0.052, -0.098, 0.768), (0.104, -0.020, 0.818), (0.086, 0.078, 0.874), (0, 0.120, 0.894), (-0.086, 0.078, 0.874), (-0.104, -0.020, 0.818), (-0.052, -0.098, 0.768)],
               [0.018, 0.024, 0.026, 0.027, 0.026, 0.024, 0.018], 7), 0.014)
    f.cut(egg((0, 0.040, 0.880), (0.082, 0.074, 0.090), (-24, 0, 0)), 0.014)
    f.cut(cone((0, 0.004, 0.79), (0, -0.01, 0.95), 0.056, 0.072), 0.012)
    f.displace(lambda p: folds(p, 21, 0.0036))
    return f


def clasp_field():
    f = Field((-0.05, -0.18, 0.72), (0.05, -0.08, 0.81), 0.0018)
    f.add(disc((0, -0.121, 0.762), 0.021, 0.007, 0.004, (78, 0, 0)))
    f.add(ring((0, -0.127, 0.763), 0.0165, 0.0035, (78, 0, 0)))
    f.add(egg((0, -0.128, 0.763), (0.0095, 0.006, 0.0095)))
    return f


def cape(outer, inner):
    """A sheet with folds that open towards the bottom. Teal outside, ember inside."""
    cols, rows = 49, 22
    u, w = np.meshgrid(np.linspace(-1, 1, cols), np.linspace(0, 1, rows))
    a = u * np.radians(112 - 14 * w)
    fold = np.sin(u * 13.5 + 0.7 * np.sin(w * 4)) * 0.020 * w**0.8 + np.sin(u * 27 + 1) * 0.005 * w
    rx = 0.150 + 0.090 * w**0.85 + fold
    ry = 0.112 + 0.082 * w**0.85 + fold
    z = 0.752 - 0.590 * w + 0.012 * np.sin(u * 13.5) * w - 0.030 * (1 - np.abs(u)) * w + 0.05 * w * u**4
    p = np.stack([np.sin(a) * rx, np.cos(a) * ry + 0.010, z], -1)
    n = np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0))
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    if n[5, cols // 2, 1] < 0:
        n = -n
    thick = 0.0035
    front, back = (p + n * thick).reshape(-1, 3), (p - n * thick).reshape(-1, 3)
    faces = grid_faces(rows, cols)
    t = front[list(faces[60])]
    if np.cross(t[1] - t[0], t[2] - t[0]) @ n.reshape(-1, 3)[faces[60][0]] < 0:
        faces = [(a, c, b) for a, b, c in faces]
    border = [j for j in range(cols)] + [i * cols + cols - 1 for i in range(1, rows)] + [(rows - 1) * cols + j for j in range(cols - 2, -1, -1)] + [i * cols for i in range(rows - 2, 0, -1)]
    k = len(front)
    rim = []
    for i, x in enumerate(border):
        y = border[(i + 1) % len(border)]
        rim += [(x, k + x, k + y), (x, k + y, y)]
    outward = (p - p.mean((0, 1))).reshape(-1, 3)
    outward /= np.linalg.norm(outward, axis=1, keepdims=True)
    shade = (0.80 + 0.32 * np.clip(fold / 0.02 * 0.5 + 0.5, 0, 1)).ravel()[:, None] * np.ones(3)
    uv = np.stack([(u.ravel() + 1) / 2, 1 - w.ravel()], 1)
    out = st.add_mesh('cape', front, faces, outer, n.reshape(-1, 3), shade, uv)
    lining = st.add_mesh('capeLining', back, [(a, c, b) for a, b, c in faces], inner, -n.reshape(-1, 3), st.linear('#e2662c') * shade)
    edge = st.add_mesh('capeRim', np.vstack([front, back]), rim, st.material('rim', roughness=0.8, double=True), np.vstack([outward, outward]),
                       np.tile(st.linear('#e9b04a'), (2 * k, 1)))
    return [out, lining, edge]


def cape_picture():
    """Teal cloth with a golden border and the sign of Emberwick: a flame inside a lantern ring."""
    w, h, k = 1024, 768, 1
    img = Image.new('RGB', (w, h), '#17646c')
    d = ImageDraw.Draw(img)
    rng = np.random.default_rng(3)
    for _ in range(46):  # small woven stars
        x, y, r = rng.uniform(50, w - 50), rng.uniform(40, h - 130), rng.uniform(3, 6)
        if abs(x - w / 2) < 150 and 150 < y < 480:
            continue
        d.polygon([(x, y - r * 1.8), (x + r * 0.45, y - r * 0.45), (x + r * 1.8, y), (x + r * 0.45, y + r * 0.45), (x, y + r * 1.8), (x - r * 0.45, y + r * 0.45), (x - r * 1.8, y), (x - r * 0.45, y - r * 0.45)], fill='#2f8a8c')
    gold, pale = '#eab54e', '#ffd98a'
    d.rectangle([0, h - 34, w, h], fill=gold)
    d.rectangle([0, 0, 22, h], fill=gold)
    d.rectangle([w - 22, 0, w, h], fill=gold)
    d.line([(44, 0), (44, h - 58), (w - 44, h - 58), (w - 44, 0)], fill=gold, width=7)
    for i in range(18):
        x = 76 + i * (w - 152) / 17
        d.ellipse([x - 7, h - 82 - 7, x + 7, h - 82 + 7], fill=gold)
    # The cape is about as wide as tall on the back, so the picture is stretched sideways by 1.32.
    cx, cy, sx = w / 2, 305, 1.05
    ell = lambda r, c, width=0: d.ellipse([cx - r * sx, cy - r, cx + r * sx, cy + r], outline=c, width=width)
    ell(112, gold, 13)
    ell(88, gold, 4)
    for a in range(12):
        t = a * np.pi / 6
        x, y = cx + np.sin(t) * 132 * sx, cy - np.cos(t) * 132
        r = 9 if a % 3 else 15
        d.polygon([(x, y - r), (x + r * 0.7, y), (x, y + r), (x - r * 0.7, y)], fill=gold)
    flame = lambda s, dy: [(cx + x * s * sx, cy + dy + y * s) for x, y in curve([(0, -74, 0), (20, -38, 0), (44, -8, 0), (46, 26, 0), (24, 56, 0), (0, 62, 0), (-26, 56, 0), (-46, 24, 0), (-36, -8, 0), (-18, -18, 0), (-12, -44, 0), (0, -74, 0)], 10)[:, :2]]
    d.polygon(flame(1.0, 2), fill=gold)
    d.polygon(flame(0.62, 18), fill='#17646c')
    d.polygon(flame(0.40, 26), fill=pale)
    path = st.CACHE / 'hero_cape.png'
    img.resize((512, 384), Image.LANCZOS).save(path)
    return path


tint = lambda colour: (lambda v: np.tile(st.linear(colour), (len(v), 1)))


def build(outfit):
    """outfit: 'runner' or 'mage'. Returns the rig and the parts."""
    parts = build_head()
    skin_mat = st.bpy.data.materials['skinPlain']
    cloth = st.material('cloth', roughness=0.9, sheen=0.3)
    leather = st.material('leather', roughness=0.6)
    metal = st.material('metal', roughness=0.35, metal=0.9)
    rubber = st.material('rubber', roughness=0.5)
    items = [(parts['head'], head_weights), (parts['hair'], hair_weights), (parts['mouth'], only('head'))]
    items += [(o, only('head')) for o in parts['eyes'] + parts['lids']]
    items += [(o, only(f'brow{n}')) for o, n in zip(parts['brows'], 'LR')]
    for n in 'RL':
        items.append((st.sculpted(f'hand{n}', hand_field(n), skin_mat, 1300, tint(SKIN)), lambda v, n=n: hand_weights(v, n)))
    if outfit == 'runner':
        hoodie = hoodie_field()
        items.append((st.sculpted('hoodie', hoodie, cloth, 7000, tint('#ffc21f')), top_weights))
        items.append((st.sculpted('stripe', stripe_field(hoodie), cloth, 1400, tint('#fff8ea')), top_weights))
        items.append((st.sculpted('strings', strings_field(), cloth, 500, tint('#fff8ea')), torso_weights))
        items.append((st.sculpted('shorts', shorts_field(), cloth, 2400, tint('#2f6fd0')), bottom_weights))
        items.append((st.sculpted('legs', legs_field(), skin_mat, 1800, tint(SKIN)), bottom_weights))
        items.append((st.sculpted('socks', socks_field(), cloth, 1300, tint('#fff8ea')), bottom_weights))
        upper, sole = shoes_fields()
        items.append((st.sculpted('shoes', upper, rubber, 2600, tint('#f0402f')), bottom_weights))
        items.append((st.sculpted('soles', sole, rubber, 2200, tint('#fff8ea')), bottom_weights))
    else:
        items.append((st.sculpted('tunic', tunic_field(), cloth, 5600, tint('#f0dfb8')), top_weights))
        items.append((st.sculpted('trousers', legs_field(0.054, 0.040), cloth, 1500, tint('#4b3f5c')), bottom_weights))
        items.append((st.sculpted('boots', boots_field(), leather, 3600, tint('#7a4a2a')), bottom_weights))
        items.append((st.sculpted('belt', belt_field(), leather, 1600, tint('#5f3820')), torso_weights))
        frame, glass = lantern_fields()
        items.append((st.sculpted('lantern', frame, metal, 1100, tint('#d9a441')), only('hips')))
        glow = st.material('glow', '#ffcf6b', 0.4, glow='#ffb03a', glow_strength=4, vertex_colours=False)
        items.append((st.sculpted('lanternGlass', glass, glow, 260), only('hips')))
        items.append((st.sculpted('mantle', mantle_field(), cloth, 5200, tint('#17646c')), torso_weights))
        items.append((st.sculpted('clasp', clasp_field(), metal, 700, tint('#e9b04a')), only('chest')))
        items += [(o, cape_weights) for o in cape(st.material('capeCloth', image=cape_picture(), roughness=0.9, sheen=0.3), cloth)]
    solid = [o for o, _ in items if o.name.split('.')[0] not in ('mouth', 'lanternGlass') and not o.name.startswith(('eye', 'lid'))]
    st.bake_ao(solid, 0.72, 0.16, floor=0.0)
    rig = build_rig()
    for o, w in items:
        skin(o, rig, w)
    return rig, [o for o, _ in items]


if __name__ == '__main__':
    for outfit in sys.argv[1:] or ['runner', 'mage']:
        st.reset()
        rig, objects = build(outfit)
        print(outfit, 'triangles', sum(len(o.data.polygons) for o in objects))
        st.light(power=3.6, sun=(48, 0, 30), strength=0.8)
        st.shoot(f'hero_{outfit}', (0, 0, 0.66), 4.3, [(0, 5), (35, 8), (90, 4), (180, 12)], 560, 860, 85, 24)
        st.export(f'hero-{outfit}', [rig, *objects])
