#!/usr/bin/env python3
"""Собирает js/core/demo-data.js из data/demo-project.json: демо-проект «Аврора» (схема контракта 1.6: sections[].floorY, Unit.ceiling) для режима без API
(страница открыта файлом или артефактом, где нельзя сделать fetch). Запускать после обновления data/demo-project.json (копия contract/seed/demo-project.json). Витрина из пяти ЖК — contract/seed/showcase.json — в демо-режим не входит: её отдаёт бэкенд."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parents[1]
data = json.loads((root / 'data' / 'demo-project.json').read_text(encoding='utf-8'))
out = root / 'js' / 'core' / 'demo-data.js'
out.write_text("/* core/demo-data.js — демо-проект для режима без API (копия data/demo-project.json; генерация: tools/gen_demo_js.py) */\n"
               "window.APP=window.APP||{};window.APP.DEMO_PROJECT=" + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ";\n", encoding='utf-8')
print(out, out.stat().st_size)
