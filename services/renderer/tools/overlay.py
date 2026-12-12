#!/usr/bin/env python3
"""Накладывает полигоны квартир из manifest.json на кадры рендера — проверка совпадения глазами.

    python tools/overlay.py <папка рендера> [--frames e0_az_000,e0_az_090] [--out overlay/] [--sheet]

Кадр рисуется с полупрозрачной заливкой и контуром каждой квартиры; --sheet склеивает выбранные кадры в одну картинку.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw

STATUS_COLORS = [(34, 197, 94), (245, 158, 11), (99, 102, 241), (236, 72, 153), (14, 165, 233)]


def overlay(img_path: Path, units: dict[str, list[list[float]]], scale: float = 1.0) -> Image.Image:
    base = Image.open(img_path).convert('RGB')
    if scale != 1:
        base = base.resize((int(base.width * scale), int(base.height * scale)), Image.LANCZOS)
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for uid, poly in units.items():
        col = STATUS_COLORS[int(hashlib.md5(uid.encode()).hexdigest()[:4], 16) % len(STATUS_COLORS)]
        pts = [(x * scale, y * scale) for x, y in poly]
        d.polygon(pts, fill=col + (70,), outline=col + (255,))
        d.line(pts + [pts[0]], fill=col + (255,), width=max(1, round(scale)))
    return Image.alpha_composite(base.convert('RGBA'), layer).convert('RGB')


def overlay_pano(img_path: Path, markers: list[dict]) -> Image.Image:
    """Маркеры квартир на эквиректангулярной панораме: yaw 0 — центр кадра, вправо — к +X."""
    import math
    base = Image.open(img_path).convert('RGB')
    d = ImageDraw.Draw(base)
    for m in markers:
        x = (m['yaw'] / (2 * math.pi) + 0.5) * base.width
        y = (0.5 - m['pitch'] / math.pi) * base.height
        d.ellipse([x - 5, y - 5, x + 5, y + 5], outline=(255, 40, 40), width=2)
    return base


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('folder')
    ap.add_argument('--frames', help='имена кадров через запятую (по умолчанию — все с полигонами, до 8)')
    ap.add_argument('--out', default=None)
    ap.add_argument('--scale', type=float, default=1.0)
    ap.add_argument('--sheet', action='store_true')
    a = ap.parse_args()
    root = Path(a.folder)
    man = json.loads((root / 'manifest.json').read_text(encoding='utf8'))
    if 'points' in man:
        out = Path(a.out) if a.out else root / 'overlay'
        out.mkdir(parents=True, exist_ok=True)
        for p in man['points']:
            if not (root / p['file']).exists():
                continue
            overlay_pano(root / p['file'], p['markers']).save(out / (p['id'] + '_overlay.png'))
            print(out / (p['id'] + '_overlay.png'), len(p['markers']), 'маркеров')
        return
    want = set(a.frames.split(',')) if a.frames else None
    out = Path(a.out) if a.out else root / 'overlay'
    out.mkdir(parents=True, exist_ok=True)
    items = [f for f in man['list'] if f['units'] and (not want or Path(f['img']).stem in want)]
    if not want:
        items = items[:8]
    tiles = []
    for f in items:
        im = overlay(root / f['img'], f['units'], a.scale)
        p = out / (Path(f['img']).stem + '_overlay.png')
        im.save(p)
        tiles.append(im)
        print(p, len(f['units']), 'квартир')
    if a.sheet and tiles:
        cols = 2
        rows = (len(tiles) + 1) // 2
        w, h = tiles[0].size
        sheet = Image.new('RGB', (w * cols, h * rows))
        for i, t in enumerate(tiles):
            sheet.paste(t, ((i % cols) * w, (i // cols) * h))
        sheet.save(out / 'sheet.png')
        print(out / 'sheet.png')


if __name__ == '__main__':
    main()
