import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { api, type Building, type EnvInput, type EnvObject, type EnvType } from '../../api/client';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, NumberInput, Select, Table, TBody, Td, Textarea, Th, THead, Tr, useToast } from '../../ui';
import { PageHeader, WithComplex } from '../PageHeader';
import { SiteMap, toItems, type MapRef } from '../SiteMap';
import { errorText, ok, useInvalidateComplex } from '../api';

const TYPES: { value: EnvType; label: string }[] = [
  { value: 'shop', label: 'Магазин' }, { value: 'house', label: 'Жилой дом' }, { value: 'school', label: 'Школа' }, { value: 'hospital', label: 'Больница' },
  { value: 'stop', label: 'Остановка' }, { value: 'park', label: 'Парк' }, { value: 'courtyard', label: 'Двор' }, { value: 'guard', label: 'КПП' },
  { value: 'playground', label: 'Площадка' }, { value: 'installation', label: 'Инсталляция (CSS)' },
];
const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.value, t.label]));
/** Типы, для которых доступна готовая 3D-модель. */
const MODEL_TYPES: EnvType[] = ['shop', 'house', 'school', 'hospital'];
const MODEL_SET = 'kenney-city-commercial';
const MAX_CSS = 8000;

type CatalogModel = { file: string; kind: string; w: number; d: number; h: number; floors?: number };
type Preset = { id: string; name: string; css: string };

const FALLBACK_PRESETS: Preset[] = [
  { id: 'installation', name: 'Инсталляция (сфера)', css: 'css/objects/installation.css' },
  { id: 'fountain', name: 'Фонтан', css: 'css/objects/fountain.css' },
  { id: 'arch', name: 'Арка', css: 'css/objects/arch.css' },
];

function useCatalog() {
  return useQuery({
    queryKey: ['model-catalog', MODEL_SET],
    staleTime: Infinity,
    queryFn: async () => {
      const r = await fetch(`/static/models/${MODEL_SET}/catalog.json`);
      if (!r.ok) throw new Error('Каталог моделей недоступен');
      return ((await r.json()) as { models: Record<string, CatalogModel> }).models;
    },
  });
}

function usePresets() {
  return useQuery({
    queryKey: ['css-presets'],
    staleTime: Infinity,
    queryFn: async (): Promise<Preset[]> => {
      try {
        const r = await fetch('/proto/css/objects/manifest.json');
        const j = r.ok ? ((await r.json()) as { presets?: Preset[] }) : null;
        return j?.presets?.length ? j.presets : FALLBACK_PRESETS;
      } catch {
        return FALLBACK_PRESETS;
      }
    },
  });
}

export function EnvPage() {
  return <WithComplex>{(c) => <Content complexId={c.id} env={c.env} buildings={c.buildings} />}</WithComplex>;
}

function Content({ complexId, env, buildings }: { complexId: string; env: EnvObject[]; buildings: Building[] }) {
  const toast = useToast();
  const invalidate = useInvalidateComplex();
  const [editing, setEditing] = useState<EnvObject | 'new' | null>(null);
  const [removing, setRemoving] = useState<EnvObject | null>(null);
  const [selected, setSelected] = useState<MapRef | null>(null);
  const items = useMemo(() => toItems(buildings, env), [buildings, env]);

  async function dragged(r: MapRef, v: { x: number; z: number; rot: number }) {
    const e = env.find((x) => x.id === r.id);
    if (r.kind !== 'env' || !e) return toast.show('Корпуса двигаются в разделе «Корпуса»', 'info');
    try {
      const { id: _i, complexId: _c, ...rest } = e;
      ok(await api.PUT('/env/{envId}', { params: { path: { envId: e.id } }, body: { ...rest, ...v } }));
      toast.show(`«${e.name}»: x ${v.x}, z ${v.z}, поворот ${v.rot}°`);
      await invalidate(complexId);
    } catch (err) {
      toast.error(new Error(errorText(err)));
    }
  }

  async function remove(e: EnvObject) {
    try {
      const r = await api.DELETE('/env/{envId}', { params: { path: { envId: e.id } } });
      if (!r.response.ok) ok(r);
      toast.show('Объект удалён');
      setRemoving(null);
      await invalidate(complexId);
    } catch (err) {
      toast.error(new Error(errorText(err)));
    }
  }

  return (
    <>
      <PageHeader title="Район">
        <Button variant="primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden="true" /> Добавить объект</Button>
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        {env.length === 0 ? <EmptyState title="Объектов района нет" text="Добавьте школу, магазин, остановку или инсталляцию." /> : (
          <Table caption="Объекты района">
            <THead><tr><Th>Название</Th><Th>Тип</Th><Th>Модель</Th><Th className="text-right">x / z, м</Th><Th className="text-right">Действия</Th></tr></THead>
            <TBody>
              {env.map((e) => (
                <Tr key={e.id} aria-selected={selected?.id === e.id} onClick={() => setSelected({ kind: 'env', id: e.id })}>
                  <Td className="font-semibold">{e.name}</Td>
                  <Td>{TYPE_LABEL[e.type] ?? e.type}</Td>
                  <Td>{e.model ? <Badge tone="info">{e.model.split('/')[1]}</Badge> : <span className="text-slate-500">процедурная</span>}</Td>
                  <Td className="text-right tabular-nums">{e.x} / {e.z}</Td>
                  <Td>
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" aria-label={`Изменить ${e.name}`} onClick={() => setEditing(e)}><Pencil className="size-4" /></Button>
                      <Button size="sm" variant="danger" aria-label={`Удалить ${e.name}`} onClick={() => setRemoving(e)}><Trash2 className="size-4" /></Button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        <SiteMap items={items} selected={selected} onSelect={setSelected} onChange={dragged} />
      </div>
      {editing && <EnvDialog complexId={complexId} target={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!removing} danger title="Удалить объект?" confirmLabel="Удалить" onCancel={() => setRemoving(null)} onConfirm={() => removing && remove(removing)}>
        Объект «{removing?.name}» будет удалён с района.
      </ConfirmDialog>
    </>
  );
}

function EnvDialog({ complexId, target, onClose }: { complexId: string; target: EnvObject | 'new'; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidateComplex();
  const catalog = useCatalog();
  const presets = usePresets();
  const e0 = target === 'new' ? undefined : target;
  const [type, setType] = useState<EnvType>(e0?.type ?? 'shop');
  const [name, setName] = useState(e0?.name ?? '');
  const [x, setX] = useState<number | null>(e0?.x ?? 0);
  const [z, setZ] = useState<number | null>(e0?.z ?? 0);
  const [rot, setRot] = useState<number | null>(e0?.rot ?? 0);
  const [model, setModel] = useState<string | null>(e0?.model ?? null);
  const [css, setCss] = useState<string>(e0?.css ?? '');
  const [customCss, setCustomCss] = useState(e0?.customCss ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [server, setServer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canModel = MODEL_TYPES.includes(type);
  const isInst = type === 'installation';

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const er: Record<string, string> = {};
    if (!name.trim()) er.name = 'Введите название';
    if (x === null) er.x = 'Введите число';
    if (z === null) er.z = 'Введите число';
    if (rot === null) er.rot = 'Введите число';
    if (customCss.length > MAX_CSS) er.customCss = `Не больше ${MAX_CSS} символов (сейчас ${customCss.length})`;
    setErrors(er);
    if (Object.keys(er).length) return;
    const body: EnvInput = {
      type, name: name.trim(), x: x!, z: z!, rot: rot!,
      model: canModel ? model : null,
      css: isInst && css ? css : null,
      customCss: isInst && customCss.trim() ? customCss : null,
    };
    setBusy(true);
    setServer(null);
    try {
      if (e0) ok(await api.PUT('/env/{envId}', { params: { path: { envId: e0.id } }, body }));
      else ok(await api.POST('/complexes/{complexId}/env', { params: { path: { complexId } }, body }));
      toast.show(e0 ? 'Объект сохранён' : 'Объект добавлен');
      await invalidate(complexId);
      onClose();
    } catch (err) {
      setServer(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={e0 ? `Объект «${e0.name}»` : 'Новый объект района'} width="lg"
      footer={<><Button onClick={onClose}>Отмена</Button><Button variant="primary" type="submit" form="env-form" loading={busy}>Сохранить</Button></>}>
      <form id="env-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Тип"><Select options={TYPES} value={type} onChange={(e) => setType(e.target.value as EnvType)} /></Field>
        <Field label="Название" error={errors.name}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="x, м" error={errors.x}><NumberInput value={x} onChange={setX} /></Field>
        <Field label="z, м" error={errors.z}><NumberInput value={z} onChange={setZ} /></Field>
        <Field label="Поворот, °" error={errors.rot}><NumberInput value={rot} onChange={setRot} /></Field>

        {canModel && (
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400">3D-модель</legend>
            {catalog.isLoading ? <p className="text-sm text-slate-400">Загрузка каталога…</p> : catalog.error ? <p className="text-sm text-rose-400">{errorText(catalog.error)}</p> : (
              <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4" role="radiogroup" aria-label="3D-модель">
                <ModelTile label="Процедурная" active={model === null} onPick={() => setModel(null)} />
                {Object.entries(catalog.data ?? {}).map(([id, m]) => {
                  const key = `${MODEL_SET}/${id}`;
                  return <ModelTile key={key} label={id} sub={`${m.w}×${m.d}×${m.h} м`} img={`/static/models/${MODEL_SET}/previews/${id}.png`} active={model === key} onPick={() => setModel(key)} />;
                })}
              </div>
            )}
          </fieldset>
        )}

        {isInst && (
          <>
            <Field label="CSS-пресет" className="sm:col-span-2">
              <Select placeholder="Без пресета" value={css} onChange={(e) => setCss(e.target.value)} options={(presets.data ?? FALLBACK_PRESETS).map((p) => ({ value: p.css, label: p.name }))} />
            </Field>
            <Field label={`Свой CSS (${customCss.length} / ${MAX_CSS})`} error={errors.customCss} className="sm:col-span-2">
              <Textarea rows={8} value={customCss} spellCheck={false} onChange={(e) => setCustomCss(e.target.value)} />
            </Field>
          </>
        )}
        {server && <p role="alert" className="text-sm text-rose-400 sm:col-span-2">{server}</p>}
      </form>
    </Modal>
  );
}

function ModelTile({ label, sub, img, active, onPick }: { label: string; sub?: string; img?: string; active: boolean; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onPick}
      className={'flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs focus-visible:outline-2 focus-visible:outline-indigo-400 ' + (active ? 'border-indigo-400 bg-indigo-500/20' : 'border-white/10 hover:bg-white/5')}>
      {img ? <img src={img} alt="" loading="lazy" className="size-16 rounded-lg bg-black/30 object-contain" /> : <span className="grid size-16 place-items-center rounded-lg bg-black/30 text-slate-500">3D</span>}
      <span className="font-semibold">{label}</span>
      {sub && <span className="text-[10px] text-slate-400">{sub}</span>}
    </button>
  );
}
