"""Paint the typewriter by lamplight: public/machine/*.webp -> public/machine/night/.

The day pictures stay the source. Each night picture is the same drawing
through a navy filter, so the parts still line up to the pixel.
Run: py scripts/night-machine.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent.parent / "public" / "machine"
OUT = HERE / "night"
# Cream paper (246, 224, 194) lands on the night sheet, about #24374f.
TINT = np.array([0.150, 0.250, 0.400])
PARTS = "machine sheet bar ribbon-l ribbon-r key0 key1 key2 key3 key4".split()

OUT.mkdir(exist_ok=True)
for name in PARTS:
    im = Image.open(HERE / f"{name}.webp").convert("RGBA")
    px = np.asarray(im).astype(float) / 255
    rgb = px[..., :3] ** 0.72
    # Brass keeps some of its warmth: it is what the lamp catches.
    warm = np.clip((px[..., 0] - px[..., 2] - 0.28) / 0.3, 0, 1)[..., None]
    rgb = rgb * (TINT * (1 - warm) + np.array([0.62, 0.56, 0.5]) * warm)
    px[..., :3] = rgb.clip(0, 1)
    out = Image.fromarray((px * 255).round().astype("uint8"), "RGBA")
    if Image.open(HERE / f"{name}.webp").mode == "RGB":
        out = out.convert("RGB")
    out.save(OUT / f"{name}.webp", quality=84, method=6)
    print(name, (OUT / f"{name}.webp").stat().st_size)
