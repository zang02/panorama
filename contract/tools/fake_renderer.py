#!/usr/bin/env python3
"""Заглушка сервиса рендера по contract/renderer-api.md (только стандартная библиотека).

Нужна, чтобы проверять бэкенды (оркестрацию задач рендера) без Blender: задачи выполняются за ~1–2 с,
кадры — цветные PNG, полигоны — прямоугольники для первых квартир ЖК.

    python3 contract/tools/fake_renderer.py --port 8090
"""
import argparse, json, struct, threading, time, uuid, zlib, datetime as dt
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

JOBS: dict[str, dict] = {}
LOCK = threading.Lock()
W, H, FRAMES = 320, 180, 4


def png(w: int, h: int, seed: int) -> bytes:
    """Простой PNG RGB с градиентом (без Pillow)."""
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            rows += bytes(((x * 255 // w + seed * 40) % 256, (y * 255 // h) % 256, (seed * 70) % 256))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(bytes(rows), 6)) + chunk(b'IEND', b'')


def run(job_id: str):
    j = JOBS[job_id]
    try:
        time.sleep(0.3)
        j['state'] = 'running'
        cx, files = j['body']['complex'], {}
        units = [u for u in cx.get('units', []) if u.get('category') == 'apartment'][:12] or cx.get('units', [])[:12]
        if j['body']['kind'] == 'frames':
            lst = []
            for i in range(FRAMES):
                img = f'frames/e0_az_{i * 90:03d}.png'
                files[img] = ('image/png', png(W, H, i))
                polys = {}
                for k, u in enumerate(units):
                    x0, y0 = 10 + (k % 6) * 50, 20 + (k // 6) * 60
                    polys[u['id']] = [[x0, y0], [x0 + 40, y0], [x0 + 40, y0 + 45], [x0, y0 + 45]]
                lst.append({'e': 0, 'i': i, 'az': i * 90.0, 'el': 26.0, 'img': img, 'units': polys})
                j['progress'] = round((i + 1) / (FRAMES + 1), 3)
                time.sleep(0.2)
            man = {'complexId': cx.get('id'), 'name': cx.get('name'), 'hash': j['body'].get('geometryHash'), 'w': W, 'h': H,
                   'frames': FRAMES, 'elevs': [26.0], 'unitsTotal': len(cx.get('units', [])),
                   'renderedAt': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
                   'stats': {'renderSeconds': 1.0, 'polygons': FRAMES * len(units), 'frameCount': FRAMES, 'engine': 'fake'},
                   'list': lst}
        else:
            pts = []
            for i, (pid, name) in enumerate((('entrance', 'У въезда'), ('courtyard', 'Двор'))):
                f = f'panos/{pid}.png'
                files[f] = ('image/png', png(256, 128, i + 3))
                pts.append({'id': pid, 'name': name, 'pos': [i * 20.0, 1.7, 20.0], 'file': f,
                            'links': ['courtyard' if pid == 'entrance' else 'entrance'], 'view': {'yaw': 0, 'pitch': 0},
                            'markers': [{'unitId': u['id'], 'yaw': 0.1 * k, 'pitch': 0.05} for k, u in enumerate(units[:4])]})
            man = {'complexId': cx.get('id'), 'name': cx.get('name'), 'hash': j['body'].get('geometryHash'),
                   'start': 'entrance', 'points': pts}
        files = {'manifest.json': ('application/json', json.dumps(man, ensure_ascii=False).encode()), **files}
        j.update(files=files, state='done', progress=1.0)
    except Exception as e:  # pragma: no cover
        j.update(state='failed', error=f'{type(e).__name__}: {e}')


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, obj=None):
        body = b'' if obj is None else json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        if obj is not None:
            self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass

    def _public(self, j):
        return {'id': j['id'], 'state': j['state'], 'progress': j['progress'], 'error': j['error'],
                'files': list(j['files']) if j['state'] == 'done' else []}

    def do_GET(self):
        p = self.path.split('?')[0].strip('/').split('/')
        if p == ['health']:
            busy = any(j['state'] == 'running' for j in JOBS.values())
            return self._json(200, {'ok': True, 'engine': 'fake', 'busy': busy,
                                    'queued': sum(j['state'] == 'queued' for j in JOBS.values())})
        if len(p) >= 2 and p[0] == 'jobs' and p[1] in JOBS:
            j = JOBS[p[1]]
            if len(p) == 2:
                return self._json(200, self._public(j))
            if len(p) >= 4 and p[2] == 'files':
                f = j['files'].get('/'.join(p[3:]))
                if f:
                    self.send_response(200)
                    self.send_header('Content-Type', f[0])
                    self.send_header('Content-Length', str(len(f[1])))
                    self.end_headers()
                    return self.wfile.write(f[1])
        return self._json(404, {'code': 'not_found', 'message': 'Не найдено'})

    def do_POST(self):
        if self.path.rstrip('/') != '/jobs':
            return self._json(404, {'code': 'not_found', 'message': 'Не найдено'})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
            assert body.get('kind') in ('frames', 'panos') and body.get('quality', 'preview') in ('preview', 'final')
            assert isinstance(body.get('complex'), dict)
        except Exception:
            return self._json(422, {'code': 'validation', 'message': 'Неверное тело задачи'})
        jid = 'rj_' + uuid.uuid4().hex[:10]
        with LOCK:
            JOBS[jid] = {'id': jid, 'state': 'queued', 'progress': 0, 'error': None, 'files': {}, 'body': body}
        threading.Thread(target=run, args=(jid,), daemon=True).start()
        return self._json(202, {'id': jid, 'state': 'queued', 'progress': 0})

    def do_DELETE(self):
        p = self.path.strip('/').split('/')
        if len(p) == 2 and p[0] == 'jobs' and JOBS.pop(p[1], None):
            return self._json(204)
        return self._json(404, {'code': 'not_found', 'message': 'Не найдено'})


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8090)
    ap.add_argument('--host', default='127.0.0.1')
    a = ap.parse_args()
    print(f'fake renderer on {a.host}:{a.port}', flush=True)
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()
