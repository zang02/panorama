"""Экспорт сцены ЖК движком прототипа (frontend-proto/render/export.html) через Playwright и Chrome.

Результат: scene.glb, cameras.json и «сырой» манифест (кадры с полигонами квартир / точки панорам с маркерами).
Полигоны считаются здесь, в той же сцене и теми же камерами, что потом строит Blender.
"""
from __future__ import annotations

import base64
import functools
import http.server
import json
import os
import shutil
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

from presets import PRESETS

REPO_ROOT = Path(os.environ.get('REPO_ROOT') or Path(__file__).resolve().parents[2])
CHROME_ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
               '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-background-networking', '--disable-sync', '--no-first-run']


class _Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # тишина в логах сервиса
        pass

    def translate_path(self, path):  # только frontend-proto и assets/models
        p = super().translate_path(path)
        rel = Path(p).relative_to(REPO_ROOT) if Path(p).is_relative_to(REPO_ROOT) else None
        if rel is None or rel.parts[:1] not in (('frontend-proto',), ('assets',)):
            return str(REPO_ROOT / '__forbidden__')
        return p


def _static_server() -> http.server.ThreadingHTTPServer:
    port = int(os.environ.get('RENDER_STATIC_PORT', '0'))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(_Static, directory=str(REPO_ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def _chrome() -> str | None:
    for c in (os.environ.get('CHROME_BIN'), '/usr/bin/google-chrome', shutil.which('chromium'), shutil.which('google-chrome')):
        if c and Path(c).exists():
            return c
    return None


def export_scene(complex_: dict, kind: str, quality: str, out: Path, progress=lambda f, m='': None) -> dict:
    """Строит сцену и пишет out/scene.glb и out/cameras.json. Возвращает {'raw': …, 'info': …}.

    raw для frames: {list, cameras, radius}; для panos: {points, cameras, start}.
    """
    pr = PRESETS[quality]
    out.mkdir(parents=True, exist_ok=True)
    srv = _static_server()
    try:
        with sync_playwright() as p:
            exe = _chrome()
            browser = p.chromium.launch(executable_path=exe, args=CHROME_ARGS) if exe else p.chromium.launch(args=CHROME_ARGS)
            try:
                page = browser.new_page(viewport={'width': pr.w, 'height': pr.h}, device_scale_factor=1)
                errors: list[str] = []
                page.on('pageerror', lambda e: errors.append(str(e)[:300]))
                page.goto(f'http://127.0.0.1:{srv.server_address[1]}/frontend-proto/render/export.html')
                page.wait_for_function('window.__X', timeout=30000)
                info = page.evaluate('([c,o])=>window.__X.setup(c,o)', [complex_, {'w': pr.w, 'h': pr.h}])
                progress(0.3, 'сцена построена')
                if kind == 'frames':
                    raw = page.evaluate('o=>window.__X.frames(o)', {'frames': pr.frames, 'elevs': list(pr.elevs)})
                else:
                    raw = page.evaluate('o=>window.__X.panos(o)', {'maxPoints': pr.pano_points})
                progress(0.7, 'полигоны посчитаны')
                glb = base64.b64decode(page.evaluate('()=>window.__X.glb()'))
                (out / 'scene.glb').write_bytes(glb)
                (out / 'cameras.json').write_text(json.dumps(
                    {'kind': kind, 'w': pr.w, 'h': pr.h, 'cameras': raw['cameras']}, ensure_ascii=False), encoding='utf8')
                progress(1.0, 'GLB записан')
                if errors:
                    info['pageErrors'] = errors[:5]
            finally:
                browser.close()
    finally:
        srv.shutdown()
    info['glbBytes'] = (out / 'scene.glb').stat().st_size
    return {'raw': raw, 'info': info}
