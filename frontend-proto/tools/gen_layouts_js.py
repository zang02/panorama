#!/usr/bin/env python3
"""Собирает js/buildings/layouts-data.js из contract/layouts.json (каталог секционных шаблонов для демо-режима прототипа)."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parents[2]
cat = json.loads((root / 'contract' / 'layouts.json').read_text(encoding='utf-8'))
body = json.dumps({l['id']: l for l in cat['layouts']}, ensure_ascii=False, separators=(',', ':'))
out = root / 'frontend-proto' / 'js' / 'buildings' / 'layouts-data.js'
out.write_text("/* buildings/layouts-data.js — каталог секционных шаблонов (копия contract/layouts.json; генерация: tools/gen_layouts_js.py).\n"
               "   Нужен демо-режиму без API: геометрию корпуса считает APP.geometryOf так же, как contract/tools/layouts.py. */\n"
               "(function(){'use strict';const APP=window.APP=window.APP||{};APP.LAYOUTS=" + body + ";APP.LIQUIDITY=" + json.dumps(cat["liquidity"], ensure_ascii=False) + ";})();\n", encoding='utf-8')
print('written', out, out.stat().st_size)
