"""Процедурные текстуры фасадов и покрытий (numpy + Pillow, без bpy): кирпич, камень, плитка.

Каждая функция возвращает путь к PNG цвета и PNG высоты (для bump). Один тайл покрывает TILE_M метров.
Результат детерминирован (seed от параметров), кэшируется в папке tex рабочей папки.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 1024
TILE_M = 2.4  # сторона тайла, м


def _rng(*key) -> np.random.Generator:
    return np.random.default_rng(int(hashlib.md5(repr(key).encode()).hexdigest()[:8], 16))


def _save(arr: np.ndarray, path: Path) -> Path:
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(path)
    return path


def _blocks(kind: str, rgb: tuple[float, float, float], cols: int, rows: int, joint: float, jitter: float,
            running: bool, mortar: tuple[float, float, float], seed: tuple):
    """Кладка из cols×rows блоков на тайл; возвращает (цвет HxWx3 в 0..255, высота HxW)."""
    rng = _rng(kind, rgb, seed)
    yy, xx = np.mgrid[0:SIZE, 0:SIZE]
    bh = SIZE / rows
    row = (yy // bh).astype(int)
    bw = SIZE / cols
    off = np.where(running & (row % 2 == 1), bw / 2, 0.0) if running else 0.0
    xs = (xx + off) % SIZE
    col = (xs // bw).astype(int)
    fx = (xs % bw) / bw
    fy = (yy % bh) / bh
    jx, jy = joint * bh / bw, joint
    inside = (fx > jx) & (fx < 1 - jx) & (fy > jy) & (fy < 1 - jy)
    tone = rng.normal(0, jitter, (rows, cols * 2 + 2))[row, col]
    base = np.array(rgb) * 255
    col_img = base[None, None, :] * (1 + tone[..., None])
    col_img += rng.normal(0, 5, (SIZE, SIZE, 1))  # зерно
    mort = np.array(mortar) * 255
    img = np.where(inside[..., None], col_img, mort[None, None, :])
    height = np.where(inside, 1.0, 0.0) * 200 + rng.normal(0, 6, (SIZE, SIZE))
    return img, height


def brick(rgb, out: Path) -> tuple[Path, Path]:
    """Кирпич/клинкер: 8×24 кирпича на тайл 2,4 м (0,3×0,1 м), перевязка в полкирпича."""
    key = hashlib.md5(repr(('brick', tuple(rgb))).encode()).hexdigest()[:8]
    c, h = out / f'brick_{key}_c.png', out / f'brick_{key}_h.png'
    if not c.exists():
        img, height = _blocks('brick', rgb, 8, 24, 0.07, 0.10, True, (0.72, 0.70, 0.66), ('b',))
        _save(img, c)
        _save(height, h)
    return c, h


def stone(rgb, out: Path) -> tuple[Path, Path]:
    """Светлый камень: плиты 0,6×0,4 м с тонким швом."""
    key = hashlib.md5(repr(('stone', tuple(rgb))).encode()).hexdigest()[:8]
    c, h = out / f'stone_{key}_c.png', out / f'stone_{key}_h.png'
    if not c.exists():
        img, height = _blocks('stone', rgb, 4, 6, 0.018, 0.045, False, tuple(np.array(rgb) * 0.55), ('s',))
        _save(img, c)
        _save(height, h)
    return c, h


def pavers(rgb, out: Path) -> tuple[Path, Path]:
    """Плитка дорожек: 6×6 плит на тайл (0,4 м), мелкий шов."""
    key = hashlib.md5(repr(('pavers', tuple(rgb))).encode()).hexdigest()[:8]
    c, h = out / f'pavers_{key}_c.png', out / f'pavers_{key}_h.png'
    if not c.exists():
        img, height = _blocks('pavers', rgb, 6, 6, 0.02, 0.06, False, tuple(np.array(rgb) * 0.45), ('p',))
        _save(img, c)
        _save(height, h)
    return c, h
