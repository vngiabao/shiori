"""Paint the typewriter by lamplight: public/machine/*.webp -> public/machine/night/.

The day pictures stay the source. Each night picture is the same drawing with
the lamp over the keys: brass and worn edges catch it, paper and the five
answer keys turn navy so cream letters read on them. The parts still line up
to the pixel. Run: py scripts/night-machine.py [output folder]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent.parent / "public" / "machine"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "night"
# Cream paper (246, 224, 194) lands on the night sheet, about #24374f.
PAPER = np.array([0.150, 0.250, 0.400])
SHADE = np.array([0.150, 0.250, 0.400])
BRASS = np.array([0.80, 0.66, 0.50])
# Where each loose part sits on the painting, as fractions of it.
PARTS = {
    "machine": None,
    "sheet": (0.5, 0.25),
    "bar": (0.5, 0.75),
    "ribbon-l": (0.34, 0.63),
    "ribbon-r": (0.62, 0.63),
    "key0": (0.35, 0.915),
    "key1": (0.42, 0.915),
    "key2": (0.50, 0.915),
    "key3": (0.58, 0.915),
    "key4": (0.65, 0.915),
}

# The five answer keys, as in ROW_2 of src/machine/geometry.ts.
KEYS = (0.346, 0.425, 0.5, 0.5766, 0.6547)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def oval(x, y, cx, cy, rx, ry):
    return 1 - smooth(np.hypot((x - cx) / rx, (y - cy) / ry), 0.96, 1.04)


def lamplit(px, x, y, face):
    """px in 0..1, x and y the place of each pixel on the painting, face where
    an answer key's paper disc is."""
    rgb = px[..., :3]
    light = rgb.mean(-1)
    # Clean cream on a key's disc is paper. A bright spot on brass is not.
    cream = smooth(light, 0.74, 0.82) * smooth(rgb[..., 2], 0.56, 0.66)
    sheet = smooth(x, 0.255, 0.262) * (1 - smooth(x, 0.732, 0.739)) * (y < 0.51)
    wall = (y < 0.35) * (1 - sheet)
    cream = np.maximum(cream * face, sheet)[..., None]
    paper = rgb**0.72 * PAPER
    warm = np.clip((rgb[..., 0] - rgb[..., 2] - 0.10) / 0.3, 0, 1) * (1 - wall)
    metal = rgb**0.62 * (SHADE * (1 - warm[..., None]) + BRASS * warm[..., None])
    far = np.hypot((x - 0.5) / 0.62, (y - 0.62) / 0.62)
    lamp = np.clip(1.28 - 0.55 * far**1.5, 0.62, 1.28)[..., None]
    glow = np.array([1.10, 1.02, 0.93])
    metal = metal * lamp * (1 + (glow - 1) * smooth(lamp, 0.95, 1.1))
    return (paper * cream + metal * (1 - cream)).clip(0, 1)


OUT.mkdir(parents=True, exist_ok=True)
for name, place in PARTS.items():
    im = Image.open(HERE / f"{name}.webp")
    px = np.asarray(im.convert("RGBA")).astype(float) / 255
    h, w = px.shape[:2]
    if place:
        # A loose part is lit by where its middle sits; none lies on the sheet
        # but the sheet itself.
        x = np.full((h, w), place[0])
        y = np.full((h, w), place[1])
        v, u = np.mgrid[0:h, 0:w]
        key = name.startswith("key")
        face = oval(u / w, v / h, 0.5, 0.45, 0.45, 0.35) if key else np.zeros((h, w))
    else:
        y, x = np.mgrid[0:h, 0:w]
        x, y = x / w, y / h
        face = sum(oval(x, y, cx, 0.9170, 0.0285, 0.0210) for cx in KEYS)
    px[..., :3] = lamplit(px, x, y, face)
    out = Image.fromarray((px * 255).round().astype("uint8"), "RGBA")
    if im.mode == "RGB":
        out = out.convert("RGB")
    out.save(OUT / f"{name}.webp", quality=86, method=6)
    print(name, (OUT / f"{name}.webp").stat().st_size)
