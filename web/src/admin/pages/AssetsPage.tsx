import { useMutation } from '@tanstack/react-query';
import { Trash2, Upload } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { api, absUrl, type Asset, type AssetKind } from '../../api/client';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Select, Spinner, useToast } from '../../ui';
import { PageHeader, WithComplex } from '../PageHeader';
import { errorText, ok, uploadAsset, useAssets, useInvalidateComplex } from '../api';
import { useQueryClient } from '@tanstack/react-query';
import { keys } from '../api';

const KINDS: { value: AssetKind; label: string; accept: string; hint: string }[] = [
  { value: 'render', label: 'Рендер (кадр)', accept: 'image/png,image/jpeg,image/webp', hint: 'PNG, JPEG или WebP' },
  { value: 'pano', label: 'Панорама', accept: 'image/png,image/jpeg,image/webp', hint: 'Equirect 2:1, JPEG или PNG' },
  { value: 'model', label: '3D-модель', accept: '.glb,model/gltf-binary', hint: 'Файл .glb' },
  { value: 'css', label: 'CSS', accept: '.css,text/css', hint: 'Файл .css' },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label]));
const isImage = (a: Asset) => /\.(png|jpe?g|webp|gif)$/i.test(a.filename) && (a.kind === 'render' || a.kind === 'pano');
const sizeText = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1e3))} КБ`);

export function AssetsPage() {
  return <WithComplex>{(c) => <Content complexId={c.id} />}</WithComplex>;
}

function Content({ complexId }: { complexId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateComplex();
  const [kind, setKind] = useState<AssetKind>('render');
  const [filter, setFilter] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Asset | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const assets = useAssets(complexId);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: keys.assets(complexId) }); await qc.invalidateQueries({ queryKey: keys.audit }); };

  const upload = useMutation({
    mutationFn: () => uploadAsset(complexId, kind, file!),
    onSuccess: async (a) => { toast.show(`Загружено: ${a.filename}`); setFile(null); setError(null); if (input.current) input.current.value = ''; await refresh(); },
    onError: (e) => setError(errorText(e)),
  });
  const del = useMutation({
    mutationFn: async (a: Asset) => { const r = await api.DELETE('/assets/{assetId}', { params: { path: { assetId: a.id } } }); if (!r.response.ok) ok(r); },
    onSuccess: async () => { toast.show('Файл удалён'); setRemoving(null); await refresh(); await invalidate(complexId); },
    onError: (e) => toast.error(new Error(errorText(e))),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError('Выберите файл');
    setError(null);
    upload.mutate();
  }
  const cur = KINDS.find((k) => k.value === kind)!;
  const list = (assets.data ?? []).filter((a) => !filter || a.kind === filter);

  return (
    <>
      <PageHeader title="Файлы" />
      <form onSubmit={submit} className="mb-6 grid items-start gap-4 rounded-2xl border border-white/10 bg-ink-850 p-4 md:grid-cols-[14rem_1fr_auto]">
        <Field label="Вид файла"><Select options={KINDS} value={kind} onChange={(e) => { setKind(e.target.value as AssetKind); setFile(null); setError(null); if (input.current) input.current.value = ''; }} /></Field>
        <Field label="Файл" hint={cur.hint} error={error}>
          <input ref={input} type="file" accept={cur.accept} data-testid="asset-file" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }}
            className="block h-10 w-full rounded-xl border border-white/10 bg-ink-900 text-sm text-slate-300 file:mr-3 file:h-full file:border-0 file:bg-ink-700 file:px-4 file:font-semibold file:text-slate-100" />
        </Field>
        <Button type="submit" variant="primary" loading={upload.isPending} className="md:mt-[1.4rem]"><Upload className="size-4" aria-hidden="true" /> Загрузить</Button>
      </form>

      <div className="mb-3 flex items-center gap-3">
        <h2 className="text-lg font-bold">Загруженные</h2>
        <Select aria-label="Фильтр по виду" className="w-52" placeholder="Все виды" value={filter} onChange={(e) => setFilter(e.target.value)} options={KINDS} />
      </div>
      {assets.isLoading ? <Spinner showLabel /> : list.length === 0 ? <EmptyState title="Файлов нет" text="Загрузите рендер, панораму, модель или CSS." /> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Файлы ЖК">
          {list.map((a) => (
            <li key={a.id} className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-ink-850" data-asset={a.filename}>
              {isImage(a) ? <img src={absUrl(a.url)} alt={a.filename} loading="lazy" className="aspect-video w-full bg-black/40 object-cover" /> : (
                <div className="grid aspect-video place-items-center bg-black/30 text-sm font-bold text-slate-500">{a.kind === 'model' ? '3D' : a.kind === 'css' ? 'CSS' : a.filename.split('.').pop()?.toUpperCase()}</div>
              )}
              <div className="flex items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <a href={absUrl(a.url)} target="_blank" rel="noreferrer" className="block truncate text-sm font-semibold hover:text-indigo-300">{a.filename}</a>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-400"><Badge>{KIND_LABEL[a.kind]}</Badge>{sizeText(a.size)}</p>
                </div>
                <Button size="sm" variant="danger" aria-label={`Удалить ${a.filename}`} onClick={() => setRemoving(a)}><Trash2 className="size-4" /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!removing} danger title="Удалить файл?" confirmLabel="Удалить" loading={del.isPending} onCancel={() => setRemoving(null)} onConfirm={() => removing && del.mutate(removing)}>
        Файл «{removing?.filename}» будет удалён без возможности восстановления.
      </ConfirmDialog>
    </>
  );
}
