#!/usr/bin/env python3
"""Extract the owner's single-woman turnaround sheet into angle cards.

Input : "Studio Model Turnaround Sheet.png" (1024x1536): one large front
        view on the left, side + back full-body views top-right, and
        front / side / back head close-ups bottom-right.
Output: public/studio/models/women/{front,side,back,close-up,
        close-up-side,close-up-back}.jpg

The backdrop is a smooth neutral grey (low channel spread, mid value),
so a figure is any pixel that is dark (black clothing / hair) or warm
(skin). Scans at fixed heights locate each figure; crops are tight
rectangles with a small margin.
"""
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path("/tmp/arena-coding-uploads/Studio Model Turnaround Sheet.png")
OUT = Path("public/studio/models/women")


def spans_at(fg: np.ndarray, y: int, min_width: int = 25, gap: int = 12):
    hit = fg[y]
    spans, start = [], None
    for i, v in enumerate(hit):
        if v and start is None:
            start = i
        elif not v and start is not None:
            spans.append((start, i)); start = None
    if start is not None:
        spans.append((start, len(hit)))
    merged = []
    for s in spans:
        if merged and s[0] - merged[-1][1] <= gap:
            merged[-1] = (merged[-1][0], s[1])
        else:
            merged.append(s)
    return [(a, b) for a, b in merged if b - a >= min_width]


def crop(raw: np.ndarray, x0: int, x1: int, y0: int, y1: int, name: str):
    x0, x1 = max(0, x0 - 10), min(raw.shape[1], x1 + 10)
    y0, y1 = max(0, y0), min(raw.shape[0], y1)
    img = Image.fromarray(raw[y0:y1, x0:x1])
    path = OUT / f"{name}.jpg"
    img.save(path, "JPEG", quality=88, optimize=True)
    print(" ", path, img.size)


def extract():
    raw = np.asarray(Image.open(SRC).convert("RGB"))
    arr = raw.astype(np.int16)
    h = arr.shape[0]
    mean = arr.mean(axis=2)
    spread = arr.max(axis=2) - arr.min(axis=2)
    fg = (spread > 14) | (mean < 105)

    # Full-body figures: one scan across the torsos.
    torso = spans_at(fg, int(h * 0.30))
    print("torso spans:", torso)
    front = next(s for s in torso if s[1] <= 560)
    right = [s for s in torso if s[0] >= 560]
    assert len(right) == 2, f"expected side + back, got {right}"
    side, back = right

    crop(raw, *front, 0, h, "front")
    crop(raw, *side, 0, 920, "side")
    crop(raw, *back, 0, 920, "back")

    # Head close-ups bottom-right: front + side heads at 0.63H, back head at 0.88H.
    heads = [s for s in spans_at(fg, int(h * 0.63)) if s[0] >= 540]
    print("head spans:", heads)
    assert len(heads) == 2, f"expected front + side heads, got {heads}"
    crop(raw, *heads[0], 890, 1160, "close-up")
    crop(raw, *heads[1], 890, 1160, "close-up-side")
    back_head = [s for s in spans_at(fg, int(h * 0.88)) if s[0] >= 540]
    assert len(back_head) == 1, f"expected one back head, got {back_head}"
    crop(raw, *back_head[0], 1180, h, "close-up-back")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    extract()
