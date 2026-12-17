"""Конвейер задачи рендера: экспорт сцены (Chrome) → рендер (Blender в отдельном процессе) → manifest.json.

Blender запускается подпроцессом (`python blender_render.py …`), чтобы падение или зависание рендера не роняло сервис,
а прогресс шёл строками PROGRESS в stdout.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Callable

from export_scene import export_scene
from sunpos import sun_for
from presets import PRESETS

HERE = Path(__file__).resolve().parent
ENGINE = 'blender 5.3.1 cycles'
DEFAULT_SUN = ('%d-03-21' % dt.date.today().year, '12:00')  # съёмка вне режима «Солнце»: 21 марта, 12:00 местного


class Cancel:
    """Отмена задачи: останавливает подпроцесс Blender."""

    def __init__(self) -> None:
        self.stopped = False
        self.proc: subprocess.Popen | None = None

    def stop(self) -> None:
        self.stopped = True
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()


def _render_subprocess(out: Path, quality: str, progress: Callable[[float, str], None], extra: list[str],
                       cancel: Cancel | None = None) -> dict:
    if os.environ.get('RENDER_SAMPLES') and '--samples' not in extra:  # отладка и CI: меньше сэмплов
        extra = [*extra, '--samples', os.environ['RENDER_SAMPLES']]
    if cancel and cancel.stopped:
        raise RuntimeError('Задача отменена')
    cmd = ['nice', '-n', '10', sys.executable, str(HERE / 'blender_render.py'), str(out), quality, *extra]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=HERE)
    if cancel:
        cancel.proc = proc
    result: dict = {}
    tail: list[str] = []
    for line in proc.stdout:  # type: ignore[union-attr]
        if line.startswith('PROGRESS '):
            progress(float(line.split()[1]), line.split(' ', 2)[2].strip())
        elif line.startswith('RESULT '):
            result = json.loads(line[7:])
        else:
            tail = (tail + [line.rstrip()])[-15:]
    if proc.wait() != 0 or not result:
        if cancel and cancel.stopped:
            raise RuntimeError('Задача отменена')
        raise RuntimeError('Blender завершился с ошибкой: ' + ' | '.join(tail[-6:]))
    return result


def run_job(body: dict, out: Path, progress: Callable[[float, str], None] = lambda f, m='': None,
            render_extra: list[str] | None = None, cancel: Cancel | None = None) -> dict:
    """Выполняет задачу {kind, quality, geometryHash, complex}; пишет файлы в out, возвращает манифест."""
    kind, quality, cx = body['kind'], body['quality'], body['complex']
    pr = PRESETS[quality]
    t0 = time.time()
    exp = export_scene(cx, kind, quality, out, lambda f, m='': progress(0.12 * f, m))
    raw = exp['raw']
    sun = body.get('sun') or {}
    sj = sun_for(cx.get('geo'), sun.get('date') or DEFAULT_SUN[0], sun.get('time') or DEFAULT_SUN[1])
    (out / 'sun.json').write_text(json.dumps(sj), encoding='utf8')  # читает blender_render: солнце-лампа и небо
    res = _render_subprocess(out, quality, lambda f, m='': progress(0.12 + 0.86 * f, m), render_extra or [], cancel)
    seconds = round(time.time() - t0, 1)
    now = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    if kind == 'frames':
        polygons = sum(len(f['units']) for f in raw['list'])
        manifest = {
            'complexId': cx.get('id', ''), 'name': cx.get('name', ''), 'hash': body['geometryHash'],
            'w': pr.w, 'h': pr.h, 'frames': pr.frames, 'elevs': list(pr.elevs), 'unitsTotal': len(cx['units']),
            'renderedAt': now,
            'sun': {'date': sj['date'], 'time': sj['time'], 'azimuth': round(sj['azimuth'], 1), 'altitude': round(sj['altitude'], 1)},
            'stats': {'renderSeconds': seconds, 'polygons': polygons, 'frameCount': len(raw['list']), 'engine': ENGINE,
                      'samples': res['samples'], 'cpuSeconds': res['cpuSeconds']},
            'list': raw['list'],
        }
    else:
        manifest = {'complexId': cx.get('id', ''), 'name': cx.get('name', ''), 'hash': body['geometryHash'],
                    'start': raw['start'], 'points': raw['points'],
                    'stats': {'renderSeconds': seconds, 'engine': ENGINE, 'samples': res['samples'], 'w': res['w'], 'h': res['h'], 'cpuSeconds': res['cpuSeconds']}}
    (out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    manifest['_files'] = res['files']
    return manifest
