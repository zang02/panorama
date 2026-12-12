"""API сервиса рендера (contract/renderer-api.md): задачи, файлы, ошибки."""
from __future__ import annotations

import httpx

from conftest import Service, job_body


def test_health(svc):
    r = httpx.get(svc.url + '/health').json()
    assert r['ok'] is True and r['engine'].startswith('blender') and r['busy'] in (True, False) and isinstance(r['queued'], int)


def test_unknown_job_is_404(svc):
    assert httpx.get(svc.url + '/jobs/nope').status_code == 404
    assert httpx.get(svc.url + '/jobs/nope/files/manifest.json').status_code == 404
    assert httpx.delete(svc.url + '/jobs/nope').status_code == 404


def test_invalid_body_is_422(svc, small_complex):
    assert httpx.post(svc.url + '/jobs', json={'kind': 'x'}).status_code == 422
    assert httpx.post(svc.url + '/jobs', json={**job_body(small_complex), 'kind': 'video'}).status_code == 422
    assert httpx.post(svc.url + '/jobs', json={**job_body(small_complex), 'quality': 'ultra'}).status_code == 422
    empty = {**small_complex, 'buildings': []}
    assert httpx.post(svc.url + '/jobs', json=job_body(empty)).status_code == 422


def test_job_lifecycle_and_delete(svc, small_complex):
    r = httpx.post(svc.url + '/jobs', json=job_body(small_complex))
    assert r.status_code == 202
    body = r.json()
    assert body['state'] == 'queued' and body['progress'] == 0
    jid = body['id']
    j = svc.wait_done(jid, 240)
    assert j['state'] == 'done', j
    assert j['progress'] == 1 and j['error'] is None
    assert j['files'][0] == 'manifest.json'
    assert 'scene.glb' not in j['files']
    f = httpx.get(f'{svc.url}/jobs/{jid}/files/manifest.json')
    assert f.status_code == 200 and f.headers['content-type'].startswith('application/json')
    img = httpx.get(f'{svc.url}/jobs/{jid}/files/{j["files"][1]}')
    assert img.status_code == 200 and img.headers['content-type'] == 'image/jpeg'
    assert httpx.get(f'{svc.url}/jobs/{jid}/files/scene.glb').status_code == 404
    assert httpx.get(f'{svc.url}/jobs/{jid}/files/../job.json').status_code == 404
    assert httpx.delete(f'{svc.url}/jobs/{jid}').status_code == 204
    assert httpx.get(f'{svc.url}/jobs/{jid}').status_code == 404


def test_fifo_and_restart_recovery(tmp_path, small_complex):
    """Две задачи идут по очереди; после перезапуска сервиса незавершённая задача возвращается в очередь и завершается."""
    s = Service(tmp_path, {'RENDER_SAMPLES': '2'})
    s.start()
    try:
        a = httpx.post(s.url + '/jobs', json=job_body(small_complex)).json()['id']
        b = httpx.post(s.url + '/jobs', json=job_body(small_complex)).json()['id']
        assert httpx.get(s.url + '/health').json()['queued'] >= 1
        s.stop()
        s.start()
        assert httpx.get(f'{s.url}/jobs/{a}').json()['state'] in ('queued', 'running')
        ja, jb = s.wait_done(a, 300), s.wait_done(b, 300)
        assert ja['state'] == 'done' and jb['state'] == 'done'
    finally:
        s.stop()
