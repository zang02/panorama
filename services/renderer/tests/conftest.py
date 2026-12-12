"""Фикстуры: сервис рендера как подпроцесс на свободном порту, маленький ЖК для задач."""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import pytest

ROOT = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Service:
    def __init__(self, work: Path, env: dict[str, str] | None = None):
        self.work = work
        self.port = _free_port()
        self.env = {**os.environ, 'PORT': str(self.port), 'RENDER_WORK_DIR': str(work), **(env or {})}
        self.proc: subprocess.Popen | None = None

    @property
    def url(self) -> str:
        return f'http://127.0.0.1:{self.port}'

    def start(self) -> None:
        self.proc = subprocess.Popen([sys.executable, 'service.py'], cwd=ROOT, env=self.env,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                if httpx.get(self.url + '/health', timeout=1).status_code == 200:
                    return
            except httpx.HTTPError:
                time.sleep(0.2)
        raise RuntimeError('сервис рендера не запустился')

    def stop(self) -> None:
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            self.proc.wait(10)

    def wait_done(self, jid: str, timeout: float) -> dict:
        t0 = time.time()
        while time.time() - t0 < timeout:
            j = httpx.get(f'{self.url}/jobs/{jid}').json()
            if j['state'] in ('done', 'failed'):
                return j
            time.sleep(1)
        raise TimeoutError(f'задача {jid} не завершилась за {timeout} с')


@pytest.fixture(scope='module')
def svc(tmp_path_factory):
    """Сервис с малым числом сэмплов — для проверок формата."""
    s = Service(tmp_path_factory.mktemp('work'), {'RENDER_SAMPLES': '4'})
    s.start()
    yield s
    s.stop()


@pytest.fixture(scope='session')
def small_complex() -> dict:
    """Маленький ЖК: один корпус 4×3 и паркинг; id квартир — «серверные»."""
    units = []
    for f in range(1, 5):
        for i in range(3):
            units.append({'id': f'srv-u-{f}-{i}', 'buildingId': 'b1', 'category': 'commercial' if f == 1 else 'apartment',
                          'number': f'A-{f}0{i + 1}', 'floor': f, 'idx': i, 'rooms': 0 if f == 1 else 2, 'area': 50.0,
                          'price': 9.0, 'status': ['free', 'reserved', 'sold'][(f + i) % 3]})
    units += [{'id': f'srv-p-{i}', 'buildingId': 'p1', 'category': 'parking', 'number': f'P-1{i}', 'floor': 1, 'idx': i,
               'rooms': 0, 'area': 13.5, 'price': 1.5, 'status': 'free'} for i in range(4)]
    return {'id': 'srv-cx-1', 'name': 'ЖК «Малый»',
            'buildings': [{'id': 'b1', 'name': 'Корпус 1', 'code': 'A', 'kind': 'residential', 'frame': 'slab', 'material': 'brick',
                           'color': None, 'floors': 4, 'perFloor': 3, 'x': 0, 'z': 0, 'rot': 0, 'ptype': 'above'},
                          {'id': 'p1', 'name': 'Паркинг', 'code': 'P', 'kind': 'parking', 'frame': 'slab', 'material': 'concrete',
                           'color': None, 'floors': 1, 'perFloor': 4, 'x': 14, 'z': 8, 'rot': 0, 'ptype': 'guest'}],
            'units': units,
            'env': [{'id': 'e1', 'type': 'stop', 'name': 'Остановка', 'x': -2, 'z': 14, 'rot': 0}]}


def job_body(cx: dict, kind: str = 'frames', quality: str = 'preview') -> dict:
    return {'kind': kind, 'quality': quality, 'geometryHash': 'h-test-1', 'complex': cx}
