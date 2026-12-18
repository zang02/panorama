#!/usr/bin/env python3
"""Собирает js/core/demo-data.js и data/showcase.json из contract/seed/showcase.json: витрина из пяти ЖК (Аврора и район Arena City)
для режима без API (страница открыта файлом или артефактом, где нельзя сделать fetch). Аврора — первая и открывается по умолчанию.
Запускать после обновления contract/seed/showcase.json. data/demo-project.json (одна Аврора) остаётся для тестов."""
import json, pathlib, shutil
root = pathlib.Path(__file__).resolve().parents[1]
src = root.parent / 'contract' / 'seed' / 'showcase.json'
shutil.copyfile(src, root / 'data' / 'showcase.json')
data = json.loads(src.read_text(encoding='utf-8'))
out = root / 'js' / 'core' / 'demo-data.js'
out.write_text("/* core/demo-data.js — витрина для режима без API (копия contract/seed/showcase.json; генерация: tools/gen_demo_js.py) */\n"
               "window.APP=window.APP||{};window.APP.DEMO_PROJECT=" + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ";\n", encoding='utf-8')
print(out, out.stat().st_size)
