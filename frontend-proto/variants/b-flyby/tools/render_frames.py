#!/usr/bin/env python3
"""Генератор кадров облёта для варианта B.
Запуск:  python3 tools/render_frames.py [--project export.json] [--complex ID] [--frames 36] [--elevs 26,12]
Нужно:   pip install playwright, Chrome/Chromium (/usr/bin/google-chrome), локальный three@0.128 (npm i three@0.128.0)
Результат: frames/<complexId>/e{E}_az_{NN}.jpg, polygons/<complexId>.json, polygons/index.json, data/project.json
"""
import argparse, base64, functools, http.server, json, os, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent.parent          # variants/b-flyby
ROOT = HERE.parent.parent                              # zhk/
ap = argparse.ArgumentParser()
ap.add_argument('--project', help='JSON проекта (экспорт из админки или localStorage zhk_city_v3). Без него — демо-проект')
ap.add_argument('--complex', help='id ЖК (по умолчанию активный)')
ap.add_argument('--frames', type=int, default=36, help='кадров по азимуту')
ap.add_argument('--elevs', default='26', help='углы возвышения камеры, через запятую (26 или 26,10)')
ap.add_argument('--quality', type=float, default=0.8)
ap.add_argument('--min-vis', type=float, default=0.25, help='мин. доля видимой поверхности для полигона')
ap.add_argument('--chrome', default='/usr/bin/google-chrome')
ap.add_argument('--three-dir', default=os.environ.get('THREE_DIR', '/home/claude/t/node_modules/three'),
                help='локальная папка three@0.128 (иначе берётся CDN)')
a = ap.parse_args()

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *x): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=str(ROOT)))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

t_all = time.time()
elevs = [float(x) for x in a.elevs.split(',')]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=a.chrome, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
                          '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    nm = Path(a.three_dir)
    def route(r):
        u = r.request.url
        if nm.exists() and 'three.min.js' in u: return r.fulfill(path=str(nm / 'build/three.min.js'), content_type='application/javascript')
        if nm.exists() and 'OrbitControls' in u: return r.fulfill(path=str(nm / 'examples/js/controls/OrbitControls.js'), content_type='application/javascript')
        if '127.0.0.1' in u: return r.continue_()
        if nm.exists(): return r.fulfill(status=200, body='', content_type='text/css' if u.endswith('css') else 'application/javascript')
        return r.continue_()
    pg.route('**/*', route)
    if a.project:
        pg.add_init_script('window.__PROJECT=' + Path(a.project).read_text(encoding='utf8') + ';')
    q = f'?complex={a.complex}' if a.complex else ''
    pg.goto(f'http://127.0.0.1:{port}/variants/b-flyby/render.html{q}')
    pg.wait_for_function('window.__B', timeout=20000)
    pg.evaluate('window.__B.ready')
    info = pg.evaluate('window.__B.info')
    cid = info['complexId']
    outdir = HERE / 'frames' / cid
    outdir.mkdir(parents=True, exist_ok=True)
    for f in outdir.glob('*.jpg'): f.unlink()
    frames, total_bytes, polys = [], 0, 0
    t_render = time.time()
    for ei, el in enumerate(elevs):
        for i in range(a.frames):
            az = i * 360 / a.frames
            r = pg.evaluate('([e,z,m,q])=>window.__B.render(e,z,m,q)', [el, az, a.min_vis, a.quality])
            data = base64.b64decode(r['img'].split(',', 1)[1])
            name = f'e{ei}_az_{i:02d}.jpg'
            (outdir / name).write_bytes(data)
            total_bytes += len(data); polys += len(r['units'])
            frames.append({'e': ei, 'i': i, 'az': round(az, 2), 'el': el, 'img': f'frames/{cid}/{name}', 'units': r['units'], 'v': r['v']})
    render_s = time.time() - t_render
    b.close()

manifest = {'complexId': cid, 'name': info['name'], 'hash': info['hash'], 'w': info['W'], 'h': info['H'],
            'frames': a.frames, 'elevs': elevs, 'unitsTotal': info['units'], 'renderedAt': time.strftime('%Y-%m-%dT%H:%M:%S'),
            'stats': {'bytes': total_bytes, 'renderSeconds': round(render_s, 1), 'polygons': polys, 'frameCount': len(frames)},
            'list': frames}
(HERE / 'polygons').mkdir(exist_ok=True)
(HERE / 'polygons' / f'{cid}.json').write_text(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
idxp = HERE / 'polygons' / 'index.json'
idx = json.loads(idxp.read_text(encoding='utf8')) if idxp.exists() else []
idx = [x for x in idx if x['id'] != cid] + [{'id': cid, 'name': info['name'], 'hash': info['hash'], 'renderedAt': manifest['renderedAt']}]
idxp.write_text(json.dumps(idx, ensure_ascii=False), encoding='utf8')
(HERE / 'data').mkdir(exist_ok=True)
(HERE / 'data' / 'project.json').write_text(json.dumps(info['project'], ensure_ascii=False), encoding='utf8')
print(json.dumps({'complexId': cid, 'frames': len(frames), 'MB': round(total_bytes / 1e6, 2), 'render_s': round(render_s, 1),
                  'total_s': round(time.time() - t_all, 1), 'avg_polys_per_frame': round(polys / len(frames), 1),
                  'units': info['units'], 'errors': errs[:5]}, ensure_ascii=False))
