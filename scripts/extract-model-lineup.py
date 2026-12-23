#!/usr/bin/env python3
"""Extract the 4-model turnaround board into per-angle photo cards.

Input : the user-supplied board (2x2 panels: Women / Men / Girls / Boys,
        each with front, side, back, three-quarter and a close-up).
Output: public/studio/models/<model>/<angle>.jpg — tight rectangular
        crops, one per figure, ready for the 360° model lineup viewer.

Why rectangles, not cutouts: the studio backdrop is a photographic
seamless with light bands and drop shadows, so colour segmentation is
unreliable. Figures are well separated horizontally, though — a scan
along a torso-height line (figures are dark/coloured there, gaps are
bright neutral) finds every figure reliably. The viewer presents the
cards as a photo turntable, the standard way product/360 viewers work.
"""
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path("/tmp/arena-coding-uploads/Fashion Model Turnaround Portfolio Board.png")
OUT = Path("public/studio/models")

ANGLES = ["front", "side", "back", "three-quarter", "close-up"]
MODELS = ["women", "men", "girls", "boys"]


def find_panels(arr: np.ndarray) -> list[tuple[int, int, int, int]]:
    """The board is one continuous studio backdrop split by thin white
    divider lines (one vertical, one horizontal). Split at their middles."""
    white = (arr > 248).all(axis=2)

    def dominant_split(frac: np.ndarray) -> int:
        runs, start = [], None
        for i, v in enumerate(frac > 0.9):
            if v and start is None:
                start = i
            elif not v and start is not None:
                runs.append((start, i)); start = None
        if start is not None:
            runs.append((start, len(frac)))
        a, b = max(runs, key=lambda r: r[1] - r[0])
        return (a + b) // 2

    vx = dominant_split(white.mean(axis=0))
    hy = dominant_split(white.mean(axis=1))
    return [(0, 0, vx, hy), (vx, 0, arr.shape[1], hy),
            (0, hy, vx, arr.shape[0]), (vx, hy, arr.shape[1], arr.shape[0])]


def figure_spans(panel: np.ndarray) -> list[tuple[int, int]]:
    """Scan a torso-height line: figures are dark/coloured, gaps bright.
    Flared skirts/dresses can merge two figures at waist height, so try
    several heights (chest first) and take the one finding 5 figures."""
    for frac in (0.30, 0.36, 0.42, 0.48):
        y = int(panel.shape[0] * frac)
        row = panel[y].astype(np.int16)
        mean = row.mean(axis=1)
        spread = row.max(axis=1) - row.min(axis=1)
        hit = (mean < 158) | (spread > 22)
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
            if merged and s[0] - merged[-1][1] <= 12:
                merged[-1] = (merged[-1][0], s[1])
            else:
                merged.append(s)
        good = [(a, b) for a, b in merged if b - a >= 25]
        if len(good) == 5:
            return good
    return good  # last attempt; the caller asserts and reports


def extract():
    im = Image.open(SRC).convert("RGB")
    arr = np.asarray(im)
    panels = find_panels(arr)
    print("panels:", panels)
    assert len(panels) == 4, f"expected 4 panels, got {len(panels)}"

    for model, (x0, y0, x1, y1) in zip(MODELS, panels):
        panel = arr[y0:y1, x0:x1]
        spans = figure_spans(panel)
        print(model, "spans:", spans)
        assert len(spans) == 5, f"{model}: expected 5 figures, got {len(spans)}: {spans}"
        out_dir = OUT / model
        out_dir.mkdir(parents=True, exist_ok=True)
        # Crop boundaries: halfway between neighbouring figure centres,
        # with a small margin around each figure.
        centres = [(a + b) // 2 for a, b in spans]
        for angle, (a, b), c in zip(ANGLES, spans, centres):
            left = a - 12
            right = b + 12
            if c > centres[0]:
                left = max(left, (centres[centres.index(c) - 1] + c) // 2)
            if c < centres[-1]:
                right = min(right, (c + centres[centres.index(c) + 1]) // 2)
            left = max(0, left); right = min(panel.shape[1], right)
            crop = Image.fromarray(panel[8:, left:right])
            path = out_dir / f"{angle}.jpg"
            crop.save(path, "JPEG", quality=88, optimize=True)
            print(" ", path, crop.size)


if __name__ == "__main__":
    extract()
