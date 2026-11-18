"""Apply a restrained photographic finish to generated Beauty assets.

Why this exists: generated frames tend to be too clean - flat highlight rolloff,
zero grain, no lens signature, perfectly even edges. Real camera files carry a
little optical and sensor character. This adds that character *subtly* so the
result reads as a photograph rather than a render. It is not a filter: no colour
shifts, no pre-sets, no big grain, nothing that changes the art direction.

Usage:  python photographic_finish.py in.jpg out.webp [--fit 1200x900 | --size 800] [--quality 82]

Asset sizes are fixed by the CSV, not by taste: banner 2400x800, card 1200x900,
category banner 2400x600, thumbnail 800x800. Use --fit for the non-square ones.
"""

from __future__ import annotations

import argparse
import sys

sys.path.insert(0, "/tmp/beauty-py")

import numpy as np
from PIL import Image, ImageFilter, ImageOps


def _srgb_to_linear(x: np.ndarray) -> np.ndarray:
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def _linear_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def photographic_finish(
    img: Image.Image,
    grain: float = 0.020,
    halation: float = 0.055,
    vignette: float = 0.075,
    ca_px: float = 0.0,
    contrast: float = 0.045,
    highlight_roll: float = 0.030,
) -> Image.Image:
    """Return a subtly photographic version of a generated frame."""

    rgb = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    h, w, _ = rgb.shape
    lin = _srgb_to_linear(rgb)

    # 1. Highlight rolloff: gently compress the top end so speculars bloom
    #    instead of clipping to paper-white, like a real sensor / negative.
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    knee = np.clip((lum - 0.78) / 0.22, 0.0, 1.0)[..., None]
    lin = lin * (1.0 - highlight_roll * knee)

    # 2. Halation: a soft, warm bleed around the brightest areas.
    if halation > 0:
        bright = np.clip((lum - 0.72) / 0.28, 0.0, 1.0)
        bright_img = Image.fromarray((bright * 255).astype(np.uint8), mode="L")
        bleed = np.asarray(
            bright_img.filter(ImageFilter.GaussianBlur(radius=max(2, min(h, w) * 0.012))),
            dtype=np.float32,
        ) / 255.0
        warm = np.array([1.0, 0.86, 0.74], dtype=np.float32)
        lin = lin + (halation * bleed[..., None] * warm)

    # 3. Micro-contrast around the midtones: gives material edges a photographed
    #    bite without the clinical look of heavy sharpening.
    if contrast > 0:
        lin = np.clip(0.5 + (lin - 0.5) * (1.0 + contrast), 0.0, 1.0)

    rgb = _linear_to_srgb(lin)

    # 4. Lateral chromatic aberration, sub-pixel and radial: real glass does this.
    if ca_px > 0:
        def scale_channel(ch: int, factor: float) -> None:
            pil = Image.fromarray((rgb[..., ch] * 255).astype(np.uint8), mode="L")
            scaled = pil.resize(
                (max(1, int(round(w * factor))), max(1, int(round(h * factor)))),
                Image.Resampling.BICUBIC,
            )
            left = (scaled.width - w) // 2
            top = (scaled.height - h) // 2
            rgb[..., ch] = (
                np.asarray(scaled.crop((left, top, left + w, top + h)), dtype=np.float32) / 255.0
            )

        scale_channel(0, 1.0 + (2 * ca_px) / max(w, h))
        scale_channel(2, 1.0 - (2 * ca_px) / max(w, h))

    # 5. Natural vignette: falloff toward the corners, not a heavy black frame.
    if vignette > 0:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
        r = np.sqrt(((xx - cx) / cx) ** 2 + ((yy - cy) / cy) ** 2) / np.sqrt(2.0)
        rgb *= (1.0 - vignette * (r ** 2.2))[..., None]

    # 6. Fine luminance-weighted grain, slightly stronger in shadows/midtones
    #    where film grain actually lives.
    if grain > 0:
        rng = np.random.default_rng(20261118)
        noise = rng.normal(0.0, 1.0, size=(h, w)).astype(np.float32)
        noise = np.asarray(
            Image.fromarray(((noise * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8), mode="L")
            .filter(ImageFilter.GaussianBlur(radius=0.45)),
            dtype=np.float32,
        )
        noise = (noise - 127.5) / 127.5
        luma = np.clip(rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32), 0.0, 1.0)
        weight = (1.0 - 0.55 * luma)[..., None]
        rgb = rgb + grain * noise[..., None] * weight

    return Image.fromarray((np.clip(rgb, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), mode="RGB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source")
    ap.add_argument("target")
    ap.add_argument("--size", type=int, default=0, help="square side; 0 keeps source framing")
    ap.add_argument("--fit", default="", help="WxH, e.g. 1200x900; overrides --size")
    ap.add_argument("--quality", type=int, default=82)
    args = ap.parse_args()

    img = ImageOps.exif_transpose(Image.open(args.source)).convert("RGB")
    if args.fit:
        w, h = (int(v) for v in args.fit.lower().split("x"))
        img = ImageOps.fit(img, (w, h), method=Image.Resampling.LANCZOS)
    elif args.size:
        img = ImageOps.fit(img, (args.size, args.size), method=Image.Resampling.LANCZOS)
    out = photographic_finish(img)
    out.save(args.target, "WEBP", quality=args.quality, method=6)
    print(f"{args.target} {out.width}x{out.height}")


if __name__ == "__main__":
    main()
