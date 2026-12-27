"""Downloads CC0 surfaces and skies from Poly Haven and repaints them, so everything looks made by one hand."""
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, uniform_filter

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'art' / 'source' / 'polyhaven'
OUT = ROOT / '.cache' / 'art' / 'textures'
AGENT = {'User-Agent': 'Mozilla/5.0 (asset build script)'}

# name: (Poly Haven asset, shadow, middle, light, how much the colours follow our palette, brush size, output size)
SURFACES = {
    'grass': ('leafy_grass', '#3c5c2c', '#6f9440', '#b4c763', 0.80, 5, 512),
    'forest': ('forrest_ground_01', '#3a3226', '#6d5a3a', '#a8905a', 0.65, 5, 512),
    'dirt': ('stony_dirt_path', '#5a3f30', '#94704e', '#cda878', 0.70, 6, 512),
    'cobble': ('cobblestone_floor_08', '#3d3a4d', '#847d7c', '#cbbfa6', 0.70, 6, 1024),
    'rock': ('rock_face_03', '#3f4058', '#7c7a80', '#c3b79f', 0.75, 7, 1024),
    'bark': ('bark_willow', '#38262a', '#6e4e3a', '#a98459', 0.70, 6, 512),
    'plaster': ('white_rough_plaster', '#b08f68', '#e6cf9f', '#f8ebcb', 0.78, 7, 512),
    'oak': ('weathered_brown_planks', '#4a3029', '#8c6243', '#c69c69', 0.72, 6, 512),
    'slate': ('slate_floor_02', '#3d465c', '#65788f', '#a3b4ba', 0.80, 6, 512),
    'wall': ('rustic_stone_wall', '#423c4c', '#8a7f77', '#cfc0a0', 0.70, 6, 1024),
    'sand': ('sand_01', '#d9a662', '#f3cf8c', '#ffe9b8', 0.85, 6, 512),
    'meadow': ('leafy_grass', '#568a42', '#7fae4c', '#b5cc6c', 0.92, 6, 512),
    'plank': ('white_planks_clean', '#b7a893', '#eadfc9', '#fffaf0', 0.60, 6, 512),
}
SKIES = {'emberwick': 'belfast_sunset_puresky', 'dash': 'kloofendal_48d_partly_cloudy_puresky'}


def fetch(url, path):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90) as r:
            data = r.read()
        path.write_bytes(data)
    return path


def files(asset):
    path = fetch(f'https://api.polyhaven.com/files/{asset}', SOURCE / f'{asset}.json')
    return json.loads(path.read_text())


def srgb(colour):
    return np.array([int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def kuwahara(image, radius, sharp=6.0):
    """Paints with a round brush: every pixel takes the colour of the calmest of eight neighbouring spots."""
    total = np.zeros_like(image)
    weight = np.zeros(image.shape[:2] + (1,), np.float32)
    blur = lambda x: uniform_filter(x, (radius, radius, 0), mode='wrap')
    mean = blur(image)
    spread = np.sqrt(np.maximum(blur(image * image) - mean * mean, 0)).sum(-1, keepdims=True)
    for i in range(8):
        a = i * np.pi / 4
        shift = (round(np.sin(a) * radius * 0.6), round(np.cos(a) * radius * 0.6))
        m, s = np.roll(mean, shift, (0, 1)), np.roll(spread, shift, (0, 1))
        w = 1 / (1e-4 + (s * 40) ** sharp)
        total += m * w
        weight += w
    return total / weight


def load(path, size=1024):
    return np.asarray(Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 255


def repaint(name):
    asset, dark, middle, light, follow, brush, size = SURFACES[name]
    listing = files(asset)
    colour = next(listing[k] for k in ('Diffuse', 'diff_png', 'Color', 'col_1', 'coll1', 'col_01', 'col1') if k in listing)['1k']
    colour_file = fetch(colour['jpg']['url'], SOURCE / f'{asset}_colour.jpg')
    normal_file = fetch(listing['nor_gl']['1k']['jpg']['url'], SOURCE / f'{asset}_normal.jpg')
    image = load(colour_file)
    # Take out the large uneven patches of the photo, otherwise the repetition shows.
    image = image - gaussian_filter(image, (90, 90, 0), mode='wrap') + image.mean((0, 1))
    image = np.clip(image, 0, 1)
    painted = kuwahara(kuwahara(image, brush), max(3, brush - 2))
    value = painted @ np.array([0.3, 0.55, 0.15], np.float32)
    low, high = np.percentile(value, [2, 98])
    value = np.clip((value - low) / (high - low), 0, 1)
    value = value * value * (3 - 2 * value) * 0.5 + value * 0.5
    a, b, c = srgb(dark), srgb(middle), srgb(light)
    v = value[..., None]
    palette = np.where(v < 0.5, a + (b - a) * v * 2, b + (c - b) * (v * 2 - 1))
    own = painted - painted.mean((0, 1)) + palette.mean((0, 1))
    result = np.clip(palette * follow + own * (1 - follow), 0, 1)
    # A light edge where forms meet, like a dry brush.
    detail = value - gaussian_filter(value, 3, mode='wrap')
    result = np.clip(result + np.clip(detail, 0, 1)[..., None] * 0.35 * (c - b + 0.15), 0, 1)
    save(result, f'{name}', size)

    n = load(normal_file) * 2 - 1
    n = kuwahara(n, brush)
    n[..., :2] *= 1.25
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save(n * 0.5 + 0.5, f'{name}_n', size // 2 if size == 1024 else size)
    return name


def save(image, name, size):
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(image, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(OUT / f'{name}.png')


GRADES = {  # colours from the horizon to the top of the sky, cloud light, cloud shadow, ground
    'emberwick': (['#ffd489', '#f5b487', '#b7a3b4', '#6f8fb5', '#41659c'], '#fff0cf', '#8d7f9f', '#5f6b46', 0.62),
    'dash': (['#e4f7ff', '#a9e2fb', '#6cc7f2', '#42aee9', '#2b8fdb'], '#ffffff', '#b9d3f0', '#9cc860', 0.72),
}


def sky(name):
    """A painted panorama. It is the background and also the light of the scene."""
    asset = SKIES[name]
    jpg = fetch(files(asset)['tonemapped']['url'], SOURCE / f'{asset}.jpg')
    Image.MAX_IMAGE_PIXELS = None
    image = np.asarray(Image.open(jpg).convert('RGB').resize((2048, 1024), Image.LANCZOS), np.float32) / 255
    image = kuwahara(kuwahara(image, 9), 5)
    stops, bright, shade, ground, follow = GRADES[name]
    up = np.clip(1 - np.linspace(0, 1, 1024) * 2, 0, 1)  # 1 at the top, 0 at the horizon
    ramp = np.stack([np.interp(up**0.62, np.linspace(0, 1, len(stops)), [srgb(c)[i] for c in stops]) for i in range(3)], -1)[:, None, :]
    # Clouds are what is paler than the sky behind them.
    value = image @ np.array([0.3, 0.55, 0.15], np.float32)
    grey = 1 - (image.max(-1) - image.min(-1)) / np.maximum(image.max(-1), 0.05)
    cloud = np.clip((grey - 0.52) / 0.30, 0, 1) if name == 'dash' else np.clip((gaussian_filter(np.abs(value - gaussian_filter(value, 60)), 6) - 0.012) * 22, 0, 1)
    light = np.clip((value - np.percentile(value, 15)) / (np.percentile(value, 97) - np.percentile(value, 15)), 0, 1)[..., None]
    clouds = srgb(shade) + (srgb(bright) - srgb(shade)) * light
    graded = ramp + (clouds - ramp) * cloud[..., None] * 0.85
    out = graded * follow + image * (1 - follow) * 1.02
    # Below the horizon: haze that turns into the colour of the ground, which lights everything from below.
    low = np.clip((np.linspace(0, 1, 1024) - 0.5) / 0.16, 0, 1)[:, None, None]
    haze = srgb(stops[0])
    out = np.where(np.linspace(0, 1, 1024)[:, None, None] > 0.5, haze + (srgb(ground) * 0.75 - haze) * low, out)
    edge = np.exp(-(((np.linspace(0, 1, 1024) - 0.5) / 0.035) ** 2))[:, None, None]
    out = out * (1 - edge * 0.8) + haze * edge * 0.8
    path = ROOT / 'public' / 'assets' / 'textures'
    path.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(path / f'sky-{name}.webp', quality=88)
    return name


if __name__ == '__main__':
    chosen = sys.argv[1:] or list(SURFACES) + [f'sky:{s}' for s in SKIES]
    with ThreadPoolExecutor(4) as pool:
        for done in pool.map(lambda n: sky(n[4:]) if n.startswith('sky:') else repaint(n), chosen):
            print('painted', done)
