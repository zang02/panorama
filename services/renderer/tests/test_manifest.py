"""Манифест и кадры: формат контракта, полигоны внутри кадра, только id квартир ЖК, время preview."""
from __future__ import annotations

import io
import os
import time

import httpx
import pytest
from PIL import Image

from conftest import Service, job_body

PREVIEW_LIMIT = float(os.environ.get('RENDER_PREVIEW_LIMIT', '180'))


@pytest.fixture(scope='module')
def frames_job(tmp_path_factory, small_complex):
    """preview-кадры с настоящими настройками качества; замеряем время от POST до done."""
    s = Service(tmp_path_factory.mktemp('work-frames'))
    s.start()
    t0 = time.time()
    jid = httpx.post(s.url + '/jobs', json=job_body(small_complex)).json()['id']
    job = s.wait_done(jid, 600)
    elapsed = time.time() - t0
    man = httpx.get(f'{s.url}/jobs/{jid}/files/manifest.json').json() if job['state'] == 'done' else None
    yield s, jid, job, man, elapsed
    s.stop()


def test_frames_manifest_format(frames_job):
    _, _, job, man, _ = frames_job
    assert job['state'] == 'done', job
    assert {'complexId', 'name', 'hash', 'w', 'h', 'frames', 'elevs', 'unitsTotal', 'renderedAt', 'stats', 'list'} <= man.keys()
    assert (man['w'], man['h'], man['frames'], man['elevs']) == (640, 360, 12, [28.0])
    assert man['hash'] == 'h-test-1' and man['complexId'] == 'srv-cx-1' and man['unitsTotal'] == 16
    assert man['stats']['frameCount'] == 12 == len(man['list'])
    assert man['stats']['engine'].startswith('blender') and man['stats']['polygons'] > 0
    assert [f['i'] for f in man['list']] == list(range(12))
    for f in man['list']:
        assert {'e', 'i', 'az', 'el', 'img', 'units'} <= f.keys() and f['img'].startswith('frames/') and f['img'] in job['files']


def test_polygons_inside_frame_and_known_ids(frames_job, small_complex):
    _, _, _, man, _ = frames_job
    ids = {u['id'] for u in small_complex['units']}
    seen = set()
    for f in man['list']:
        for uid, poly in f['units'].items():
            assert uid in ids
            seen.add(uid)
            assert len(poly) >= 3
            for x, y in poly:
                assert 0 <= x <= man['w'] and 0 <= y <= man['h']
    assert len(seen) >= 12  # с фасадной стороны видны почти все квартиры


def test_frame_images(frames_job):
    s, jid, job, man, _ = frames_job
    first = man['list'][0]['img']
    r = httpx.get(f'{s.url}/jobs/{jid}/files/{first}')
    assert r.headers['content-type'] == 'image/jpeg'
    assert Image.open(io.BytesIO(r.content)).size == (640, 360)


def test_preview_time(frames_job):
    """Лимит 3 мин относится к 2 свободным ядрам. На общей машине стенное время растёт от чужой нагрузки,
    поэтому проверяем время Blender по CPU, пересчитанное на 2 ядра, а стенное — с запасом."""
    _, _, _, man, elapsed = frames_job
    cpu = man['stats']['cpuSeconds']
    on_two_cores = cpu / 2 + 15  # +15 с на экспорт сцены в Chrome
    print(f'preview: {elapsed:.0f} с стенного времени, Blender {cpu} с CPU, оценка на 2 ядрах {on_two_cores:.0f} с')
    assert on_two_cores <= PREVIEW_LIMIT
    assert elapsed <= PREVIEW_LIMIT * 3
def test_panos_manifest(svc, small_complex):
    jid = httpx.post(svc.url + '/jobs', json=job_body(small_complex, 'panos')).json()['id']
    job = svc.wait_done(jid, 400)
    assert job['state'] == 'done', job
    man = httpx.get(f'{svc.url}/jobs/{jid}/files/manifest.json').json()
    ids = {p['id'] for p in man['points']}
    assert man['start'] in ids and len(ids) >= 3
    unit_ids = {u['id'] for u in small_complex['units']}
    for p in man['points']:
        assert p['file'] in job['files'] and set(p['links']) <= ids and p['id'] not in p['links']
        assert len(p['pos']) == 3 and {'yaw', 'pitch'} <= p['view'].keys()
        for m in p['markers']:
            assert m['unitId'] in unit_ids and -3.1416 <= m['yaw'] <= 3.1416 and -1.58 <= m['pitch'] <= 1.58
    img = httpx.get(f'{svc.url}/jobs/{jid}/files/{man["points"][0]["file"]}')
    w, h = Image.open(io.BytesIO(img.content)).size
    assert (w, h) == (2048, 1024)
