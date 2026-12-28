"""Everything a child can take, throw or put on in the pet garden, and the child's own hand."""
import sys

import numpy as np

import craft
import hero
import studio as st
from pets import L, inside, material, paint, step
from sculpt import Field, V, ball, box, cone, curve, disc, egg, noise, ring, tube


def lump(name, low, high, size, colour, triangles, build, mat='solid', rough=0.7):
    f = Field(low, high, size)
    build(f)
    tone = colour if callable(colour) else (lambda v: np.tile(L(colour), (len(v), 1)))
    return st.sculpted(name, f, material(mat, rough), triangles, tone)


# --- the hand: fingers up, back of the hand towards the camera, thumb on the left -----------------------------------
FINGERS = {'a': (-0.031, 0.079, -9), 'b': (0.0, 0.090, 0), 'c': (0.031, 0.074, 10)}


def hand():
    hero.BONES = {'wrist': (None, V(0, 0, 0), V(0, 0, 0.03)), 'palm': ('wrist', V(0, 0, 0.03), V(0, 0, 0.09))}
    shapes = {'wrist': [cone((0, 0, -0.05), (0, 0, 0.004), 0.036, 0.034)], 'palm': [box((0, 0, 0.056), (0.049, 0.024, 0.043), 0.023), egg((-0.026, 0.006, 0.040), (0.026, 0.023, 0.032))]}
    for n, (x, long, turn) in FINGERS.items():
        a = V(x, 0, 0.088)
        d = V(np.sin(np.radians(turn)), 0, np.cos(np.radians(turn)))
        m, e = a + d * long * 0.5 + V(0, 0.002, 0), a + d * long + V(0, 0.008, 0)
        hero.BONES |= {f'{n}0': ('palm', a, m), f'{n}1': (f'{n}0', m, e)}
        shapes[f'{n}0'], shapes[f'{n}1'] = [cone(a, m, 0.0185, 0.0175)], [cone(m, e, 0.0175, 0.0165)]
    t0, t1, t2 = V(-0.036, 0.004, 0.034), V(-0.070, 0.010, 0.062), V(-0.088, 0.016, 0.094)
    hero.BONES |= {'t0': ('palm', t0, t1), 't1': ('t0', t1, t2)}
    shapes['t0'], shapes['t1'] = [cone(t0, t1, 0.0205, 0.0185)], [cone(t1, t2, 0.0185, 0.0168)]
    f = Field((-0.13, -0.05, -0.06), (0.08, 0.06, 0.21), 0.0024)
    for n, list_ in shapes.items():
        for s in list_:
            f.add(s, 0.014 if n in ('t0', 'palm', 'wrist') else 0.005)
    # Three seams on the back, as on a sewn glove.
    for x in (-0.016, 0.016):
        f.cut(cone((x, -0.028, 0.050), (x * 1.05, -0.027, 0.080), 0.0022, 0.0022), 0.003)
    names = list(shapes)

    def weights(v):
        d = np.stack([np.min([s[0](v) for s in shapes[n]], 0) for n in names], 1)
        near = np.array([[a == b or hero.BONES[a][0] == b or hero.BONES[b][0] == a for b in names] for a in names])
        w = np.exp(-(((d - d.min(1, keepdims=True)) / 0.010) ** 2)) * near[d.argmin(1)]
        return dict(zip(names, w.T))

    glove = st.sculpted('glove', f, material('glove', 0.85), 4200, paint('#ffbe3d', ('#ffd98a', lambda v: step(v[:, 1], 0.008, 0.02)), grain=0.03))
    c = Field((-0.07, -0.07, -0.09), (0.07, 0.07, 0.03), 0.0026)
    for z, r in ((-0.060, 0.0145), (-0.040, 0.0150), (-0.020, 0.0150), (0.0, 0.0140)):
        c.add(ring((0, 0, z), 0.034, r), 0.004)
    c.displace(lambda q: 0.0016 * np.sin(np.arctan2(q[..., 1], q[..., 0]) * 22))
    cuff = st.sculpted('cuff', c, material('cloth', 0.95), 1700, lambda v: np.where((np.floor((v[:, 2:] + 0.070) / 0.020) % 2) > 0.5, L('#fff1d8'), L('#2f8f93')))
    st.bake_ao([glove, cuff], 0.6, 0.06, samples=32)
    rig = hero.build_rig()
    hero.skin(glove, rig, weights)
    hero.skin(cuff, rig, lambda v: {'wrist': 1.0})
    st.light(power=3.6, sun=(48, 0, -30), strength=0.8)
    st.shoot('pet_hand', (0, 0, 0.06), 0.85, [(0, 5), (50, 10), (180, 5)], 420, 460, 85, 16)
    st.export('pet-hand', [rig, glove, cuff])


# --- treats --------------------------------------------------------------------------------------------------------
def bone():
    def build(f):
        f.add(box((0, 0, 0), (0.030, 0.010, 0.012), 0.009))
        for x in (-1, 1):
            for z in (-1, 1):
                f.add(egg((x * 0.032, 0, z * 0.012), (0.0165, 0.011, 0.0155)), 0.005)
        for x in (-0.016, 0, 0.016):
            f.cut(ball((x, -0.0115, 0), 0.0030), 0.002)
        f.displace(lambda p: 0.0008 * noise(p, 160, 3))
    return [lump('bone', (-0.06, -0.02, -0.04), (0.06, 0.02, 0.04), 0.0018, paint('#d99a55', ('#f0c078', lambda v: step(-v[:, 1], 0.004, 0.011)), grain=0.08), 700, build)]


def fish():
    def build(f):
        f.add(egg((-0.008, 0, 0), (0.036, 0.011, 0.021))).add(tube([(0.022, 0, 0), (0.036, 0, 0.012), (0.050, 0, 0.022)], [0.010, 0.010, 0.006], 4, ((0, 1, 0), 1.3)), 0.006).add(tube([(0.022, 0, 0), (0.036, 0, -0.012), (0.050, 0, -0.022)], [0.010, 0.010, 0.006], 4, ((0, 1, 0), 1.3)), 0.006)
        f.cut(ball((-0.028, -0.010, 0.006), 0.0035), 0.001)
        for x in (-0.012, 0.0, 0.012):
            f.cut(tube([(x, -0.0125, 0.011), (x + 0.005, -0.013, 0), (x, -0.0125, -0.011)], [0.0015, 0.0018, 0.0015], 4), 0.001)
    return [lump('fish', (-0.06, -0.02, -0.04), (0.07, 0.02, 0.04), 0.0017, paint('#f0a15e', ('#ffd59a', lambda v: 1 - step(v[:, 2], -0.012, 0.0)), grain=0.06), 700, build)]


def carrot():
    root = lump('carrot', (-0.03, -0.03, -0.07), (0.03, 0.03, 0.04), 0.0019, paint('#ff8a2c', ('#ffb35c', lambda v: (np.sin(v[:, 2] * 330) > 0.75) * 1.0)), 560,
                lambda f: f.add(tube([(0, 0, 0.022), (0.001, 0, -0.012), (0, 0, -0.058)], [0.0195, 0.0165, 0.004], 6)).displace(lambda p: 0.0009 * np.sin(p[..., 2] * 330)))
    green = lump('carrotTop', (-0.04, -0.03, 0.01), (0.04, 0.03, 0.10), 0.0021, paint('#4f9a42', ('#8cc653', lambda v: step(v[:, 2], 0.045, 0.08))), 520,
                 lambda f: [f.add(tube([(0, 0, 0.026), (x * 0.5, y, 0.052), (x, y * 2, 0.080 - abs(x) * 0.4)], [0.0055, 0.0075, 0.0055], 5), 0.003) for x, y in ((0, 0), (-0.022, 0.004), (0.022, 0.004), (-0.010, -0.006), (0.012, 0.007))])
    return [root, green]


def berry():
    rng = np.random.default_rng(2)

    def build(f):
        f.add(egg((0, 0, 0), (0.020, 0.020, 0.024)))
        for ringed, z in ((5, 0.019), (8, 0.011), (9, 0.001), (8, -0.009), (5, -0.018)):
            r = 0.0215 * np.sqrt(max(0.05, 1 - (z / 0.026) ** 2))
            for k in range(ringed):
                a = (k + 0.5 * (ringed % 2) + rng.uniform(-0.1, 0.1)) / ringed * 6.283
                f.add(ball((np.cos(a) * r, np.sin(a) * r, z), 0.0082), 0.0008)
    fruit = lump('berry', (-0.04, -0.04, -0.04), (0.04, 0.04, 0.04), 0.0017, paint('#d8304f', ('#f0607a', lambda v: step(v[:, 2], 0.0, 0.03))), 1100, build, 'shiny', 0.3)
    leaf = lump('berryTop', (-0.04, -0.04, 0.01), (0.04, 0.04, 0.05), 0.0018, '#5f9a4a', 380,
                lambda f: [f.add(tube([(0, 0, 0.025), (np.cos(a) * 0.012, np.sin(a) * 0.012, 0.027), (np.cos(a) * 0.025, np.sin(a) * 0.025, 0.020)], [0.004, 0.0055, 0.002], 4), 0.002) for a in np.linspace(0, 6.283, 6)[:-1]] + [f.add(cone((0, 0, 0.024), (0.004, 0, 0.040), 0.003, 0.0028), 0.002)])
    return [fruit, leaf]


def acorn():
    nut = lump('acorn', (-0.03, -0.03, -0.05), (0.03, 0.03, 0.03), 0.0018, paint('#c8803a', ('#e6ab5e', lambda v: step(-v[:, 1], 0.008, 0.02))), 420, lambda f: f.add(egg((0, 0, -0.008), (0.0205, 0.0205, 0.028))).add(ball((0, 0, -0.036), 0.004), 0.006), 'shiny', 0.35)
    cap = lump('acornCap', (-0.04, -0.04, -0.01), (0.04, 0.04, 0.06), 0.0018, paint('#7a5233', ('#a8794a', lambda v: (np.sin(v[:, 2] * 700 + np.arctan2(v[:, 1], v[:, 0]) * 9) > 0.1) * 1.0)), 620,
               lambda f: f.add(egg((0, 0, 0.004), (0.0265, 0.0265, 0.0195))).cut(egg((0, 0, -0.012), (0.024, 0.024, 0.012)), 0.002).add(tube([(0, 0, 0.022), (0.002, 0, 0.034), (0.008, 0, 0.042)], [0.0045, 0.0038, 0.0042], 4), 0.004))
    return [nut, cap]


def pepper():
    body = lump('pepper', (-0.04, -0.03, -0.06), (0.05, 0.03, 0.04), 0.0018, paint('#e2321f', ('#ff7a3c', lambda v: step(-v[:, 2], 0.03, 0.055))), 560,
                lambda f: f.add(tube([(0, 0, 0.018), (-0.004, 0, -0.008), (0.006, 0, -0.034), (0.028, 0, -0.050)], [0.0175, 0.0175, 0.0115, 0.003], 6)), 'shiny', 0.22)
    stem = lump('pepperTop', (-0.03, -0.03, 0.01), (0.03, 0.03, 0.07), 0.0018, '#5f9a4a', 260, lambda f: f.add(egg((0, 0, 0.027), (0.0165, 0.0165, 0.008))).add(tube([(0, 0, 0.030), (0.001, 0, 0.044), (0.010, 0, 0.054)], [0.0048, 0.004, 0.0045], 4), 0.004))
    return [body, stem]


# --- toys and tools ------------------------------------------------------------------------------------------------
def toyball():
    def colour(v):
        a = np.floor((np.arctan2(v[:, 1], v[:, 0]) / 6.2832 * 6) % 6).astype(int)
        c = np.array([L(x) for x in ('#e8482a', '#ffc21f', '#2f8f93', '#e8482a', '#ffc21f', '#2f8f93')])[a]
        cap = step(np.abs(v[:, 2]), 0.050, 0.052)[:, None]
        return c * (1 - cap) + L('#fff1d8') * cap

    def seams(p):
        a = np.arctan2(p[..., 1], p[..., 0]) / 6.2832 * 6
        return -0.0014 * np.exp(-((np.abs((a + 0.5) % 1 - 0.5) * np.hypot(p[..., 0], p[..., 1]) / 0.0024) ** 2))
    return [lump('ball', (-0.08,) * 3, (0.08,) * 3, 0.0030, colour, 3200, lambda f: f.add(ball((0, 0, 0), 0.056)).displace(seams), 'shiny', 0.38)]


def sponge():
    rng = np.random.default_rng(3)

    def build(f):
        f.add(box((0, 0, 0), (0.056, 0.026, 0.038), 0.014))
        f.displace(lambda p: 0.0022 * noise(p, 60, 2))
        for _ in range(60):
            s = rng.uniform(-1, 1, 3) * V(0.052, 0.026, 0.036)
            k = rng.integers(3)
            s[k] = np.sign(s[k]) * (0.056, 0.026, 0.038)[k]
            f.cut(ball(s, rng.uniform(0.003, 0.0068)), 0.002)
    return [lump('sponge', (-0.08, -0.05, -0.06), (0.08, 0.05, 0.06), 0.0022, paint('#ff86ab', ('#d9527f', lambda v: step(noise(v, 60, 2), 0.2, -0.4)), ('#ffc2d4', lambda v: step(v[:, 2], 0.020, 0.026)), grain=0.08), 2600, build, 'solid', 0.95)]


def basket(name='basket', wide=0.21, high=0.10, cushion=None):
    """Woven from willow. With a cushion it is a bed."""
    m = craft.Mesh()
    rng = np.random.default_rng(6)
    rows, posts = max(4, int(high / 0.021)), 26
    parts = []
    f = Field((-wide - 0.05, -wide - 0.05, -0.01), (wide + 0.05, wide + 0.05, high + 0.06), 0.0048)
    for i in range(rows):
        z = 0.012 + i * high / rows
        r = wide * (0.82 + 0.18 * (i / rows) ** 0.7)

        def strand(p, z=z, r=r, i=i):
            a = np.arctan2(p[..., 1], p[..., 0])
            bulge = 0.0065 * np.cos(a * posts / 2 + np.pi * i)
            return np.hypot(np.hypot(p[..., 0], p[..., 1]) - r - bulge, p[..., 2] - z) - 0.0125
        f.add((strand, V(-r - 0.03, -r - 0.03, z - 0.02), V(r + 0.03, r + 0.03, z + 0.02)), 0.002)

    def rope(p):
        a = np.arctan2(p[..., 1], p[..., 0])
        d = [np.hypot(np.hypot(p[..., 0], p[..., 1]) - wide * 1.0 - 0.007 * np.cos(a * 18 + k), p[..., 2] - high - 0.007 - 0.007 * np.sin(a * 18 + k)) - 0.0105 for k in (0, np.pi)]
        return np.minimum(*d)
    f.add((rope, V(-wide - 0.04, -wide - 0.04, high - 0.03), V(wide + 0.04, wide + 0.04, high + 0.04)), 0.002)
    f.add(disc((0, 0, 0.012), wide * 0.80, 0.010, 0.006), 0.004)
    tone = paint('#c08a4e', ('#8a5a30', lambda v: step(noise(v, 40, 4), 0.1, 0.8)), ('#e0b070', lambda v: step(v[:, 2], high - 0.004, high + 0.012)), grain=0.12)
    parts.append(st.sculpted(name, f, material('solid', 0.8), 6500, tone))
    if cushion:
        g = Field((-wide, -wide, 0), (wide, wide, high + 0.06), 0.0050)
        g.add(egg((0, 0, high * 0.42), (wide * 0.93, wide * 0.93, high * 0.44)))
        for a in np.linspace(0, 6.283, 7)[:-1]:
            g.cut(tube([(0, 0, high * 0.88), (np.cos(a) * wide * 0.45, np.sin(a) * wide * 0.45, high * 0.86), (np.cos(a) * wide * 0.9, np.sin(a) * wide * 0.9, high * 0.55)], [0.004, 0.0045, 0.003], 5), 0.010)
        g.add(egg((0, 0, high * 0.84), (0.016, 0.016, 0.007)), 0.002)
        parts.append(st.sculpted(f'{name}Cushion', g, material('cloth', 0.95), 2400, paint(cushion, ('#fff1d8', lambda v: inside(egg((0, 0, high * 0.86), (0.018, 0.018, 0.012)), 0.002)(v)), grain=0.04)))
    return parts


def tub():
    """A small wooden wash tub with two hoops."""
    m = craft.Mesh()
    from houses import OAK, PALE
    n = 15
    for i in range(n):
        a = i / n * 2 * np.pi
        d = V(np.cos(a), np.sin(a), 0)
        m.timber(d * 0.205, d * 0.245 + V(0, 0, 0.17 + (0.05 if i in (0, 7) else 0)), 0.104, 0.022, PALE if i % 3 else '#c89a6a', d, 0.002, 0.5, 0.2, 2)
    wood = m.build('staves', craft.surface('oak'))
    hoops = lump('hoops', (-0.29, -0.29, 0), (0.29, 0.29, 0.2), 0.0056, '#8f97a8', 1700, lambda f: f.add(ring((0, 0, 0.045), 0.226, 0.0085, None, 0.55)).add(ring((0, 0, 0.130), 0.248, 0.0085, None, 0.55)), 'metal', 0.4)
    return [wood, hoops]


# --- hats: they stand on the origin, which is the top of a head -----------------------------------------------------
def crown():
    def build(f):
        f.add(disc((0, 0, 0.018), 0.050, 0.020, 0.004)).cut(disc((0, 0, 0.03), 0.043, 0.05, 0.002))
        for a in np.linspace(0, 6.283, 6)[:-1]:
            d = V(np.sin(a), -np.cos(a), 0)
            f.add(tube([d * 0.0465 + V(0, 0, 0.030), d * 0.049 + V(0, 0, 0.050), d * 0.052 + V(0, 0, 0.066)], [0.014, 0.009, 0.003], 4, (d, 2.6)), 0.004).add(ball(d * 0.053 + V(0, 0, 0.070), 0.0062), 0.002)
    gold = lump('crown', (-0.08, -0.08, -0.01), (0.08, 0.08, 0.09), 0.0022, '#ffc02e', 2200, build, 'gold', 0.25)
    gems = lump('gems', (-0.08, -0.08, 0), (0.08, 0.08, 0.05), 0.0020, lambda v: np.where(np.sin(np.arctan2(v[:, :1], -v[:, 1:2]) * 2.5) > 0, L('#e2405a'), L('#2f9ec0')), 420,
                lambda f: [f.add(egg((np.sin(a) * 0.051, -np.cos(a) * 0.051, 0.019), (0.0072, 0.0072, 0.0082))) for a in np.linspace(0, 6.283, 6)[:-1]], 'shiny', 0.15)
    return [gold, gems]


def party():
    cone_ = lump('party', (-0.07, -0.07, -0.01), (0.07, 0.07, 0.14), 0.0023, lambda v: np.where(np.sin(v[:, 2:] * 150 + np.arctan2(v[:, 1:2], v[:, :1])) > 0, L('#2f8f93'), L('#ffe9c0')), 900,
                 lambda f: f.add(cone((0, 0, 0.004), (0, 0, 0.112), 0.046, 0.005)).cut(box((0, 0, -0.05), (0.09, 0.09, 0.05), 0.001)))
    puff = lump('partyPuff', (-0.03, -0.03, 0.09), (0.03, 0.03, 0.15), 0.0020, '#ff7a42', 700, lambda f: f.add(ball((0, 0, 0.118), 0.0165)).displace(lambda p: 0.004 * noise(p, 330, 2)), 'cloth', 0.95)
    rim = lump('partyRim', (-0.08, -0.08, -0.02), (0.08, 0.08, 0.03), 0.0024, '#ff7a42', 900, lambda f: f.add(ring((0, 0, 0.004), 0.046, 0.0085)).displace(lambda p: 0.003 * noise(p, 260, 4)), 'cloth', 0.95)
    return [cone_, puff, rim]


def wizard():
    def build(f):
        f.add(disc((0, 0, 0.004), 0.088, 0.006, 0.005))
        f.add(tube([(0, 0, 0.0), (0, 0, 0.045), (0.006, 0.010, 0.090), (0.026, 0.026, 0.120), (0.052, 0.030, 0.124)], [0.054, 0.040, 0.024, 0.014, 0.005], 7), 0.014)
        f.displace(lambda p: 0.0022 * noise(p, 45, 7))
    # Teal felt like Pim's cape, with a patch that somebody has sewn on.
    patch = inside(box((0.022, -0.036, 0.050), (0.013, 0.03, 0.012), 0.003, (0, 20, 0)), 0.002)
    hat = lump('wizard', (-0.11, -0.11, -0.02), (0.11, 0.11, 0.15), 0.0027, paint('#1f747c', ('#d9823b', patch), ('#155058', lambda v: step(v[:, 2], 0.09, 0.13)), grain=0.07), 2600, build, 'cloth', 0.95)
    band = lump('wizardBand', (-0.08, -0.08, 0), (0.08, 0.08, 0.05), 0.0024, '#e8703a', 700, lambda f: f.add(ring((0, 0, 0.018), 0.0495, 0.0075, None, 0.6)), 'cloth', 0.95)
    buckle = lump('wizardBuckle', (-0.03, -0.08, 0), (0.03, -0.03, 0.05), 0.0018, '#ffc02e', 260, lambda f: f.add(box((0, -0.057, 0.018), (0.014, 0.004, 0.0135), 0.003)).cut(box((0, -0.060, 0.018), (0.0075, 0.012, 0.007), 0.002)), 'gold', 0.25)
    return [hat, band, buckle]


def flowers():
    ringed = lump('wreath', (-0.09, -0.09, -0.02), (0.09, 0.09, 0.04), 0.0026, paint('#4f8a3e', ('#8cc653', lambda v: step(noise(v, 120, 2), 0.1, 0.7))), 1300,
                  lambda f: f.add(ring((0, 0, 0.004), 0.062, 0.0085)).displace(lambda p: 0.005 * noise(p, 190, 5)))
    m = craft.Mesh()
    parts = [ringed]
    tones = ('#ff9dba', '#fff6e4', '#ffc94a', '#b58cf0', '#ff8f6e')

    def bloom(f):
        for i, a in enumerate(np.linspace(0, 6.283, 10)[:-1]):
            c = V(np.sin(a) * 0.066, -np.cos(a) * 0.066, 0.012)
            out = V(np.sin(a), -np.cos(a), 0.7)
            out /= np.linalg.norm(out)
            u = np.cross(out, (0, 0, 1.0))
            u /= np.linalg.norm(u)
            w = np.cross(out, u)
            for k in range(5):
                b = k / 5 * 6.283 + i
                f.add(ball(c + (u * np.cos(b) + w * np.sin(b)) * 0.0115 + out * 0.004, 0.0078), 0.0015)
            f.add(ball(c + out * 0.009, 0.0062), 0.0005)

    def colour(v):
        i = np.round((np.arctan2(v[:, 0], -v[:, 1]) % 6.2832) / 6.2832 * 9).astype(int) % 9
        a = i / 9 * 6.2832
        c = np.stack([np.sin(a) * 0.066, -np.cos(a) * 0.066, np.full(len(v), 0.012)], 1)
        out = np.stack([np.sin(a), -np.cos(a), np.full(len(v), 0.7)], 1) / np.hypot(1, 0.7)
        core = (np.linalg.norm(v - c - out * 0.010, axis=1) < 0.0078)[:, None]
        return np.where(core, L('#ffd24a'), np.array([L(t) for t in tones])[i % 5])
    parts.append(lump('blooms', (-0.10, -0.10, -0.02), (0.10, 0.10, 0.05), 0.0021, colour, 5200, bloom))
    return parts


def bow():
    def build(f):
        for s in (-1, 1):
            f.add(tube([(0, 0, 0.022), (s * 0.026, -0.004, 0.036), (s * 0.052, 0, 0.040)], [0.008, 0.0175, 0.022], 6, ((0, 1, 0), 1.7)), 0.004).add(tube([(0, 0, 0.022), (s * 0.026, -0.004, 0.012), (s * 0.050, 0, 0.004)], [0.008, 0.015, 0.018], 6, ((0, 1, 0), 1.7)), 0.004)
            f.cut(egg((s * 0.054, -0.012, 0.022), (0.020, 0.014, 0.006)), 0.004)
        f.add(egg((0, -0.004, 0.022), (0.0135, 0.0135, 0.0155)), 0.002)
    dots = lambda v: (np.sin(v[:, 0] * 330) * np.sin(v[:, 2] * 330 + 0.8) > 0.55) * step(np.abs(v[:, 0]), 0.012, 0.016)
    return [lump('bow', (-0.10, -0.05, -0.03), (0.10, 0.05, 0.08), 0.0024, paint('#e8405a', ('#fff1e6', dots), grain=0.02), 2400, build, 'cloth', 0.8)]


THINGS = {'bone': bone, 'fish': fish, 'carrot': carrot, 'berry': berry, 'acorn': acorn, 'pepper': pepper, 'ball': toyball, 'sponge': sponge, 'basket': lambda: basket(), 'bed': lambda: basket('bed', 0.34, 0.13, '#c8503f'),
          'tub': tub, 'crown': crown, 'party': party, 'wizard': wizard, 'flowers': flowers, 'bow': bow}

if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if which in ('all', 'hand'):
        st.reset()
        hand()
    if which in ('all', 'things'):
        st.reset()
        material('gold', 0.25)
        st.bpy.data.materials['gold'].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.85
        empties = craft.finish('pet-things', {k: fn() for k, fn in THINGS.items()}, floor=None, ao=0.6, distance=0.06)
        x = 0
        for name, e in empties.items():
            wide = {'bed': 0.8, 'basket': 0.5, 'tub': 0.6}.get(name, 0.2)
            e.location = (x + wide / 2, 0, 0.09 if wide == 0.2 else 0)
            x += wide
        st.light(power=3.6, sun=(48, 0, -30), strength=0.8)
        st.shoot('pet_things', (x / 2, 0, 0.1), x * 2.35, [(0, 18)], 2300, 420, 85, 16)
