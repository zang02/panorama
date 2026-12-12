"""Пресеты качества рендера (contract/renderer-api.md, «Пресеты качества»)."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Preset:
    w: int
    h: int
    frames: int
    elevs: tuple[float, ...]
    pano_w: int
    samples: int        # сэмплов Cycles на пиксель
    pano_samples: int
    pano_points: int    # максимум точек панорамного тура


PRESETS: dict[str, Preset] = {
    'preview': Preset(w=640, h=360, frames=12, elevs=(28.0,), pano_w=2048, samples=16, pano_samples=6, pano_points=5),
    'final': Preset(w=1600, h=900, frames=36, elevs=(28.0, 12.0), pano_w=4096, samples=24, pano_samples=16, pano_points=9),
}
