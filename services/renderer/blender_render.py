"""Рендер сцены ЖК в Blender (bpy): импорт GLB, реалистичные материалы, небо Nishita, Cycles CPU + OIDN, AgX.

Камеры берутся из cameras.json экспорта 1-в-1 с three.js: Y вверх → Z вверх (x, y, z) → (x, −z, y), вертикальный FOV,
тот же аспект. Панорамы — эквиректангулярная камера, центр кадра смотрит в −Z сцены three.js, +X — вправо.
"""
from __future__ import annotations

import json
import math
import time
from pathlib import Path
from typing import Callable

import bpy
from mathutils import Vector

import blender_materials as bm
from presets import PRESETS

SUN_ELEVATION_DEG = 48.0
SUN_FROM_THREE = Vector((40.0, 0.0, 30.0))  # без sun.json: откуда светит солнце (x, z сцены three.js) — со стороны фасадов +Z


def sun_light_params(altitude: float) -> tuple[float, tuple[float, float, float]]:
    """Сила (Вт/м²) и цвет солнца-лампы по высоте: у горизонта слабее и теплее, выше ~27° — белое."""
    k = max(0.0, min(1.0, math.sin(math.radians(max(altitude, 0.0))) * 2.2))
    strength = 0.0 if altitude <= -0.5 else 0.6 + 3.4 * k ** 0.8
    warm, white = (1.0, 0.58, 0.3), (1.0, 0.96, 0.88)
    t = k ** 0.7
    return strength, tuple(w + (c - w) * t for w, c in zip(warm, white))


def to_blender(p) -> Vector:
    """Точка three.js (Y вверх) → Blender (Z вверх)."""
    return Vector((p[0], -p[2], p[1]))


def _reset_scene() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def _import_glb(path: Path) -> None:
    bpy.ops.import_scene.gltf(filepath=str(path))


def _enlarge_ground(factor: float = 10.0) -> None:
    """Земля из движка 500×500 м — увеличиваем, чтобы горизонт был ровным."""
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and any(s.material and bm.base_name(s.material.name) == 'ground' for s in obj.material_slots):
            big = [a for a in range(3) if obj.dimensions[a] > 100]
            for v in obj.data.vertices:
                for a in big:
                    v.co[a] *= factor
            obj.data.update()


def _setup_world(scene, strength=0.12, sun: dict | None = None) -> None:
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_disc = True
    sky.sun_size = math.radians(0.6)
    sky.sun_elevation = math.radians(sun['altitude'] if sun else SUN_ELEVATION_DEG)
    sky.air_density = 1.0
    sky.aerosol_density = 0.6
    sky.ozone_density = 1.0
    sky.ground_albedo = 0.25
    # азимут солнца подбираем так, чтобы sun_direction (Blender) смотрел «со стороны» SUN_FROM_THREE
    want = to_blender(Vector(sun['dir']) if sun else SUN_FROM_THREE)
    want.z = 0
    want.normalize()
    best, best_d = 0.0, -2.0
    for k in range(72):
        sky.sun_rotation = math.radians(k * 5)
        d = Vector(sky.sun_direction)
        d.z = 0
        if d.length > 1e-6 and d.normalized().dot(want) > best_d:
            best, best_d = sky.sun_rotation, d.normalized().dot(want)
    sky.sun_rotation = best
    if sun:  # лампа-солнце по направлению из режима «Солнце»; диск неба остаётся для вида, прямой свет даёт лампа
        sky.sun_disc = False
        strength_w, color = sun_light_params(sun['altitude'])
        lamp = bpy.data.lights.new('sun', 'SUN')
        lamp.energy, lamp.color, lamp.angle = strength_w, color, math.radians(0.6)
        obj = bpy.data.objects.new('sun', lamp)
        scene.collection.objects.link(obj)
        obj.rotation_euler = (-to_blender(Vector(sun['dir']))).to_track_quat('-Z', 'Y').to_euler()  # свет идёт от солнца к сцене
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = strength
    out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])


def _pick_device() -> str:
    """Устройство рендера из RENDER_DEVICE: CPU (по умолчанию), OPTIX, CUDA, HIP, ONEAPI или AUTO (лучшее доступное).
    Если видеокарты нужного типа нет — рендер идёт на CPU, в лог пишется предупреждение."""
    import os
    want = os.environ.get('RENDER_DEVICE', 'CPU').upper()
    if want == 'CPU':
        return 'CPU'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in (['OPTIX', 'CUDA', 'HIP', 'ONEAPI'] if want == 'AUTO' else [want]):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except Exception:  # тип не поддерживается этой сборкой или драйвером
            continue
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            print(f'[render] GPU: {kind}, устройств {len(gpus)}: ' + ', '.join(d.name for d in gpus), flush=True)
            return 'GPU'
    print(f'[render] видеокарта {want} не найдена — рендер на CPU', flush=True)
    return 'CPU'


def _setup_render(scene, w: int, h: int, samples: int) -> None:
    scene.render.engine = 'CYCLES'
    cy = scene.cycles
    cy.device = _pick_device()
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02
    cy.use_denoising = True
    cy.denoiser = 'OPENIMAGEDENOISE'
    cy.max_bounces = 6
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 4
    cy.transmission_bounces = 4
    cy.transparent_max_bounces = 4
    cy.sample_clamp_indirect = 10.0
    cy.use_fast_gi = False
    scene.render.use_persistent_data = True
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = 0.0
    ims = scene.render.image_settings
    ims.file_format = 'JPEG'
    ims.quality = 88
    ims.color_mode = 'RGB'


def _make_camera(scene, spec: dict) -> bpy.types.Object:
    cam = bpy.data.cameras.new(spec['name'])
    obj = bpy.data.objects.new(spec['name'], cam)
    scene.collection.objects.link(obj)
    cam.clip_start, cam.clip_end = 0.3, 5000.0
    pos = to_blender(spec['pos'])
    obj.location = pos
    if spec['type'] == 'persp':
        cam.sensor_fit = 'VERTICAL'
        cam.angle_y = math.radians(spec['fov'])
        direction = to_blender(spec['target']) - pos
        obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    else:
        cam.type = 'PANO'
        cam.panorama_type = 'EQUIRECTANGULAR'
        cam.latitude_min, cam.latitude_max = -math.pi / 2, math.pi / 2
        cam.longitude_min, cam.longitude_max = -math.pi, math.pi
        obj.rotation_euler = (math.pi / 2, 0.0, 0.0)  # центр кадра — к −Z three.js (+Y Blender)
    return obj


def render(glb: Path, cameras_json: Path, out_dir: Path, quality: str,
           progress: Callable[[float, str], None] = lambda f, m='': None, context_mode: str = 'clay',
           samples: int | None = None, size: tuple[int, int] | None = None, only: set[str] | None = None) -> dict:
    """Рендерит все камеры из cameras_json в out_dir/<подпапка>/<имя>.jpg. Возвращает статистику."""
    spec = json.loads(cameras_json.read_text(encoding='utf8'))
    pr = PRESETS[quality]
    is_pano = spec['kind'] == 'panos'
    w, h = size or ((pr.pano_w, pr.pano_w // 2) if is_pano else (spec['w'], spec['h']))
    spp = samples or (pr.pano_samples if is_pano else pr.samples)
    t0, c0 = time.time(), time.process_time()
    scene = _reset_scene()
    _import_glb(glb)
    _enlarge_ground()
    mats = bm.replace_all(out_dir / 'tex', context_mode)
    sun_file = out_dir / 'sun.json'
    _setup_world(scene, sun=json.loads(sun_file.read_text(encoding='utf8')) if sun_file.exists() else None)
    _setup_render(scene, w, h, spp)
    sub = out_dir / ('panos' if is_pano else 'frames')
    sub.mkdir(parents=True, exist_ok=True)
    files = []
    cams = [c for c in spec['cameras'] if not only or c['name'] in only]
    for i, c in enumerate(cams):
        obj = _make_camera(scene, c)
        scene.camera = obj
        path = sub / f'{c["name"]}.jpg'
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        files.append(str(path.relative_to(out_dir)))
        progress((i + 1) / len(cams), f'{i + 1}/{len(cams)}')
    return {'files': files, 'seconds': round(time.time() - t0, 1), 'cpuSeconds': round(time.process_time() - c0, 1), 'materials': mats, 'w': w, 'h': h, 'samples': spp}


if __name__ == '__main__':  # подпроцесс: blender_render.py <папка> <quality> [--samples N] [--size WxH] [--context texture|clay]
    import argparse
    import sys

    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('quality', choices=list(PRESETS))
    ap.add_argument('--samples', type=int)
    ap.add_argument('--size')
    ap.add_argument('--context', default='clay', choices=['clay', 'texture'])
    ap.add_argument('--only', help='только кадры с этими именами через запятую (отладка)')
    a = ap.parse_args()
    out = Path(a.out)
    size = tuple(int(x) for x in a.size.split('x')) if a.size else None

    def report(f: float, m: str = '') -> None:
        print(f'PROGRESS {f:.4f} {m}', flush=True)

    r = render(out / 'scene.glb', out / 'cameras.json', out, a.quality, report, a.context, a.samples, size,
               set(a.only.split(',')) if a.only else None)
    print('RESULT ' + json.dumps({k: v for k, v in r.items() if k != 'materials'}), flush=True)
    sys.stdout.flush()
