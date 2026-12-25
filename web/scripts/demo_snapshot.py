#!/usr/bin/env python3
"""Снимок ответов API для сборки без сервера (VITE_DEMO=1, web/src/demo/server.ts) → web/demo/api.json.gz.

Запускать на чистом сервере с сидом showcase после изменений контракта или сидов:

    python3 web/scripts/demo_snapshot.py http://127.0.0.1:8002
"""
import gzip
import json
import pathlib
import sys
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8002').rstrip('/') + '/api/v1'
OUT = pathlib.Path(__file__).resolve().parents[1] / 'demo' / 'api.json.gz'


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=120) as r:
        return json.load(r)


def units(cid):
    out = []
    while True:
        page = get(f'/complexes/{cid}/units?limit=500&offset={len(out)}')
        out += page['items']
        if len(out) >= page['total'] or not page['items']:
            return out


cx = get('/complexes')
# порядок — как в прототипе: «Аврора», затем район Arena City
data = {
    'complexes': cx,
    'complex': {c['id']: get(f"/complexes/{c['id']}") for c in cx},
    'units': {c['id']: units(c['id']) for c in cx},
    'common': {p: get(p) for p in ('/env-catalog', '/finance', '/finishes', '/layouts', '/mortgage/programs')},
}
OUT.parent.mkdir(exist_ok=True)
raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
with open(OUT, 'wb') as f, gzip.GzipFile(fileobj=f, mode='wb', mtime=0, filename='') as z:
    z.write(raw)
print(f"{OUT}: ЖК {len(cx)}, помещений {sum(map(len, data['units'].values()))}, {len(raw) / 1e6:.1f} МБ → {OUT.stat().st_size / 1e3:.0f} КБ")
