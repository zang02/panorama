"""assets/interior (CC0: ambientCG, Kenney) -> frontend-proto/js/shared/interior-assets.js.

Всё встраивается в один скрипт: страница, открытая файлом (без сервера), не может загрузить текстуры и модели отдельно.
Модель: части по материалам, координаты int16 в габарите [0..1] (x, z — по центру, y — от пола), нормали int8, индексы uint16.
Запуск: python3 frontend-proto/tools/gen_interior_assets.py
"""
import base64, io, json, pathlib, struct
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/interior'
OUT = ROOT / 'frontend-proto/js/shared/interior-assets.js'
b64 = lambda b: base64.b64encode(b).decode()


def texture(path, size, q):
    im = Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS)
    lin = (np.asarray(im, dtype=np.float32) / 255) ** 2.2
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=q, optimize=True)
    return {'avg': [round(float(v), 4) for v in lin.mean((0, 1))], 'src': 'data:image/jpeg;base64,' + b64(buf.getvalue())}


CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def model(path):
    raw = path.read_bytes(); n = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + n]); bin_ = raw[28 + n:]

    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; c = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        t = np.dtype(CT[a['componentType']]); off = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or t.itemsize * c
        return np.stack([np.frombuffer(bin_, t, c, off + k * st) for k in range(a['count'])]).reshape(-1, c)

    def mat(nd):
        if 'matrix' in nd: return np.array(nd['matrix'], float).reshape(4, 4).T
        x, y, z, w = nd.get('rotation', [0, 0, 0, 1]); m = np.eye(4)
        m[:3, :3] = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]) * np.array(nd.get('scale', [1, 1, 1]))
        m[:3, 3] = nd.get('translation', [0, 0, 0]); return m
    parts = {}

    def walk(i, M):
        nd = j['nodes'][i]; M = M @ mat(nd)
        if 'mesh' in nd:
            N = np.linalg.inv(M[:3, :3]).T
            for pr in j['meshes'][nd['mesh']]['primitives']:
                P = acc(pr['attributes']['POSITION']) @ M[:3, :3].T + M[:3, 3]
                No = acc(pr['attributes']['NORMAL']) @ N.T; No /= np.linalg.norm(No, axis=1, keepdims=True) + 1e-9
                ix = acc(pr['indices']).ravel() if 'indices' in pr else np.arange(len(P))
                if np.linalg.det(M[:3, :3]) < 0: ix = ix.reshape(-1, 3)[:, ::-1].ravel()
                parts.setdefault(j['materials'][pr['material']]['name'], []).append((P, No, ix))
        for c in nd.get('children', []): walk(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    allp = np.concatenate([p[0] for ps in parts.values() for p in ps]); lo, hi = allp.min(0), allp.max(0)
    out = []
    for name, ps in parts.items():
        P = np.concatenate([p[0] for p in ps]); No = np.concatenate([p[1] for p in ps]); base = 0; ix = []
        for p in ps: ix.append(p[2].astype(np.int64) + base); base += len(p[0])
        q = np.round((P - lo) / (hi - lo) * 32767).astype('<i2')
        out.append([name, b64(q.tobytes()), b64(np.round(No * 127).astype('i1').tobytes()), b64(np.concatenate(ix).astype('<u2').tobytes())])
    return {'size': [round(float(v), 4) for v in hi - lo], 'parts': out}


data = {'textures': {
    'laminate': texture(SRC / 'textures/woodfloor051.jpg', 1024, 80), 'plaster': texture(SRC / 'textures/plaster001.jpg', 512, 80),
    'tiles': texture(SRC / 'textures/tiles002.jpg', 512, 82), 'concrete': texture(ROOT / 'assets/textures/concrete-smooth/color.jpg', 512, 78),
    # террасы: те же наборы, что в сцене; встроены, чтобы работать и при открытии файлом
    **{k: texture(ROOT / f'assets/textures/{k}/color.jpg', 512, 76) for k in ('garden-grass', 'terrace-wood', 'paving-cobble', 'hedge-leaves')}},
    'models': {p.stem: model(p) for p in sorted((SRC / 'furniture').glob('*.glb'))}}
OUT.write_text('/* Создан tools/gen_interior_assets.py из assets/interior — не править вручную. CC0: ambientCG, Kenney Furniture Kit. */\n'
               "(function(r){'use strict';(r.ZHK3D=r.ZHK3D||{}).interiorAssets=" + json.dumps(data, separators=(',', ':')) + ";})(typeof globalThis!=='undefined'?globalThis:this);\n", encoding='utf8')
print(OUT.name, OUT.stat().st_size // 1024, 'КБ', {k: v['size'] for k, v in data['models'].items()})
