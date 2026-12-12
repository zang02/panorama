import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Play } from 'lucide-react';
import { useState } from 'react';
import { api, absUrl, type RenderJob } from '../../api/client';
import { Badge, Button, EmptyState, Field, Modal, Select, Spinner, Table, TBody, Td, Th, THead, Tr, useToast } from '../../ui';
import { PageHeader, WithComplex } from '../PageHeader';
import { errorText, keys, ok } from '../api';

const STATE: Record<RenderJob['state'], { label: string; tone: 'neutral' | 'info' | 'ok' | 'danger' }> = {
  queued: { label: 'в очереди', tone: 'neutral' }, running: { label: 'идёт', tone: 'info' }, done: { label: 'готово', tone: 'ok' }, failed: { label: 'ошибка', tone: 'danger' },
};
const KIND_LABEL = { frames: 'Кадры облёта', panos: 'Панорамы' } as const;
const active = (j: RenderJob) => j.state === 'queued' || j.state === 'running';

export function RenderPage() {
  return <WithComplex>{(c) => <Content complexId={c.id} hash={c.geometryHash} />}</WithComplex>;
}

function Content({ complexId, hash }: { complexId: string; hash: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [kind, setKind] = useState<'frames' | 'panos'>('frames');
  const [quality, setQuality] = useState<'preview' | 'final'>('preview');
  const [notice, setNotice] = useState<string | null>(null);
  const [viewing, setViewing] = useState<RenderJob | null>(null);

  // Пока есть незавершённые задачи — опрос раз в 2 с
  const jobs = useQuery({
    queryKey: keys.jobs(complexId),
    queryFn: async () => ok(await api.GET('/complexes/{complexId}/render-jobs', { params: { path: { complexId } } })),
    refetchInterval: (q) => (q.state.data?.some(active) ? 2000 : false),
  });

  const start = useMutation({
    mutationFn: async () => ok(await api.POST('/complexes/{complexId}/render-jobs', { params: { path: { complexId } }, body: { kind, quality } })),
    onSuccess: async () => { setNotice(null); toast.show('Рендер поставлен в очередь'); await qc.invalidateQueries({ queryKey: keys.jobs(complexId) }); },
    onError: (e) => setNotice(errorText(e)),
  });

  return (
    <>
      <PageHeader title="Рендер" />
      <section aria-label="Запуск рендера" className="mb-6 flex flex-wrap items-end gap-4 rounded-2xl border border-white/10 bg-ink-850 p-4">
        <Field label="Что рендерить"><Select className="w-52" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} options={[{ value: 'frames', label: KIND_LABEL.frames }, { value: 'panos', label: KIND_LABEL.panos }]} /></Field>
        <Field label="Качество"><Select className="w-52" value={quality} onChange={(e) => setQuality(e.target.value as typeof quality)} options={[{ value: 'preview', label: 'Черновик (быстро)' }, { value: 'final', label: 'Финал (долго)' }]} /></Field>
        <Button variant="primary" loading={start.isPending} onClick={() => start.mutate()}><Play className="size-4" aria-hidden="true" /> Запустить</Button>
        {notice && <p role="alert" data-testid="render-notice" className="basis-full text-sm text-amber-300">{notice}</p>}
      </section>

      {jobs.isLoading ? <Spinner showLabel /> : !jobs.data?.length ? (
        <EmptyState title="Задач рендера пока нет" text="Запустите рендер: готовые кадры появятся здесь и на витрине." />
      ) : (
        <Table caption="Задачи рендера">
          <THead><tr><Th>Создана</Th><Th>Что</Th><Th>Качество</Th><Th>Состояние</Th><Th>Прогресс</Th><Th className="text-right">Результат</Th></tr></THead>
          <TBody>
            {jobs.data.map((j) => {
              const pct = Math.round((j.state === 'done' ? 1 : j.progress ?? 0) * 100);
              const stale = j.state === 'done' && !!j.geometryHash && j.geometryHash !== hash;
              return (
                <Tr key={j.id}>
                  <Td className="whitespace-nowrap">{j.createdAt ? new Date(j.createdAt).toLocaleString('ru-RU') : '—'}</Td>
                  <Td>{KIND_LABEL[j.kind]}</Td>
                  <Td>{j.quality === 'final' ? 'финал' : 'черновик'}</Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={STATE[j.state].tone}>{STATE[j.state].label}</Badge>
                      {stale && <Badge tone="warn">устарел</Badge>}
                    </div>
                    {j.error && <p className="mt-1 max-w-xs text-xs text-rose-400">{j.error}</p>}
                  </Td>
                  <Td className="min-w-32">
                    <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Прогресс" className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full bg-indigo-500 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs tabular-nums text-slate-400">{pct}%</span>
                  </Td>
                  <Td className="text-right">{j.state === 'done' && j.manifestUrl && <Button size="sm" onClick={() => setViewing(j)}><Eye className="size-4" aria-hidden="true" /> Смотреть</Button>}</Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}
      {viewing && <ResultDialog job={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

type Manifest = { frames?: number; list?: { img: string; az?: number; el?: number }[]; points?: { id: string; name: string; file: string }[] };

function ResultDialog({ job, onClose }: { job: RenderJob; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['manifest', job.id],
    queryFn: async () => {
      const r = await fetch(absUrl(job.manifestUrl!));
      if (!r.ok) throw new Error('Манифест недоступен');
      return (await r.json()) as Manifest;
    },
  });
  const shots = q.data?.list?.map((f, i) => ({ src: f.img, label: f.az !== undefined ? `${Math.round(f.az)}°, ${Math.round(f.el ?? 0)}°` : `Кадр ${i + 1}` }))
    ?? q.data?.points?.map((p) => ({ src: p.file, label: p.name })) ?? [];
  const [sel, setSel] = useState(0);
  const cur = shots[Math.min(sel, shots.length - 1)];
  return (
    <Modal open onClose={onClose} title={`${KIND_LABEL[job.kind]}: результат`} width="lg">
      {q.isLoading ? <Spinner showLabel /> : q.error ? <p className="text-rose-400">{errorText(q.error)}</p> : !cur ? <EmptyState title="В манифесте нет кадров" /> : (
        <div>
          <img src={absUrl(cur.src)} alt={cur.label} className="aspect-video w-full rounded-xl bg-black/40 object-contain" />
          <p className="mt-1 text-xs text-slate-400">{cur.label} · {sel + 1} из {shots.length}</p>
          <ul className="mt-3 flex gap-2 overflow-x-auto pb-2" aria-label="Лента кадров">
            {shots.map((s, i) => (
              <li key={s.src + i} className="shrink-0">
                <button type="button" aria-label={`Кадр ${i + 1}`} aria-current={i === sel} onClick={() => setSel(i)} className={'block overflow-hidden rounded-lg border-2 focus-visible:outline-2 focus-visible:outline-indigo-400 ' + (i === sel ? 'border-indigo-400' : 'border-transparent')}>
                  <img src={absUrl(s.src)} alt="" loading="lazy" className="h-16 w-28 object-cover" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
