#!/usr/bin/env python3
"""js/shared/car-assets.js — машины Kenney Car Kit (CC0) встроенными данными: витрина, открытая из файла (file://), не может загрузить GLB.
Кузов — как в GLB, цвет вершины взят из палитры colormap.png, колёса заменены цилиндрами (вместо 332 граней — 40). Габариты — реальные, по catalog.json;
нос в +Z, колёса на y = 0. Те же данные рисуют машины в движении (js/shared/traffic.js). Запуск: python3 frontend-proto/tools/gen_car_assets.py"""
import base64
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
KIT = ROOT / 'assets/models/kenney-car-kit'
OUT = ROOT / 'frontend-proto/js/shared/car-assets.js'
MODELS = ['sedan', 'sedan-sports', 'hatchback-sports', 'suv', 'suv-luxury', 'taxi', 'van', 'delivery', 'ambulance', 'police']
CT = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def glb(path):
    d = path.read_bytes()
    n = struct.unpack('<I', d[12:16])[0]
    return json.loads(d[20:20 + n]), d[28 + n:]


def acc(j, blob, i):
    a = j['accessors'][i]
    v = j['bufferViews'][a['bufferView']]
    t, c = np.dtype('<' + CT[a['componentType']]), NC[a['type']]
    off, st = v.get('byteOffset', 0) + a.get('byteOffset', 0), v.get('byteStride') or t.itemsize * c
    return np.stack([np.frombuffer(blob, t, c, off + k * st) for k in range(a['count'])])


def model(name, info, px):
    j, blob = glb(KIT / info['file'])
    h, w = px.shape[:2]
    P, N, C, I = [], [], [], []
    wheels = []
    for nd in j['nodes']:
        if 'mesh' not in nd:
            continue
        t = np.array(nd.get('translation', [0, 0, 0]), float)
        for p in j['meshes'][nd['mesh']]['primitives']:
            a = p['attributes']
            v = acc(j, blob, a['POSITION']).astype(float) + t
            if nd['name'].startswith('wheel'):
                wheels.append((v.min(0), v.max(0)))
                continue
            uv = acc(j, blob, a['TEXCOORD_0']).astype(float)
            col = px[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1), :3]
            I.append(acc(j, blob, p['indices'])[:, 0].astype(int) + sum(len(x) for x in P))
            P.append(v), N.append(acc(j, blob, a['NORMAL']).astype(float)), C.append(col)
    seg = 10
    for lo, hi in wheels:                                             # цилиндр вдоль x: обод и два диска
        c, r = (lo + hi) / 2, (hi[1] - lo[1]) / 2
        for sx, col in ((0, (38, 40, 46)), (-1, (120, 126, 136)), (1, (120, 126, 136))):
            b = sum(len(x) for x in P)
            if sx == 0:
                v, n, idx = [], [], []
                for k in range(seg):
                    q = 2 * math.pi * k / seg
                    for x in (lo[0], hi[0]):
                        v.append([x, c[1] + r * math.sin(q), c[2] + r * math.cos(q)]), n.append([0, math.sin(q), math.cos(q)])
                    a0, a1 = 2 * k, 2 * ((k + 1) % seg)
                    idx += [a0, a1, a0 + 1, a0 + 1, a1, a1 + 1]
            else:
                x = lo[0] if sx < 0 else hi[0]
                v = [[x, c[1] + r * .98 * math.sin(2 * math.pi * k / seg), c[2] + r * .98 * math.cos(2 * math.pi * k / seg)] for k in range(seg)]
                n = [[sx, 0, 0]] * seg
                idx = [y for k in range(1, seg - 1) for y in ((0, k, k + 1) if sx < 0 else (0, k + 1, k))]
            P.append(np.array(v)), N.append(np.array(n, float)), C.append(np.array([col] * len(v))), I.append(np.array(idx) + b)
    P, N, C, I = np.concatenate(P), np.concatenate(N), np.concatenate(C), np.concatenate(I)
    s = np.array(info['scale'])
    P = P * s
    lo, hi = P.min(0), P.max(0)
    P -= [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
    N = N / s
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    pal = sorted({tuple(int(z) for z in x) for x in C})
    assert len(pal) < 256 and len(P) < 65536, (name, len(pal))
    ix = {c: i for i, c in enumerate(pal)}
    ci = np.array([ix[tuple(int(z) for z in x)] for x in C], 'u1')
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()  # noqa: E731
    r = info['real']
    return {'w': r['w'], 'h': r['h'], 'l': r['l'], 'p': b64(np.round(P * 1000).astype('<i2')), 'n': b64(np.round(N * 127).astype('i1')),
            'c': b64(ci), 'pal': ['%02x%02x%02x' % c for c in pal], 'i': b64(I.astype('<u2'))}, len(I) // 3


def main():
    cat = json.loads((KIT / 'catalog.json').read_text(encoding='utf8'))
    px = np.array(Image.open(KIT / 'Textures/colormap.png').convert('RGB'))
    out = {}
    for m in MODELS:
        out[m], n = model(m, cat['models'][m], px)
        print(m, n, 'граней')
    small = {'set': cat['set'], 'use': cat['use'], 'models': {m: {'real': cat['models'][m]['real'], 'kind': cat['models'][m]['kind']} for m in cat['models']}}
    js = f'''/* shared/car-assets.js — СГЕНЕРИРОВАНО tools/gen_car_assets.py. Машины Kenney Car Kit (CC0, assets/models/kenney-car-kit) встроенными данными. */
(function(root){{
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{{}};
const CATALOG={json.dumps(small, ensure_ascii=False, separators=(',', ':'))};
const M={json.dumps(out, separators=(',', ':'))};
const bytes=s=>{{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a;}};
const cache=new Map();
/** Геометрия машины (нос в +Z, колёса на y = 0, метры) с цветами вершин; одна на модель. Неизвестная модель — седан. */
function geometry(T,name){{
  if(!M[name])name='sedan';const k=T.REVISION+name;if(cache.has(k))return cache.get(k);
  const m=M[name],p=new Int16Array(bytes(m.p).buffer),n=new Int8Array(bytes(m.n).buffer),ci=bytes(m.c),P=new Float32Array(p.length),N=new Float32Array(n.length),C=new Float32Array(p.length);
  const pal=m.pal.map(h=>new T.Color(parseInt(h,16)));
  for(let i=0;i<p.length;i++){{P[i]=p[i]/1000;N[i]=n[i]/127;}}
  for(let i=0;i<ci.length;i++){{const c=pal[ci[i]];C[i*3]=c.r;C[i*3+1]=c.g;C[i*3+2]=c.b;}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('color',new T.BufferAttribute(C,3));
  g.setIndex(new T.BufferAttribute(new Uint16Array(bytes(m.i).buffer),1));cache.set(k,g);return g;}}
const mats=new Map();
function material(T){{if(!mats.has(T.REVISION)){{const m=new T.MeshStandardMaterial({{color:0xffffff,vertexColors:true,roughness:0.55,metalness:0.1}});m.name='kenney-car';mats.set(T.REVISION,m);}}return mats.get(T.REVISION);}}
Z.carAssets={{catalog:CATALOG,has:n=>!!M[n],models:Object.keys(M),geometry,material,size:n=>{{const m=M[n]||M.sedan;return{{w:m.w,h:m.h,l:m.l}};}}}};
}})(typeof globalThis!=='undefined'?globalThis:this);
'''
    OUT.write_text(js, encoding='utf8')
    print(OUT.name, len(js) // 1024, 'КБ')


main()
