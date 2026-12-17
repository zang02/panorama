"""Материалы Blender для сцены ЖК: замена материалов GLB по именам из движка прототипа.

Имена задаёт движок (frontend-proto/js): wall_<материал>, trim, window, glass, door, ground, lawn, path, road,
roadmark, trunk, leaf; kenney — модели городского контекста; секционные корпуса (этап 3) добавляют shopglass (витрины и
остекление подъездов), frame (рамы и переплёты, козырьки-оконные откосы), roof (кровля), interior (тёмный объём за окнами);
козырьки, парапетные оголовки и пояса — trim; остальное остаётся с цветом из GLB.
"""
from __future__ import annotations

import re
from pathlib import Path

import bpy

import textures


def base_name(name: str) -> str:
    return re.sub(r'\.\d+$', '', name)


def _principled(mat):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    out.location = (600, 0)
    return nt, bsdf


def _set(bsdf, **kw):
    for k, v in kw.items():
        bsdf.inputs[k.replace('_', ' ')].default_value = v


def _rgba(c):
    return (c[0], c[1], c[2], 1.0)


def _coords(nt, scale_m: float, kind='OBJECT'):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / scale_m,) * 3
    nt.links.new(tc.outputs[kind.title()], mp.inputs['Vector'])
    return mp


def _image(nt, path: Path, mapping, box=True, colorspace='sRGB'):
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(path), check_existing=True)
    tex.image.colorspace_settings.name = colorspace
    tex.interpolation = 'Cubic'
    if box:
        tex.projection = 'BOX'
        tex.projection_blend = 0.15
    nt.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    return tex


def _bump(nt, bsdf, height_socket, strength, dist=0.02):
    b = nt.nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = strength
    b.inputs['Distance'].default_value = dist
    nt.links.new(height_socket, b.inputs['Height'])
    nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])


def _noise_color(nt, scale, c1, c2, detail=8.0, rough=0.6, mapping=None):
    """Шум → ColorRamp между двумя цветами (трава, асфальт, бетон)."""
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    if mapping is None:
        mapping = _coords(nt, 1.0)
    nt.links.new(mapping.outputs['Vector'], n.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = _rgba(c1)
    ramp.color_ramp.elements[1].color = _rgba(c2)
    nt.links.new(n.outputs['Fac'], ramp.inputs['Fac'])
    return ramp, n


def _enc(c: float) -> float:
    return c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def wall(key: str, color, tex_dir: Path, use_photo: bool = True):
    if use_photo and key in PHOTO_WALL:
        tid, tint, gain = PHOTO_WALL[key]
        m = photo(tid, f'wall_{key}_ph{abs(hash(tuple(color))) % 10**6}', color, tint, gain)
        if m:
            return m
    srgb = tuple(_enc(c) for c in color)  # PNG-текстуры хранятся в sRGB
    mat = bpy.data.materials.new(f'wall_{key}_{abs(hash(tuple(color))) % 10**6}')
    nt, bsdf = _principled(mat)
    if key in ('brick', 'clinker'):
        c, h = textures.brick(srgb, tex_dir)
        mp = _coords(nt, textures.TILE_M)
        t = _image(nt, c, mp)
        th = _image(nt, h, mp, colorspace='Non-Color')
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        _bump(nt, bsdf, th.outputs['Color'], 0.8, 0.012)
        _set(bsdf, Roughness=0.88 if key == 'brick' else 0.55, Specular_IOR_Level=0.3)
    elif key == 'stone':
        c, h = textures.stone(srgb, tex_dir)
        mp = _coords(nt, textures.TILE_M)
        t = _image(nt, c, mp)
        th = _image(nt, h, mp, colorspace='Non-Color')
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        _bump(nt, bsdf, th.outputs['Color'], 0.5, 0.008)
        _set(bsdf, Roughness=0.7)
    elif key in ('acp', 'granite', 'plaster'):  # v1.6: непрямоугольные тайлы — масштаб по осям Blender (x, y — горизонталь, z — вертикаль)
        gen, tile = {'acp': (textures.acp, textures.ACP_TILE), 'granite': (textures.granite, textures.GRANITE_TILE),
                     'plaster': (textures.plaster, textures.PLASTER_TILE)}[key]
        c, h = gen(srgb, tex_dir)
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (1 / tile[0], 1 / tile[0], 1 / tile[1])
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        t = _image(nt, c, mp)
        th = _image(nt, h, mp, colorspace='Non-Color')
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if key == 'acp':
            _bump(nt, bsdf, th.outputs['Color'], 0.6, 0.004)
            _set(bsdf, Roughness=0.32, Metallic=0.55, Specular_IOR_Level=0.6)
        elif key == 'granite':
            _bump(nt, bsdf, th.outputs['Color'], 0.4, 0.002)
            _set(bsdf, Roughness=0.16, Metallic=0.0, Specular_IOR_Level=0.9)
        else:
            _bump(nt, bsdf, th.outputs['Color'], 0.9, 0.012)
            _set(bsdf, Roughness=0.95)
    elif key == 'concrete':
        c1 = tuple(x * 0.82 for x in color)
        ramp, n = _noise_color(nt, 6.0, c1, color, 12.0, 0.7)
        nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
        _bump(nt, bsdf, n.outputs['Fac'], 0.25, 0.01)
        _set(bsdf, Roughness=0.78)
    else:  # glass: стекло и графит — навесной фасад, металлик с полосами панелей
        ramp, n = _noise_color(nt, 3.0, tuple(x * 0.7 for x in color), color, 4.0, 0.4)
        nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
        _set(bsdf, Roughness=0.3, Metallic=0.2, Specular_IOR_Level=0.7)
    return mat


def photo(tid: str, name: str, color, tint=0.4, gain=1.0, size=None, normal=True):
    """Фото-материал CC0 (Image Texture color × оттенок lerp(белый, цвет, tint) + Normal Map + Roughness), проекция BOX по объекту,
    тайл — sizeM из каталога (одна и та же геометрия «в метрах», что в вебе). None — набора нет: вызывающий берёт процедурный материал."""
    maps = textures.photo_maps(tid)
    if not maps:
        return None
    mat = bpy.data.materials.new(name)
    nt, bsdf = _principled(mat)
    sz = size or textures.photo_size(tid)
    sz = sz if isinstance(sz, (tuple, list)) else (sz, sz)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / sz[0], 1 / sz[1], 1 / sz[0])
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    t = _image(nt, maps['color'], mp)
    tn = tuple(1 - tint * (1 - c) for c in color)
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 1.0
    mix.inputs[7].default_value = (min(tn[0] * gain, 1.0), min(tn[1] * gain, 1.0), min(tn[2] * gain, 1.0), 1.0)
    nt.links.new(t.outputs['Color'], mix.inputs[6])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    if 'rough' in maps:
        r = _image(nt, maps['rough'], mp, colorspace='Non-Color')
        nt.links.new(r.outputs['Color'], bsdf.inputs['Roughness'])
    if normal and 'normal' in maps:
        n = _image(nt, maps['normal'], mp, colorspace='Non-Color')
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = 0.8
        nt.links.new(n.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


# имя материала движка → (набор CC0, оттенок, множитель); цвет берётся из GLB, как в вебе (shared/textures.js)
PHOTO_WALL = {'brick': ('brick-red', 0.4, 1.0), 'clinker': ('brick-dark', 0.8, 1.0), 'stone': ('stone-masonry', 0.4, 1.0),
              'concrete': ('concrete-smooth', 0.4, 1.0)}


def solid(name: str, color, rough=0.6, metal=0.0):
    mat = bpy.data.materials.new(name)
    nt, bsdf = _principled(mat)
    _set(bsdf, Base_Color=_rgba(color), Roughness=rough, Metallic=metal)
    return mat


def massing_wall(src):
    """Упрощённый корпус соседнего ЖК (env3d.js massing): цвет фасада — атрибут цвета вершин, полосы окон — текстура из GLB (умножение)."""
    m = bpy.data.materials.new('wall-massing')
    nt, bsdf = _principled(m)
    _set(bsdf, Roughness=0.72, Metallic=0.0)
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'Color'
    attr.attribute_type = 'GEOMETRY'
    img = None
    if src is not None and src.use_nodes:
        img = next((n.image for n in src.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None)
    if img is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        nt.links.new(attr.outputs['Color'], mix.inputs['A'])
        nt.links.new(tex.outputs['Color'], mix.inputs['B'])
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    else:
        nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def massing_roof():
    """Кровля упрощённого корпуса: цвет вершин, матовый бетон."""
    m = bpy.data.materials.new('roof-massing')
    nt, bsdf = _principled(m)
    _set(bsdf, Roughness=0.9, Metallic=0.0)
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'Color'
    attr.attribute_type = 'GEOMETRY'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def window():
    """Остекление квартиры: тёмное стекло с чёткими отражениями неба и соседних корпусов."""
    mat = bpy.data.materials.new('window')
    nt, bsdf = _principled(mat)
    _set(bsdf, Base_Color=(0.03, 0.055, 0.08, 1), Roughness=0.025, Metallic=0.0, IOR=1.52,
         Specular_IOR_Level=1.0, Coat_Weight=0.35, Coat_Roughness=0.02)
    return mat


def shop_glass():
    """Витрины и вестибюли подъездов: светлое стекло, за которым угадывается тёплый свет помещения."""
    mat = bpy.data.materials.new('shopglass')
    nt, bsdf = _principled(mat)
    _set(bsdf, Base_Color=(0.07, 0.1, 0.12, 1), Roughness=0.03, IOR=1.5, Specular_IOR_Level=1.0, Coat_Weight=0.25,
         Emission_Color=(1.0, 0.82, 0.55, 1), Emission_Strength=0.35)
    return mat


def frame(color):
    """Рамы и импосты: белый ПВХ или тёмный алюминий витрин; чуть глянца."""
    return solid('frame', color, 0.38, 0.1)


def roof(color):
    """Кровля: тёмный рубероид с лёгкой неровностью."""
    mat = bpy.data.materials.new('roof')
    nt, bsdf = _principled(mat)
    ramp, n = _noise_color(nt, 8.0, tuple(x * 0.75 for x in color), tuple(min(1, x * 1.15) for x in color), 6.0, 0.6)
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    _bump(nt, bsdf, n.outputs['Fac'], 0.2, 0.01)
    _set(bsdf, Roughness=0.92)
    return mat


def balcony_glass(color):
    mat = bpy.data.materials.new('glass')
    nt, bsdf = _principled(mat)
    _set(bsdf, Base_Color=_rgba(color), Roughness=0.03, Alpha=0.3, IOR=1.45, Specular_IOR_Level=1.0)
    return mat


CAR_COLORS = [(0.55, 0.55, 0.57), (0.02, 0.02, 0.025), (0.5, 0.06, 0.05), (0.07, 0.12, 0.3), (0.75, 0.75, 0.73), (0.12, 0.14, 0.15)]


def car_paint(i: int):
    """Коробка гостевой парковки — «машина»: глянцевая краска из небольшой палитры (цвет статуса на кадр не влияет)."""
    mat = solid(f'car{i}', CAR_COLORS[i % len(CAR_COLORS)], 0.22, 0.35)
    return mat


def grass(name: str, base):
    mat = bpy.data.materials.new(name)
    nt, bsdf = _principled(mat)
    mp = _coords(nt, 1.0)
    big, nb = _noise_color(nt, 0.06 if name == 'ground' else 0.35, tuple(x * 0.75 for x in base), tuple(min(1, x * 1.25) for x in base), 3.0, 0.5, mp)
    fine, nf = _noise_color(nt, 40.0, (0.0, 0.0, 0.0), (1.0, 1.0, 1.0), 6.0, 0.7, mp)
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 0.45
    nt.links.new(big.outputs['Color'], mix.inputs[6])  # цветовые A/B — сокеты 6 и 7 (одноимённые есть у float и vector)
    nt.links.new(fine.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    _bump(nt, bsdf, nf.outputs['Fac'], 0.6, 0.05)
    _set(bsdf, Roughness=0.95)
    if name == 'ground':
        _horizon_haze(nt)
    return mat


def _horizon_haze(nt, near=120.0, far=1400.0, color=(0.62, 0.66, 0.68)):
    """Дальняя земля плавно уходит в дымку цвета неба, чтобы горизонт не был резкой линией."""
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    depth = nt.nodes.new('ShaderNodeCameraData')
    rng = nt.nodes.new('ShaderNodeMapRange')
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = near, far
    rng.interpolation_type = 'SMOOTHSTEP'
    haze = nt.nodes.new('ShaderNodeEmission')
    haze.inputs['Color'].default_value = (*color, 1.0)
    haze.inputs['Strength'].default_value = 1.0
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(depth.outputs['View Z Depth'], rng.inputs['Value'])
    nt.links.new(rng.outputs['Result'], mix.inputs['Fac'])
    nt.links.new(bsdf.outputs['BSDF'], mix.inputs[1])
    nt.links.new(haze.outputs['Emission'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])


def asphalt():
    mat = bpy.data.materials.new('road')
    nt, bsdf = _principled(mat)
    ramp, n = _noise_color(nt, 60.0, (0.045, 0.047, 0.05), (0.11, 0.11, 0.115), 8.0, 0.8)
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    _bump(nt, bsdf, n.outputs['Fac'], 0.5, 0.01)
    _set(bsdf, Roughness=0.82)
    return mat


def paving(color, tex_dir: Path, tid: str = 'paving-grey'):
    m = photo(tid, 'path', color, 0.3)
    if m:
        return m
    mat = bpy.data.materials.new('path')
    nt, bsdf = _principled(mat)
    c, h = textures.pavers(tuple(_enc(x) for x in color), tex_dir)
    mp = _coords(nt, textures.TILE_M)
    t = _image(nt, c, mp)
    th = _image(nt, h, mp, colorspace='Non-Color')
    nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    _bump(nt, bsdf, th.outputs['Color'], 0.6, 0.006)
    _set(bsdf, Roughness=0.7)
    return mat


def kenney(mat_src, mode='clay'):
    """Контекст города: светлый матовый «макет» (mode=clay) либо исходная текстура атласа (mode=texture)."""
    mat = bpy.data.materials.new('kenney')
    nt, bsdf = _principled(mat)
    img = None
    if mat_src and mat_src.node_tree:
        for n in mat_src.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image:
                img = n.image
    if img is None:
        _set(bsdf, Base_Color=(0.8, 0.8, 0.78, 1), Roughness=0.9)
        return mat
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Closest'
    uv = nt.nodes.new('ShaderNodeUVMap')
    nt.links.new(uv.outputs['UV'], tex.inputs['Vector'])
    if mode == 'clay':
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.inputs[0].default_value = 0.62
        mix.inputs[7].default_value = (0.5, 0.49, 0.47, 1)
        nt.links.new(tex.outputs['Color'], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    else:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    _set(bsdf, Roughness=0.88, Specular_IOR_Level=0.25)
    return mat


def lamp(color):
    """Фонарь: тёплое свечение плафона."""
    mat = bpy.data.materials.new('lamp')
    nt, bsdf = _principled(mat)
    _set(bsdf, Base_Color=_rgba(color), Roughness=0.4, Emission_Color=(1.0, 0.9, 0.6, 1), Emission_Strength=3.0)
    return mat


def sign(mat_src):
    """Вывеска: текстура с названием объекта из GLB (canvas) + лёгкое свечение, чтобы читалась и в тени."""
    mat = bpy.data.materials.new('sign')
    nt, bsdf = _principled(mat)
    img = None
    if mat_src and mat_src.node_tree:
        for n in mat_src.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image:
                img = n.image
    if img is None:
        _set(bsdf, Base_Color=(0.8, 0.8, 0.8, 1), Roughness=0.5)
        return mat
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    uv = nt.nodes.new('ShaderNodeUVMap')
    nt.links.new(uv.outputs['UV'], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
    _set(bsdf, Roughness=0.5, Emission_Strength=0.35)
    return mat


def _lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def source_color(mat) -> tuple[float, float, float]:
    """Базовый цвет исходного материала из GLB, переведённый из sRGB в линейный.

    three r128 без управления цветом хранит hex-цвета «как есть» (0x586b4e → 0.35, 0.42, 0.31) и показывает их без гаммы,
    поэтому в экспорт они попадают в sRGB-кодировке, а Blender ждёт линейные значения.
    """
    if mat and mat.node_tree:
        for n in mat.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                c = n.inputs['Base Color'].default_value
                return (_lin(c[0]), _lin(c[1]), _lin(c[2]))
    return (0.2, 0.2, 0.2)


# имена движка → (набор, имя материала Blender, параметры); см. frontend-proto (env3d.js, sectional.js, underground3d.js)
PHOTO_BY_NAME = {
    'wall-stone': ('stone-blocks', 'wall-stone', {'tint': 0.35, 'size': (1.0, 1.0)}),   # столбы ограждения, бордюр
    'wall-cladding': ('cladding-grey', 'wall-cladding', {'tint': 0.3}),                  # КПП, технические объёмы
    'wall-panel': ('cladding-grey', 'wall-panel', {'tint': 0.3}),
    'roof-tile': ('roof-tiles', 'roof-tile', {'tint': 0.3}),                              # кровли малых объектов
    'metal-sheet': ('steel-corrugated', 'metal-sheet', {'tint': 0.3, 'size': (1.2, 0.6)}),  # створки ворот
    'rubber': ('rubber-play', 'rubber', {'tint': 0.75, 'gain': 1.0}),
    'wall-brick': ('brick-red', 'wall-brick', {'tint': 0.5}),                             # мангалы зоны барбекю
}


def _lum(c) -> float:
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def _is_sectional_roof(c) -> bool:
    """Кровля секционных корпусов (sectional.js: 0x555a60) — бетон; остальные 'roof' — прежние материалы."""
    return abs(c[0] - 0.091) < 0.01 and abs(c[2] - 0.117) < 0.01


def replace_all(tex_dir: Path, context_mode: str = 'clay') -> dict[str, int]:
    """Заменяет материалы всех мешей по имени; возвращает счётчик по классам."""
    tex_dir.mkdir(parents=True, exist_ok=True)
    cache: dict[tuple, bpy.types.Material] = {}
    stats: dict[str, int] = {}
    for obj in bpy.data.objects:
        if obj.type != 'MESH':
            continue
        for i, slot in enumerate(obj.material_slots):
            src = slot.material
            name = base_name(src.name) if src else ''
            col = source_color(src)
            key = (name, tuple(round(c, 3) for c in col))
            if name == 'car':
                key = ('car', stats.get('car', 0) % len(CAR_COLORS))
            if key not in cache:
                ph = PHOTO_BY_NAME.get(name)
                if ph and (m := photo(*ph[:2], color=col, **ph[2])):
                    cache[key] = m
                elif name == 'roof' and _is_sectional_roof(col) and (m := photo('concrete-rough', 'roof', col, 0.3, normal=False)):
                    cache[key] = m
                elif name == 'trim' and _lum(col) > 0.25 and (m := photo('concrete-smooth', 'trim', col, 0.25)):
                    cache[key] = m
                elif name in ('grass', 'lawn') and (m := photo('grass', 'lawn', col, 0.45, 0.75)):
                    cache[key] = m
                elif name == 'paving' and (m := paving(col, tex_dir, 'tiles-sand')):
                    cache[key] = m
                elif name == 'wall_env':
                    cache[key] = wall('concrete', tuple(0.55 * c + 0.45 * 0.6 for c in col), tex_dir, False)
                elif name == 'wall-massing':
                    cache[key] = massing_wall(src)
                elif name == 'roof-massing':
                    cache[key] = massing_roof()
                elif name == 'wall-ev':  # корпус зарядной стойки (env3d.js): белый глянцевый пластик
                    cache[key] = solid('wall-ev', col, 0.4, 0.15)
                elif name.startswith('wall-'):  # объекты района (общий модуль env3d.js): штукатурка, панели, акцент
                    cache[key] = wall('concrete', col, tex_dir, False)
                elif name == 'asphalt':
                    cache[key] = asphalt()
                elif name == 'grass':
                    cache[key] = grass('lawn', col)
                elif name == 'paving' or name.startswith('paving-'):  # плитка проезда (paving-fire) — как обычная плитка
                    cache[key] = paving(col, tex_dir)
                elif name == 'wood':
                    cache[key] = solid('wood', col, 0.7)
                elif name == 'metal':
                    cache[key] = solid('metal', col, 0.35, 0.8)
                elif name in ('rubber', 'track'):
                    cache[key] = solid(name, col, 0.95)
                elif name == 'line':
                    cache[key] = solid('roadmark', (0.75, 0.75, 0.72), 0.7)
                elif name == 'lamp':
                    cache[key] = lamp(col)
                elif name == 'sign':
                    cache[key] = sign(src)
                elif name == 'kenney-car':  # машины Kenney Car Kit — с цветами атласа
                    cache[key] = kenney(src, 'texture')
                elif name.startswith('wall_'):
                    cache[key] = wall(name[5:], col, tex_dir)
                elif name == 'window':
                    cache[key] = window()
                elif name == 'glass':
                    cache[key] = balcony_glass(col)
                elif name == 'shopglass':
                    cache[key] = shop_glass()
                elif name == 'frame':
                    cache[key] = frame(col)
                elif name == 'roof':
                    cache[key] = roof(col)
                elif name == 'interior':
                    cache[key] = solid('interior', (0.01, 0.014, 0.02), 0.6)
                elif name == 'car':
                    cache[key] = car_paint(key[1])
                elif name == 'door':
                    cache[key] = solid('door', col, 0.25, 0.6)
                elif name == 'trim':
                    cache[key] = solid('trim', col, 0.5, 0.15)
                elif name == 'ground':
                    cache[key] = grass('ground', col)
                elif name == 'lawn':
                    cache[key] = grass('lawn', col)
                elif name == 'path':
                    cache[key] = paving(col, tex_dir)
                elif name == 'road':
                    cache[key] = asphalt()
                elif name == 'roadmark':
                    cache[key] = solid('roadmark', (0.75, 0.75, 0.72), 0.7)
                elif name == 'trunk':
                    cache[key] = solid('trunk', col, 0.95)
                elif name == 'leaf':
                    cache[key] = solid('leaf', col, 0.85)
                elif name == 'kenney':
                    cache[key] = kenney(src, context_mode)
                else:
                    cache[key] = solid(name or 'misc', col, 0.6)
            stats[name or 'misc'] = stats.get(name or 'misc', 0) + 1
            obj.material_slots[i].material = cache[key]
    return stats
