import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type ComplexInput, type ComplexSummary } from '../../api/client';
import { useAuth } from '../../auth/store';
import { Button, ConfirmDialog, EmptyState, Field, Input, Modal, Spinner, Table, TBody, Td, Th, THead, Tooltip, Tr, useToast } from '../../ui';
import { PageHeader } from '../PageHeader';
import { downloadFile, errorText, keys, ok, useComplexes, useSelectedComplex } from '../api';

export function ComplexesPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const isAdmin = useAuth((s) => s.user?.role === 'admin');
  const { id: selected, set: select } = useSelectedComplex();
  const list = useComplexes();
  const [editing, setEditing] = useState<ComplexSummary | 'new' | null>(null);
  const [removing, setRemoving] = useState<ComplexSummary | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: keys.complexes }), qc.invalidateQueries({ queryKey: keys.audit })]);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const r = await api.DELETE('/complexes/{complexId}', { params: { path: { complexId: id } } });
      if (!r.response.ok) ok(r);
    },
    onSuccess: async () => {
      setRemoving(null);
      toast.show('ЖК удалён');
      await refresh();
    },
    onError: (e) => toast.error(new Error(errorText(e))),
  });

  async function onImport(f: File | undefined) {
    if (!f) return;
    try {
      const body = JSON.parse(await f.text());
      const c = ok(await api.POST('/complexes/import', { body }));
      select(c.id);
      toast.show(`Импортирован ЖК «${c.name}»`);
      await refresh();
    } catch (e) {
      toast.error(new Error(e instanceof SyntaxError ? 'Файл не похож на JSON' : errorText(e)));
    } finally {
      if (file.current) file.current.value = '';
    }
  }

  async function onExport(c: ComplexSummary) {
    try {
      const data = ok(await api.GET('/complexes/{complexId}/export', { params: { path: { complexId: c.id } } }));
      downloadFile(`${c.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.json`, JSON.stringify(data, null, 1), 'application/json');
    } catch (e) {
      toast.error(new Error(errorText(e)));
    }
  }

  return (
    <>
      <PageHeader title="Жилые комплексы">
        <input ref={file} type="file" accept="application/json,.json" className="sr-only" aria-label="Файл импорта" data-testid="import-file" onChange={(e) => onImport(e.target.files?.[0])} />
        <Button onClick={() => file.current?.click()}>
          <Upload className="size-4" aria-hidden="true" /> Импорт JSON
        </Button>
        <Button variant="primary" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden="true" /> Создать ЖК
        </Button>
      </PageHeader>

      {list.isLoading ? (
        <Spinner showLabel />
      ) : !list.data?.length ? (
        <EmptyState title="ЖК пока нет" text="Создайте пустой ЖК или импортируйте проект из JSON." />
      ) : (
        <Table caption="Список ЖК">
          <THead>
            <tr>
              <Th>Название</Th>
              <Th className="text-right">Корпусов</Th>
              <Th className="text-right">Объектов</Th>
              <Th className="text-right">Свободно</Th>
              <Th className="text-right">Действия</Th>
            </tr>
          </THead>
          <TBody>
            {list.data.map((c) => (
              <Tr key={c.id} aria-selected={c.id === selected}>
                <Td>
                  <button className="font-semibold hover:text-indigo-300 focus-visible:outline-2 focus-visible:outline-indigo-400" onClick={() => select(c.id)}>
                    {c.name}
                  </button>
                  {c.id === selected && <span className="ml-2 text-xs text-indigo-300">выбран</span>}
                </Td>
                <Td className="text-right tabular-nums">{c.buildingCount}</Td>
                <Td className="text-right tabular-nums">{c.unitCount}</Td>
                <Td className="text-right tabular-nums">{c.freeCount}</Td>
                <Td>
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" aria-label={`Переименовать ${c.name}`} onClick={() => setEditing(c)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button size="sm" aria-label={`Экспорт ${c.name}`} onClick={() => onExport(c)}>
                      <Download className="size-4" />
                    </Button>
                    <Tooltip content={isAdmin ? 'Удалить ЖК' : 'Удалять ЖК может только администратор'}>
                      <Button size="sm" variant="danger" aria-label={`Удалить ${c.name}`} disabled={!isAdmin} onClick={() => setRemoving(c)}>
                        <Trash2 className="size-4" />
                      </Button>
                    </Tooltip>
                  </div>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      {editing && <NameDialog target={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      <ConfirmDialog
        open={!!removing}
        danger
        title="Удалить ЖК?"
        confirmLabel="Удалить"
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
      >
        «{removing?.name}» будет удалён вместе с корпусами, квартирами, заявками и файлами. Отменить нельзя.
      </ConfirmDialog>
    </>
  );
}

function NameDialog({ target, onClose, onSaved }: { target: ComplexSummary | 'new'; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const toast = useToast();
  const select = useSelectedComplex((s) => s.set);
  const creating = target === 'new';
  const [name, setName] = useState(creating ? '' : target.name);
  const [district, setDistrict] = useState(creating ? '' : (target.district ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // v1.8: координаты ЖК для солнца; пусто — Алматы (север = −z, UTC+5)
  const [geo, setGeo] = useState({ lat: '', lon: '', northDeg: '', utcOffset: '' });
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoLoaded, setGeoLoaded] = useState(creating);
  const cur = useQuery({
    queryKey: ['complex-geo', creating ? null : target.id],
    enabled: !creating,
    gcTime: 0,
    queryFn: async () => ok(await api.GET('/complexes/{complexId}', { params: { path: { complexId: (target as ComplexSummary).id } } })),
  });
  useEffect(() => {
    if (!cur.data || geoLoaded) return;
    const g = cur.data.geo;
    if (g) setGeo({ lat: String(g.lat), lon: String(g.lon), northDeg: String(g.northDeg), utcOffset: String(g.utcOffset) });
    setGeoLoaded(true);
  }, [cur.data, geoLoaded]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setError('Введите название');
    if (n.length > 120) return setError('Не длиннее 120 символов');
    const dist = district.trim();
    if (dist && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(dist)) return setError('Район: латиница, цифры и дефис, например arena-city');
    const parsed = parseGeo(geo);
    if (typeof parsed === 'string') return setGeoError(parsed);
    setGeoError(null);
    setBusy(true);
    try {
      if (creating) {
        const c = ok(await api.POST('/complexes', { body: { name: n, ...(dist ? { district: dist } : {}), ...(parsed ? { geo: parsed } : {}) } }));
        select(c.id);
        toast.show(`ЖК «${c.name}» создан`);
      } else {
        ok(await api.PUT('/complexes/{complexId}', { params: { path: { complexId: target.id } }, body: { name: n, district: dist || null, geo: parsed } }));
        toast.show('ЖК сохранён');
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={creating ? 'Новый ЖК' : 'Изменить ЖК'}
      width="sm"
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" type="submit" form="complex-form" loading={busy}>
            Сохранить
          </Button>
        </>
      }
    >
      <form id="complex-form" onSubmit={submit}>
        <Field label="Название" error={error}>
          <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="mt-3">
          <Field label="Район" hint="ЖК с одним районом стоят в одной системе координат и видны друг другу в сцене; пусто — ЖК сам по себе">
            <Input aria-label="Район" data-testid="complex-district" placeholder="arena-city" value={district} maxLength={64} onChange={(e) => setDistrict(e.target.value)} />
          </Field>
        </div>
        <fieldset className="mt-4 rounded-xl border border-white/10 p-3" data-testid="complex-geo">
          <legend className="px-1 text-xs font-semibold tracking-wide text-slate-400">Координаты</legend>
          <p className="mb-2 text-xs text-slate-500">Для расчёта солнца и инсоляции. Пусто — Алматы (43,238; 76,889), север сцены вверху (−z), UTC+5.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Широта, °">
              <Input aria-label="Широта" data-testid="geo-lat" inputMode="decimal" placeholder="43.238" value={geo.lat} onChange={(e) => setGeo({ ...geo, lat: e.target.value })} />
            </Field>
            <Field label="Долгота, °">
              <Input aria-label="Долгота" data-testid="geo-lon" inputMode="decimal" placeholder="76.889" value={geo.lon} onChange={(e) => setGeo({ ...geo, lon: e.target.value })} />
            </Field>
            <Field label="Поворот севера, °" hint="по часовой от −z сцены, 0…359">
              <Input aria-label="Поворот севера" data-testid="geo-north" inputMode="decimal" placeholder="0" value={geo.northDeg} onChange={(e) => setGeo({ ...geo, northDeg: e.target.value })} />
            </Field>
            <Field label="Часовой пояс, ч" hint="Казахстан — 5">
              <Input aria-label="Часовой пояс" data-testid="geo-utc" inputMode="decimal" placeholder="5" value={geo.utcOffset} onChange={(e) => setGeo({ ...geo, utcOffset: e.target.value })} />
            </Field>
          </div>
          {geoError && <p role="alert" data-testid="geo-error" className="mt-2 text-xs text-rose-400">{geoError}</p>}
        </fieldset>
      </form>
    </Modal>
  );
}

const num = (v: string): number => (v.trim() === '' ? NaN : Number(v.trim().replace(',', '.')));

/** Поля координат → Geo контракта. Пусто целиком — null (Алматы); иначе широта и долгота обязательны, север и пояс по умолчанию 0 и 5. Ошибка — строка. */
export function parseGeo(f: { lat: string; lon: string; northDeg: string; utcOffset: string }): ComplexInput['geo'] | string {
  if (!f.lat.trim() && !f.lon.trim() && !f.northDeg.trim() && !f.utcOffset.trim()) return null;
  const lat = num(f.lat);
  const lon = num(f.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 'Укажите широту и долготу (или очистите все поля — тогда Алматы)';
  if (lat < -90 || lat > 90) return 'Широта — от −90 до 90°';
  if (lon < -180 || lon > 180) return 'Долгота — от −180 до 180°';
  const northDeg = f.northDeg.trim() ? num(f.northDeg) : 0;
  if (!Number.isFinite(northDeg) || northDeg < 0 || northDeg >= 360) return 'Поворот севера — от 0 до 359,9°';
  const utcOffset = f.utcOffset.trim() ? num(f.utcOffset) : 5;
  if (!Number.isFinite(utcOffset) || utcOffset < -12 || utcOffset > 14) return 'Часовой пояс — от −12 до 14 ч';
  return { lat, lon, northDeg, utcOffset };
}
