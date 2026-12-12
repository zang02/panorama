import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { api, type Building, type BuildingInput } from '../../api/client';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, NumberInput, Select, Table, TBody, Td, Th, THead, Tr, useToast } from '../../ui';
import { PageHeader, WithComplex } from '../PageHeader';
import { SiteMap, toItems, type MapRef } from '../SiteMap';
import { errorText, ok, useInvalidateComplex } from '../api';

const KIND = [{ value: 'residential', label: 'Жилой корпус' }, { value: 'parking', label: 'Паркинг' }];
const FRAME = [{ value: 'tower', label: 'Башня' }, { value: 'slab', label: 'Пластина' }, { value: 'terraced', label: 'Террасный' }, { value: 'lshape', label: 'Г-образный' }];
const MATERIAL = [{ value: 'glass', label: 'Стекло' }, { value: 'clinker', label: 'Клинкер' }, { value: 'stone', label: 'Камень' }, { value: 'brick', label: 'Кирпич' }, { value: 'concrete', label: 'Бетон' }];
const PTYPE = [{ value: 'above', label: 'Наземный' }, { value: 'underground', label: 'Подземный' }, { value: 'guest', label: 'Гостевой' }];
const PALETTE: { value: number; label: string }[] = [
  { value: 0xe8e4dc, label: 'Светлый' }, { value: 0xb0643c, label: 'Терракота' }, { value: 0x8b5e3c, label: 'Коричневый' },
  { value: 0x6b7a8f, label: 'Сланец' }, { value: 0x3b82f6, label: 'Синий' }, { value: 0x10b981, label: 'Зелёный' },
];
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

type Form = {
  name: string; code: string; kind: 'residential' | 'parking'; frame: NonNullable<BuildingInput['frame']>; material: NonNullable<BuildingInput['material']>;
  color: number | null; floors: number | null; perFloor: number | null; x: number | null; z: number | null; rot: number | null; ptype: 'above' | 'underground' | 'guest';
};

const fromBuilding = (b?: Building): Form => ({
  name: b?.name ?? '', code: b?.code ?? '', kind: b?.kind ?? 'residential', frame: b?.frame ?? 'slab', material: b?.material ?? 'glass',
  color: b?.color ?? null, floors: b?.floors ?? 9, perFloor: b?.perFloor ?? 4, x: b?.x ?? 0, z: b?.z ?? 0, rot: b?.rot ?? 0,
  ptype: (b?.ptype as Form['ptype'] | null | undefined) ?? 'above',
});

/** Проверка по правилам контракта; возвращает ошибки по полям. */
export function validate(f: Form): Partial<Record<keyof Form, string>> {
  const e: Partial<Record<keyof Form, string>> = {};
  if (!f.name.trim()) e.name = 'Введите название';
  if (!f.code.trim()) e.code = 'Введите код';
  else if (f.code.trim().length > 3) e.code = 'Не длиннее 3 символов';
  const int = (v: number | null) => v !== null && Number.isInteger(v) && v >= 1 && v <= 60;
  if (!int(f.floors)) e.floors = 'Целое число от 1 до 60';
  if (!int(f.perFloor)) e.perFloor = 'Целое число от 1 до 60';
  if (f.x === null) e.x = 'Введите число';
  if (f.z === null) e.z = 'Введите число';
  if (f.rot === null) e.rot = 'Введите число';
  return e;
}

const toInput = (f: Form): BuildingInput => ({
  name: f.name.trim(), code: f.code.trim(), kind: f.kind, frame: f.frame, material: f.material, color: f.color,
  floors: f.floors!, perFloor: f.perFloor!, x: f.x!, z: f.z!, rot: f.rot!, ptype: f.kind === 'parking' ? f.ptype : null,
});

export function BuildingsPage() {
  return (
    <WithComplex>{(c) => <Content complexId={c.id} buildings={c.buildings} env={c.env} />}</WithComplex>
  );
}

function Content({ complexId, buildings, env }: { complexId: string; buildings: Building[]; env: import('../../api/client').EnvObject[] }) {
  const toast = useToast();
  const invalidate = useInvalidateComplex();
  const [editing, setEditing] = useState<Building | 'new' | null>(null);
  const [removing, setRemoving] = useState<Building | null>(null);
  const [selected, setSelected] = useState<MapRef | null>(null);
  const items = useMemo(() => toItems(buildings, env), [buildings, env]);

  async function dragged(r: MapRef, v: { x: number; z: number; rot: number }) {
    const b = buildings.find((x) => x.id === r.id);
    if (r.kind !== 'building' || !b) return toast.show('Объекты района двигаются в разделе «Район»', 'info');
    try {
      const { id: _id, complexId: _c, ...rest } = b;
      ok(await api.PUT('/buildings/{buildingId}', { params: { path: { buildingId: b.id } }, body: { ...rest, ...v } }));
      toast.show(`Корпус «${b.code}»: x ${v.x}, z ${v.z}, поворот ${v.rot}°`);
      await invalidate(complexId);
    } catch (e) {
      toast.error(new Error(errorText(e)));
    }
  }

  async function remove(b: Building) {
    try {
      const r = await api.DELETE('/buildings/{buildingId}', { params: { path: { buildingId: b.id } } });
      if (!r.response.ok) ok(r);
      toast.show('Корпус удалён');
      setRemoving(null);
      await invalidate(complexId);
    } catch (e) {
      toast.error(new Error(errorText(e)));
    }
  }

  return (
    <>
      <PageHeader title="Корпуса">
        <Button variant="primary" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden="true" /> Добавить корпус
        </Button>
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div>
          {buildings.length === 0 ? (
            <EmptyState title="Корпусов нет" text="Добавьте корпус: квартиры создадутся автоматически по числу этажей и квартир на этаже." />
          ) : (
            <Table caption="Корпуса">
              <THead>
                <tr>
                  <Th>Код</Th><Th>Название</Th><Th>Тип</Th><Th className="text-right">Этажей</Th><Th className="text-right">На этаже</Th><Th className="text-right">x / z, м</Th><Th className="text-right">Действия</Th>
                </tr>
              </THead>
              <TBody>
                {buildings.map((b) => (
                  <Tr key={b.id} aria-selected={selected?.id === b.id} onClick={() => setSelected({ kind: 'building', id: b.id })}>
                    <Td className="font-bold">{b.code}</Td>
                    <Td>{b.name}</Td>
                    <Td><Badge tone={b.kind === 'parking' ? 'neutral' : 'info'}>{b.kind === 'parking' ? 'паркинг' : 'жилой'}</Badge></Td>
                    <Td className="text-right tabular-nums">{b.floors}</Td>
                    <Td className="text-right tabular-nums">{b.perFloor}</Td>
                    <Td className="text-right tabular-nums">{b.x} / {b.z}</Td>
                    <Td>
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" aria-label={`Изменить ${b.name}`} onClick={() => setEditing(b)}><Pencil className="size-4" /></Button>
                        <Button size="sm" variant="danger" aria-label={`Удалить ${b.name}`} onClick={() => setRemoving(b)}><Trash2 className="size-4" /></Button>
                      </div>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </div>
        <SiteMap items={items} selected={selected} onSelect={setSelected} onChange={dragged} />
      </div>

      {editing && <BuildingDialog complexId={complexId} target={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!removing} danger title="Удалить корпус?" confirmLabel="Удалить" onCancel={() => setRemoving(null)} onConfirm={() => removing && remove(removing)}>
        Корпус «{removing?.name}» будет удалён вместе со всеми его квартирами.
      </ConfirmDialog>
    </>
  );
}

function BuildingDialog({ complexId, target, onClose }: { complexId: string; target: Building | 'new'; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidateComplex();
  const existing = target === 'new' ? undefined : target;
  const [f, setF] = useState<Form>(() => fromBuilding(existing));
  const [errors, setErrors] = useState<ReturnType<typeof validate>>({});
  const [server, setServer] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((o) => ({ ...o, [k]: v }));
  const regen = !!existing && (existing.floors !== f.floors || existing.perFloor !== f.perFloor);

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs = validate(f);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (regen) setConfirm(true);
    else void save();
  }

  async function save() {
    setConfirm(false);
    setBusy(true);
    setServer(null);
    try {
      const body = toInput(f);
      if (existing) ok(await api.PUT('/buildings/{buildingId}', { params: { path: { buildingId: existing.id } }, body }));
      else ok(await api.POST('/complexes/{complexId}/buildings', { params: { path: { complexId } }, body }));
      toast.show(existing ? 'Корпус сохранён' : `Корпус добавлен, объектов создано: ${f.floors! * f.perFloor!}`);
      await invalidate(complexId);
      onClose();
    } catch (err) {
      setServer(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={existing ? `Корпус «${existing.name}»` : 'Новый корпус'}
        width="lg"
        footer={
          <>
            <Button onClick={onClose}>Отмена</Button>
            <Button variant="primary" type="submit" form="building-form" loading={busy}>Сохранить</Button>
          </>
        }
      >
        <form id="building-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="Название" error={errors.name}><Input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Код (до 3 символов)" error={errors.code}><Input value={f.code} maxLength={6} onChange={(e) => set('code', e.target.value)} /></Field>
          <Field label="Тип"><Select options={KIND} value={f.kind} onChange={(e) => set('kind', e.target.value as Form['kind'])} /></Field>
          {f.kind === 'parking' && <Field label="Вид паркинга"><Select options={PTYPE} value={f.ptype} onChange={(e) => set('ptype', e.target.value as Form['ptype'])} /></Field>}
          <Field label="Каркас"><Select options={FRAME} value={f.frame} onChange={(e) => set('frame', e.target.value as Form['frame'])} /></Field>
          <Field label="Материал"><Select options={MATERIAL} value={f.material} onChange={(e) => set('material', e.target.value as Form['material'])} /></Field>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400">Цвет</legend>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-pressed={f.color === null} onClick={() => set('color', null)} className={'rounded-lg border px-3 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-indigo-400 ' + (f.color === null ? 'border-indigo-400 bg-indigo-500/20' : 'border-white/10')}>
                Цвет материала
              </button>
              {PALETTE.map((p) => (
                <button key={p.value} type="button" aria-label={p.label} aria-pressed={f.color === p.value} title={p.label} onClick={() => set('color', p.value)}
                  className={'size-8 rounded-lg border-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 ' + (f.color === p.value ? 'border-white' : 'border-transparent')} style={{ background: hex(p.value) }} />
              ))}
            </div>
          </fieldset>
          <Field label="Этажей (1–60)" error={errors.floors}><NumberInput value={f.floors} onChange={(v) => set('floors', v)} /></Field>
          <Field label="Квартир на этаже (1–60)" error={errors.perFloor}><NumberInput value={f.perFloor} onChange={(v) => set('perFloor', v)} /></Field>
          <Field label="x, м" error={errors.x}><NumberInput value={f.x} onChange={(v) => set('x', v)} /></Field>
          <Field label="z, м" error={errors.z}><NumberInput value={f.z} onChange={(v) => set('z', v)} /></Field>
          <Field label="Поворот, °" error={errors.rot}><NumberInput value={f.rot} onChange={(v) => set('rot', v)} /></Field>
          {existing && <p className="text-xs text-amber-300 sm:col-span-2">При смене числа этажей или квартир на этаже объекты пересчитываются; правки статуса и цены сохранятся по номерам квартир.</p>}
          {server && <p role="alert" className="text-sm text-rose-400 sm:col-span-2">{server}</p>}
        </form>
      </Modal>
      <ConfirmDialog open={confirm} title="Пересчитать квартиры?" confirmLabel="Сохранить" onCancel={() => setConfirm(false)} onConfirm={() => void save()}>
        Этажность или число квартир на этаже изменились: объекты корпуса будут созданы заново ({f.floors! * f.perFloor!} шт. по правилу генерации). Правки статуса, цены и площади сохранятся по номерам квартир.
      </ConfirmDialog>
    </>
  );
}
