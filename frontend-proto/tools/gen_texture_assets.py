#!/usr/bin/env python3
"""js/shared/texture-assets.js — фото-текстуры (assets/textures, CC0) в уменьшенном виде встроенными данными: страница, открытая из файла (file://),
не может отдать картинку с диска в WebGL. index.html подключает файл только при file://. Запуск: python3 frontend-proto/tools/gen_texture_assets.py"""
import base64
import io
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / 'assets/textures', ROOT / 'frontend-proto/js/shared/texture-assets.js'
out = {}
for d in sorted(p for p in SRC.iterdir() if (p / 'color.jpg').exists()):
    im = Image.open(d / 'color.jpg').convert('RGB')
    im = im.resize((512, max(1, round(512 * im.height / im.width))), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=68)
    out[d.name] = {'src': 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()}
OUT.write_text('/* shared/texture-assets.js — СГЕНЕРИРОВАНО tools/gen_texture_assets.py: фото-текстуры 512 px (CC0) для страницы, открытой из файла. */\n'
               '(function(r){const Z=r.ZHK3D=r.ZHK3D||{};Z.texAssets=' + json.dumps(out, separators=(',', ':')) + ";})(typeof globalThis!=='undefined'?globalThis:this);\n", encoding='utf8')
print(len(out), OUT.stat().st_size // 1024, 'КБ')
