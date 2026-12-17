"""HTTP-сервис рендера по contract/renderer-api.md: очередь FIFO, один воркер, файлы в RENDER_WORK_DIR.

Запуск: python service.py  (порт из $PORT, по умолчанию 8490; папка задач — $RENDER_WORK_DIR, по умолчанию ./work).
Состояние задач хранится на диске (job.json), поэтому после перезапуска прерванные задачи возвращаются в очередь.
"""
from __future__ import annotations

import json
import os
import queue
import shutil
import threading
import traceback
import uuid
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel

import pipeline

WORK_DIR = Path(os.environ.get('RENDER_WORK_DIR', Path(__file__).resolve().parent / 'work'))
ENGINE = 'blender 5.3.1'
MEDIA = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json'}


class ComplexIn(BaseModel):
    id: str | None = None
    name: str
    buildings: list[dict]
    units: list[dict]
    env: list[dict]
    geo: dict | None = None  # контракт 1.8: lat, lon, northDeg, utcOffset; null — Алматы


class SunIn(BaseModel):
    date: str  # YYYY-MM-DD
    time: str  # HH:MM местное


class JobIn(BaseModel):
    kind: Literal['frames', 'panos']
    quality: Literal['preview', 'final']
    geometryHash: str
    complex: ComplexIn
    sun: SunIn | None = None  # дата и время съёмки из режима «Солнце»; нет — 21 марта 12:00


class Jobs:
    """Очередь задач и их состояние на диске."""

    def __init__(self, root: Path):
        self.root = root
        self.lock = threading.Lock()
        self.q: queue.Queue[str] = queue.Queue()
        self.state: dict[str, dict] = {}
        self.running: str | None = None
        self.cancel = pipeline.Cancel()
        root.mkdir(parents=True, exist_ok=True)
        self._restore()
        threading.Thread(target=self._worker, daemon=True, name='render-worker').start()

    def _restore(self) -> None:
        """После перезапуска: задачи в очереди и прерванные при выполнении снова встают в очередь в порядке создания."""
        found = []
        for d in self.root.iterdir():
            f = d / 'job.json'
            if f.is_file():
                try:
                    found.append(json.loads(f.read_text(encoding='utf8')))
                except ValueError:
                    shutil.rmtree(d, ignore_errors=True)
        for j in sorted(found, key=lambda x: x.get('created', 0)):
            if j['state'] in ('queued', 'running'):
                j.update(state='queued', progress=0, error=None, files=None)
                self.q.put(j['id'])
            self.state[j['id']] = j
            self._save(j)

    def _save(self, j: dict) -> None:
        tmp = self.root / j['id'] / 'job.json.tmp'
        tmp.write_text(json.dumps(j, ensure_ascii=False), encoding='utf8')
        tmp.replace(self.root / j['id'] / 'job.json')

    def create(self, body: dict) -> dict:
        import time
        jid = uuid.uuid4().hex[:12]
        (self.root / jid).mkdir(parents=True)
        (self.root / jid / 'request.json').write_text(json.dumps(body, ensure_ascii=False), encoding='utf8')
        j = {'id': jid, 'state': 'queued', 'progress': 0, 'error': None, 'files': None, 'created': time.time()}
        with self.lock:
            self.state[jid] = j
            self._save(j)
        self.q.put(jid)
        return j

    def delete(self, jid: str) -> bool:
        with self.lock:
            j = self.state.pop(jid, None)
            if j is None:
                return False
            if self.running == jid:
                self.cancel.stop()
        shutil.rmtree(self.root / jid, ignore_errors=True)
        return True

    def _update(self, jid: str, **kw) -> None:
        with self.lock:
            j = self.state.get(jid)
            if j is None:
                return
            j.update(kw)
            if (self.root / jid).is_dir():
                self._save(j)

    def _worker(self) -> None:
        while True:
            jid = self.q.get()
            with self.lock:
                if jid not in self.state:  # удалена, пока ждала
                    continue
                self.running = jid
                self.cancel = pipeline.Cancel()
            self._update(jid, state='running', progress=0)
            try:
                body = json.loads((self.root / jid / 'request.json').read_text(encoding='utf8'))
                last = [0.0]

                def progress(f: float, m: str = '') -> None:
                    last[0] = max(last[0], min(0.99, f))
                    self._update(jid, progress=round(last[0], 3))

                man = pipeline.run_job(body, self.root / jid, progress, cancel=self.cancel)
                files = ['manifest.json'] + sorted(man['_files'])
                self._update(jid, state='done', progress=1, files=files)
            except Exception as e:  # noqa: BLE001 — любая ошибка конвейера переводит задачу в failed
                traceback.print_exc()
                self._update(jid, state='failed', error=str(e)[:500])
            finally:
                with self.lock:
                    self.running = None

    def view(self, j: dict) -> dict:
        return {k: j[k] for k in ('id', 'state', 'progress', 'error', 'files')}


app = FastAPI(title='Сервис рендера ЖК')
jobs: Jobs | None = None


def get_jobs() -> Jobs:
    global jobs
    if jobs is None:
        jobs = Jobs(WORK_DIR)
    return jobs


@app.on_event('startup')
def _startup() -> None:
    get_jobs()


@app.get('/health')
def health() -> dict:
    j = get_jobs()
    return {'ok': True, 'engine': ENGINE, 'busy': j.running is not None, 'queued': j.q.qsize()}


@app.post('/jobs', status_code=202)
def post_job(body: JobIn) -> dict:
    if not body.complex.buildings:
        raise HTTPException(422, 'В ЖК нет корпусов')
    j = get_jobs().create(body.model_dump())
    return {'id': j['id'], 'state': 'queued', 'progress': 0}


@app.get('/jobs/{jid}')
def get_job(jid: str) -> dict:
    j = get_jobs().state.get(jid)
    if j is None:
        raise HTTPException(404, 'Задача не найдена')
    return get_jobs().view(j)


@app.get('/jobs/{jid}/files/{path:path}')
def get_file(jid: str, path: str) -> Response:
    j = get_jobs().state.get(jid)
    if j is None or not j.get('files') or path not in j['files']:
        raise HTTPException(404, 'Файл не найден')
    f = WORK_DIR / jid / path
    if not f.is_file():
        raise HTTPException(404, 'Файл не найден')
    return FileResponse(f, media_type=MEDIA.get(f.suffix.lower(), 'application/octet-stream'))


@app.delete('/jobs/{jid}', status_code=204)
def delete_job(jid: str) -> Response:
    if not get_jobs().delete(jid):
        raise HTTPException(404, 'Задача не найдена')
    return Response(status_code=204)


@app.exception_handler(HTTPException)
async def _http_error(_, exc: HTTPException) -> JSONResponse:
    return JSONResponse({'error': {'code': f'http_{exc.status_code}', 'message': str(exc.detail)}}, status_code=exc.status_code)


if __name__ == '__main__':
    uvicorn.run(app, host='0.0.0.0', port=int(os.environ.get('PORT', '8490')), log_level='info')
