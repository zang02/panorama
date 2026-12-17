"""Рендер ЖК из JSON-файла в папку — для отладки и CI.

    python cli.py demo.json out/ --kind frames --quality preview [--complex ID] [--samples 8] [--size 320x180]

JSON — файл проекта прототипа (v=3, {"complexes": […]}) либо один ЖК {"id","name","buildings","units","env"}.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from pipeline import run_job


def geometry_hash(cx: dict) -> str:
    import hashlib
    keys = [[b.get('id'), b.get('kind'), b.get('frame'), b.get('material'), b.get('color'), b.get('floors'), b.get('perFloor'),
             b.get('x'), b.get('z'), b.get('rot'), b.get('ptype'), b.get('model'), b.get('layout'), b.get('sections'), b.get('sectionFloors')] for b in cx['buildings']]
    env = [[e.get('id'), e.get('type'), e.get('x'), e.get('z'), e.get('rot'), e.get('model')] for e in cx.get('env', [])]
    return hashlib.sha1(json.dumps([keys, env], default=str).encode()).hexdigest()[:16]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('project')
    ap.add_argument('out')
    ap.add_argument('--kind', default='frames', choices=['frames', 'panos'])
    ap.add_argument('--quality', default='preview', choices=['preview', 'final'])
    ap.add_argument('--complex', help='id ЖК, если в файле их несколько')
    ap.add_argument('--sun-date', help='дата съёмки YYYY-MM-DD (режим «Солнце»; по умолчанию 21 марта)')
    ap.add_argument('--sun-time', help='местное время съёмки HH:MM (по умолчанию 12:00)')
    ap.add_argument('--samples', type=int, help='переопределить число сэмплов (для отладки)')
    ap.add_argument('--size', help='переопределить размер кадра WxH (для отладки; полигоны считаются по пресету!)')
    ap.add_argument('--only', help='рендерить только кадры с этими именами через запятую, напр. e0_az_000 (отладка)')
    ap.add_argument('--context', choices=['clay', 'texture'], help='вид городского контекста (по умолчанию clay)')
    a = ap.parse_args()
    data = json.loads(Path(a.project).read_text(encoding='utf8'))
    cx = data if 'buildings' in data else next(c for c in data['complexes'] if not a.complex or c['id'] == a.complex)
    extra = (['--samples', str(a.samples)] if a.samples else []) + (['--size', a.size] if a.size else []) + \
        (['--only', a.only] if a.only else []) + (['--context', a.context] if a.context else [])
    body = {'kind': a.kind, 'quality': a.quality, 'geometryHash': geometry_hash(cx), 'complex': cx}
    if a.sun_date or a.sun_time:
        body['sun'] = {'date': a.sun_date or '%d-03-21' % __import__('datetime').date.today().year, 'time': a.sun_time or '12:00'}
    m = run_job(body, Path(a.out), lambda f, msg='': print(f'{f * 100:5.1f}%  {msg}', flush=True), extra)
    print(json.dumps(m['stats'], ensure_ascii=False))


if __name__ == '__main__':
    main()
