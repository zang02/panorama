#!/usr/bin/env python3
"""Собирает js/core/demo-data.js и data/showcase.json из contract/seed/showcase.json: витрина из пяти ЖК (Аврора и район Arena City)
для режима без API (страница открыта файлом или артефактом, где нельзя сделать fetch). Аврора — первая и открывается по умолчанию.
Контракт 1.9: в demo-data.js встраивается и каталог способов покупки и ипотеки (contract/finance-programs.json → APP.DEMO_FINANCE),
копии каталога и контрольных расчётов лежат в data/ (finance-programs.json, finance-fixtures.json).
Запускать после обновления contract/seed/showcase.json или contract/finance-programs.json. data/demo-project.json (одна Аврора) остаётся для тестов."""
import json, pathlib, shutil
root = pathlib.Path(__file__).resolve().parents[1]
contract = root.parent / 'contract'
src = contract / 'seed' / 'showcase.json'
shutil.copyfile(src, root / 'data' / 'showcase.json')
shutil.copyfile(contract / 'seed' / 'demo-project.json', root / 'data' / 'demo-project.json')
for name in ('finance-programs.json', 'finance-fixtures.json'):
    shutil.copyfile(contract / name, root / 'data' / name)
data = json.loads(src.read_text(encoding='utf-8'))
fin = json.loads((contract / 'finance-programs.json').read_text(encoding='utf-8'))
out = root / 'js' / 'core' / 'demo-data.js'
dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
out.write_text("/* core/demo-data.js — витрина для режима без API (копия contract/seed/showcase.json и contract/finance-programs.json; генерация: tools/gen_demo_js.py) */\n"
               "window.APP=window.APP||{};window.APP.DEMO_PROJECT=" + dump(data) + ";\n"
               "window.APP.DEMO_FINANCE=" + dump(fin) + ";\n"
               "window.APP.DEMO_FINISHES=" + dump(json.loads((contract / 'finishes.json').read_text(encoding='utf-8'))) + ";\n", encoding='utf-8')
print(out, out.stat().st_size)
