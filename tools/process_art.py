"""Post-process generated art for the game.

- Sprites (alpha): crop to content + padding, cap size.
- Textures (tex_*): make seamlessly tileable.
- grass_edge: crop, make horizontally tileable.
- wrench_body: detect eye positions -> game/assets/art/art_meta.json

Raw originals are kept in tools/raw_art so processing is repeatable.
"""
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, "game", "assets", "art")
RAW = os.path.join(ROOT, "tools", "raw_art")
MAX_DIM = 1024


def seamless(a, axes=(0, 1)):
    a = a.astype(np.float32)
    h, w = a.shape[:2]
    out = a.copy()
    if 1 in axes:
        rolled = np.roll(out, w // 2, axis=1)
        x = np.abs(np.linspace(-1, 1, w))
        wgt = np.clip((1 - x) * 2.2, 0, 1)[None, :, None]
        out = out * wgt + rolled * (1 - wgt)
    if 0 in axes:
        rolled = np.roll(out, h // 2, axis=0)
        y = np.abs(np.linspace(-1, 1, h))
        wgt = np.clip((1 - y) * 2.2, 0, 1)[:, None, None]
        out = out * wgt + rolled * (1 - wgt)
    return np.clip(out, 0, 255).astype(np.uint8)


def crop_alpha(im, pad=8):
    a = np.array(im.getchannel("A"))
    ys, xs = np.where(a > 8)
    if len(xs) == 0:
        return im
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0),
           min(xs.max() + pad + 1, im.width), min(ys.max() + pad + 1, im.height))
    return im.crop(box)


def cap(im, max_dim=MAX_DIM):
    if max(im.size) > max_dim:
        s = max_dim / max(im.size)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    return im


def eyes(im):
    a = np.array(im).astype(int)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    mask = (al > 200) & (g > 190) & (b > 190) & (r < 150)
    mask[int(mask.shape[0] * 0.45):] = False  # ignore chest gem
    ys, xs = np.where(mask)
    if len(xs) < 20:
        return None
    # split into two blobs along x
    order = np.sort(xs)
    gaps = np.diff(order)
    split = order[np.argmax(gaps)] if gaps.max() > 6 else np.median(order)
    blobs = []
    for sel in (xs <= split, xs > split):
        if sel.sum() > 10:
            blobs.append({"x": float(xs[sel].mean()), "y": float(ys[sel].mean()),
                          "w": float(np.ptp(xs[sel]) + 1), "h": float(np.ptp(ys[sel]) + 1)})
    return blobs


def main():
    only = set(sys.argv[1:])
    os.makedirs(RAW, exist_ok=True)
    meta_path = os.path.join(ART, "art_meta.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for f in sorted(os.listdir(ART)):
        if not f.endswith(".png"):
            continue
        name = f[:-4]
        if only and name not in only:
            continue
        src = os.path.join(ART, f)
        raw = os.path.join(RAW, f)
        if not os.path.exists(raw):
            shutil.copy2(src, raw)
        im = Image.open(raw)
        if name.startswith("tex_"):
            out = Image.fromarray(seamless(np.array(im.convert("RGB")))).resize((512, 512), Image.LANCZOS)
        elif name.startswith("bg_"):
            # mirror-tile horizontally so parallax repeats are seamless
            src_im = im.convert("RGB")
            out = Image.new("RGB", (src_im.width * 2, src_im.height))
            out.paste(src_im, (0, 0))
            out.paste(src_im.transpose(Image.FLIP_LEFT_RIGHT), (src_im.width, 0))
        elif name == "grass_edge":
            c = crop_alpha(im.convert("RGBA"), pad=0)
            arr = seamless(np.array(c), axes=(1,))
            out = cap(Image.fromarray(arr), 1536)
        else:
            out = cap(crop_alpha(im.convert("RGBA")), 1536 if name.startswith("layer_") else MAX_DIM)
        out.save(src, optimize=True)
        if name == "wrench_body":
            e = eyes(out)
            meta["wrench_body"] = {"size": list(out.size), "eyes": e}
        elif out.mode == "RGBA":
            meta[name] = {"size": list(out.size)}
        print(f"{name:22s} {im.size} -> {out.size}")
    json.dump(meta, open(meta_path, "w"), indent=1)


if __name__ == "__main__":
    main()
