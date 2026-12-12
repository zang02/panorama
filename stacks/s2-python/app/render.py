"""Оркестрация серверного рендера по contract/renderer-api.md.

Задача сохраняется в БД (queued) вместе со снимком экспорта ЖК. Фоновый поток раз в RENDER_POLL_INTERVAL секунд
обходит незавершённые задачи: отправляет их в сервис (POST /jobs), переносит state и progress, а после done скачивает
файлы в ассеты, переписывает пути в манифесте на абсолютные URL и оставляет два последних набора на ЖК и тип.
Состояние целиком в БД, поэтому после перезапуска бэкенда опрос продолжается.
"""
import json
import logging
import os
import pathlib
import re
import threading
import uuid
from typing import Any, Callable

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Asset, Complex, RenderJob, now
from .urls import asset_url

log = logging.getLogger("zhk.render")

POLL_INTERVAL = float(os.environ.get("RENDER_POLL_INTERVAL", "1"))
POLL_RETRIES = int(os.environ.get("RENDER_POLL_RETRIES", "10"))  # подряд неудачных опросов до failed
KEEP_SETS = 2  # готовых наборов на ЖК и тип
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
ASSET_KIND = {"frames": "render", "panos": "pano"}
TERMINAL = ("done", "failed")


class RendererError(Exception):
    """Сообщение предназначено пользователю: попадает в поле error задачи."""


class Orchestrator:
    def __init__(self, session_factory: Callable[[], Session], assets_dir: pathlib.Path, renderer_url: str) -> None:
        self.session_factory = session_factory
        self.assets_dir = assets_dir
        self.url = renderer_url
        self.wake = threading.Event()
        self.stop = threading.Event()
        self.thread: threading.Thread | None = None
        self.failures: dict[str, int] = {}

    # ----- жизненный цикл потока -----
    def start(self) -> None:
        if self.thread or not self.url:
            return
        self.thread = threading.Thread(target=self._loop, name="render-poller", daemon=True)
        self.thread.start()

    def shutdown(self) -> None:
        self.stop.set()
        self.wake.set()
        if self.thread:
            self.thread.join(timeout=5)

    def _loop(self) -> None:
        with httpx.Client(base_url=self.url, timeout=httpx.Timeout(30, connect=5)) as http:
            while not self.stop.is_set():
                try:
                    with self.session_factory() as db:
                        ids = db.scalars(select(RenderJob.id).where(RenderJob.state.not_in(TERMINAL))
                                         .order_by(RenderJob.created_at)).all()
                        for jid in ids:
                            self._step(db, http, jid)
                except Exception:  # поток не должен умирать из-за одной ошибки БД
                    log.exception("Ошибка цикла опроса рендера")
                self.wake.wait(POLL_INTERVAL)
                self.wake.clear()

    # ----- один шаг для одной задачи -----
    def _step(self, db: Session, http: httpx.Client, jid: str) -> None:
        job = db.get(RenderJob, jid)
        if job is None or job.state in TERMINAL:
            return
        try:
            if db.get(Complex, job.complex_id) is None:
                self._fail(db, http, job, "ЖК удалён во время рендера")
            elif job.remote_id is None:
                self._submit(db, http, job)
            else:
                self._poll(db, http, job)
        except RendererError as e:
            self._fail(db, http, job, str(e))
        except Exception as e:
            log.exception("Сбой задачи рендера %s", jid)
            self._fail(db, http, job, f"Внутренняя ошибка: {e}")

    def _submit(self, db: Session, http: httpx.Client, job: RenderJob) -> None:
        body = {"kind": job.kind, "quality": job.quality, "geometryHash": job.geometry_hash, "complex": job.snapshot}
        try:
            r = http.post("/jobs", json=body)
        except httpx.HTTPError as e:
            raise RendererError(f"Сервис рендера недоступен ({type(e).__name__})") from e
        if r.status_code != 202:
            raise RendererError(f"Сервис рендера отклонил задачу: HTTP {r.status_code}")
        job.remote_id = r.json()["id"]
        db.commit()

    def _poll(self, db: Session, http: httpx.Client, job: RenderJob) -> None:
        try:
            r = http.get(f"/jobs/{job.remote_id}")
        except httpx.HTTPError as e:
            n = self.failures[job.id] = self.failures.get(job.id, 0) + 1
            if n >= POLL_RETRIES:
                raise RendererError(f"Сервис рендера недоступен ({type(e).__name__})") from e
            return
        self.failures.pop(job.id, None)
        if r.status_code == 404:
            raise RendererError("Сервис рендера не знает эту задачу (возможно, он был перезапущен)")
        if r.status_code != 200:
            raise RendererError(f"Сервис рендера ответил HTTP {r.status_code}")
        data = r.json()
        state, progress = data["state"], float(data.get("progress") or 0)
        if state == "failed":
            raise RendererError(data.get("error") or "Рендер завершился ошибкой")
        if state == "done":
            self._finish(db, http, job, data.get("files") or [])
            return
        if (state, progress) != (job.state, job.progress):
            job.state, job.progress = state, progress
            db.commit()

    # ----- завершение: файлы -> ассеты -----
    def _finish(self, db: Session, http: httpx.Client, job: RenderJob, files: list[str]) -> None:
        if "manifest.json" not in files:
            raise RendererError("Сервис рендера не вернул manifest.json")
        kind = ASSET_KIND[job.kind]
        base = job.base_url or ""
        written: list[pathlib.Path] = []
        assets: list[Asset] = []
        urls: dict[str, str] = {}

        def store(name: str, data: bytes, ext: str) -> Asset:
            aid = f"a_{uuid.uuid4().hex[:12]}"
            rel = f"{job.complex_id}/{aid}{ext}"
            p = self.assets_dir / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            written.append(p)
            a = Asset(id=aid, complex_id=job.complex_id, kind=kind, filename=re.sub(r"[^\w.\- ]", "_", name)[:255],
                      path=rel, size=len(data), job_id=job.id)
            assets.append(a)
            return a

        try:
            try:
                manifest = self._get(http, job, "manifest.json").json()
            except ValueError as e:
                raise RendererError("Манифест рендера не является JSON") from e
            for path in files:
                if path == "manifest.json":
                    continue
                ext = pathlib.PurePosixPath(path).suffix.lower()
                if ext not in IMAGE_EXTS:
                    raise RendererError(f"Неподдерживаемый файл рендера: {path}")
                urls[path] = asset_url(base, store(path.replace("/", "_"), self._get(http, job, path).content, ext).id)
            self._rewrite(manifest, job.kind, urls)
            m = store(f"render-{job.id}.json", json.dumps(manifest, ensure_ascii=False).encode(), ".json")
            if db.get(Complex, job.complex_id) is None:
                raise RendererError("ЖК удалён во время рендера")
            db.add_all(assets)
            job.manifest_url = asset_url(base, m.id)
            job.state, job.progress, job.error, job.finished_at = "done", 1.0, None, now()
            db.commit()
        except BaseException:
            db.rollback()
            for p in written:
                p.unlink(missing_ok=True)
            raise
        self._prune(db, job)
        self._forget(http, job)

    def _get(self, http: httpx.Client, job: RenderJob, path: str) -> httpx.Response:
        try:
            r = http.get(f"/jobs/{job.remote_id}/files/{path}")
        except httpx.HTTPError as e:
            raise RendererError(f"Не удалось скачать {path} из сервиса рендера ({type(e).__name__})") from e
        if r.status_code != 200:
            raise RendererError(f"Не удалось скачать {path}: HTTP {r.status_code}")
        return r

    @staticmethod
    def _rewrite(manifest: dict[str, Any], kind: str, urls: dict[str, str]) -> None:
        """Заменяет относительные пути файлов в манифесте на абсолютные URL ассетов."""
        items, field = (manifest.get("list", []), "img") if kind == "frames" else (manifest.get("points", []), "file")
        for item in items:
            path = item.get(field)
            if path not in urls:
                raise RendererError(f"В манифесте указан файл, которого нет в наборе: {path}")
            item[field] = urls[path]

    # ----- хранение двух последних наборов -----
    def _prune(self, db: Session, job: RenderJob) -> None:
        done = db.scalars(select(RenderJob).where(RenderJob.complex_id == job.complex_id, RenderJob.kind == job.kind,
                                                  RenderJob.state == "done")
                          .order_by(RenderJob.finished_at.desc(), RenderJob.id.desc())).all()
        for old in done[KEEP_SETS:]:
            for a in db.scalars(select(Asset).where(Asset.job_id == old.id)):
                (self.assets_dir / a.path).unlink(missing_ok=True)
                db.delete(a)
            old.manifest_url = None
        db.commit()

    # ----- ошибки и очистка -----
    def _fail(self, db: Session, http: httpx.Client, job: RenderJob, message: str) -> None:
        db.rollback()
        job.state, job.error, job.finished_at = "failed", message, now()
        db.commit()
        self.failures.pop(job.id, None)
        self._forget(http, job)

    @staticmethod
    def _forget(http: httpx.Client, job: RenderJob) -> None:
        """Освобождает файлы задачи в сервисе рендера; сбой не важен."""
        if job.remote_id:
            try:
                http.delete(f"/jobs/{job.remote_id}")
            except httpx.HTTPError:
                pass
