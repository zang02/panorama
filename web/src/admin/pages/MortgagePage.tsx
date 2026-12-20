/* Раздел «Ипотека» (только admin, контракт 1.9): банки, программы с редактором сетки ставок, настройки оплаты, квоты.
   Правки копятся в черновике, «Сохранить» — PUT /finance целиком; ошибки проверки каталога (422) показываются над таблицей. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Save, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import clsx from 'clsx';
import { api } from '../../api/client';
import { STAGE_LABEL, pct, type FinanceCatalog, type Grid, type Prog, type SalesStage } from '../../lib/finance';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, NumberInput, Select, Spinner, Table, TBody, Td, Th, THead, Tr, useToast } from '../../ui';
import { PageHeader } from '../PageHeader';
import { errorText, ok, useFinance } from '../api';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const STAGES: SalesStage[] = ['presale', 'ddu', 'ready'];
const KIND: Record<string, string> = { grid: 'сетка', cascade: 'каскад', deposit: 'депозит', savings: 'накопительная', otbasy: 'Отбасы', nauryz: 'Наурыз', todo: 'не задана' };
/** Доля ↔ проценты без хвостов float: 0.145 → 14.5. */
const toPct = (x: number | null | undefined): number | null => (x == null ? null : +(x * 100).toFixed(3));
const fromPct = (v: number | null): number | null => (v == null ? null : +(v / 100).toFixed(5));
const slug = (s: string) => /^[a-z0-9][a-z0-9-]*$/.test(s);

export function MortgagePage() {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useFinance();
  const [draft, setDraft] = useState<FinanceCatalog | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Prog | 'new' | null>(null);
  const [removing, setRemoving] = useState<Prog | null>(null);

  // каталог загрузился (или сохранён) и несохранённых правок нет — берём серверный
  useEffect(() => {
    if (q.data && !dirty) setDraft(clone(q.data));
  }, [q.data, dirty]);

  const change = (fn: (c: FinanceCatalog) => void) => {
    setDraft((d) => {
      if (!d) return d;
      const n = clone(d);
      fn(n);
      return n;
    });
    setDirty(true);
  };
  const progs = (draft?.programs ?? []) as unknown as Prog[];
  const setProgs = (c: FinanceCatalog, list: Prog[]) => { c.programs = list as unknown as FinanceCatalog['programs']; };

  const save = useMutation({
    mutationFn: async () => ok(await api.PUT('/finance', { body: draft! })),
    onSuccess: async (saved) => {
      setError(null);
      setDirty(false);
      setDraft(clone(saved as FinanceCatalog));
      toast.show('Каталог сохранён');
      qc.setQueryData(['finance'], saved);
      // financing у всех объектов вычисляется заново
      await Promise.all([qc.invalidateQueries({ queryKey: ['units'] }), qc.invalidateQueries({ queryKey: ['complex'] }), qc.invalidateQueries({ queryKey: ['audit'] })]);
    },
    onError: (e) => setError(errorText(e)),
  });

  const bankName = (id: string) => draft?.banks.find((b) => b.id === id)?.name ?? id;

  if (q.isLoading || !draft) return <Spinner showLabel />;
  if (q.error) return <EmptyState title="Не удалось загрузить каталог" text={errorText(q.error)} />;

  return (
    <>
      <PageHeader title="Ипотека и способы оплаты">
        {dirty && <span className="text-sm text-amber-300" data-testid="fin-dirty">Есть несохранённые правки</span>}
        <Button disabled={!dirty} onClick={() => { setDraft(clone(q.data!)); setDirty(false); setError(null); }} data-testid="fin-reset">
          <Undo2 className="size-4" aria-hidden="true" /> Отменить правки
        </Button>
        <Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()} data-testid="fin-save">
          <Save className="size-4" aria-hidden="true" /> Сохранить
        </Button>
      </PageHeader>
      {error && (
        <p role="alert" data-testid="fin-error" className="mb-4 rounded-xl bg-rose-500/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-rose-400/30">{error}</p>
      )}
      <p className="mb-4 text-xs text-slate-500">Условия на {draft.asOf ?? '—'}. Правка применяется сразу ко всем ЖК: у квартир пересчитываются способы оплаты и программы.</p>

      <section aria-label="Программы" className="mb-8">
        <div className="mb-2 flex items-center gap-3">
          <h2 className="mr-auto text-lg font-extrabold">Программы</h2>
          <Button variant="primary" onClick={() => setEditing('new')} data-testid="fin-add-program"><Plus className="size-4" aria-hidden="true" /> Добавить программу</Button>
        </div>
        <Table caption="Ипотечные программы">
          <THead>
            <tr><Th>Вкл.</Th><Th>Банк</Th><Th>Программа</Th><Th>Вид</Th><Th>Стадии</Th><Th className="text-right">Надбавка</Th><Th className="text-right">Взнос от</Th><Th className="text-right">Срок до</Th><Th className="text-right">Действия</Th></tr>
          </THead>
          <TBody>
            {progs.map((p) => (
              <Tr key={p.id} data-testid="fin-program-row" data-program={p.id} className={p.enabled === false ? 'opacity-55' : ''}>
                <Td><input type="checkbox" aria-label={`Включить ${p.name}`} data-testid={`fin-enabled-${p.id}`} checked={p.enabled !== false} onChange={(e) => change((c) => { (c.programs as unknown as Prog[]).find((x) => x.id === p.id)!.enabled = e.target.checked; })} className="size-4 accent-indigo-400" /></Td>
                <Td className="whitespace-nowrap">{bankName(p.bank)}</Td>
                <Td className="font-semibold">{p.name}{p.category === 'commercial' && <Badge tone="warn" className="ml-2">коммерция</Badge>}{p.quota && <Badge tone="info" className="ml-2">квота</Badge>}</Td>
                <Td>{KIND[p.kind] ?? p.kind}</Td>
                <Td className="whitespace-nowrap text-xs">{p.stages.map((s) => STAGE_LABEL[s]).join(', ')}</Td>
                <Td className="text-right tabular-nums">{p.markup ? pct(p.markup, 1) : '—'}</Td>
                <Td className="text-right tabular-nums">{p.dpMin != null ? pct(p.dpMin, 0) : '—'}</Td>
                <Td className="text-right tabular-nums">{p.termMax ? `${p.termMax} мес.` : '—'}</Td>
                <Td>
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" aria-label={`Изменить ${p.name}`} data-testid={`fin-edit-${p.id}`} onClick={() => setEditing(p)}><Pencil className="size-4" /></Button>
                    <Button size="sm" variant="danger" aria-label={`Удалить ${p.name}`} data-testid={`fin-delete-${p.id}`} onClick={() => setRemoving(p)}><Trash2 className="size-4" /></Button>
                  </div>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </section>

      <BanksSection draft={draft} change={change} used={new Set(progs.map((p) => p.bank))} />
      <PaymentSection draft={draft} change={change} />
      <QuotasSection draft={draft} change={change} used={new Set(progs.map((p) => p.quota).filter(Boolean) as string[])} />

      {editing && (
        <ProgramDialog
          draft={draft}
          target={editing}
          onClose={() => setEditing(null)}
          onSave={(p) => {
            change((c) => {
              const list = (c.programs as unknown as Prog[]).slice();
              const i = list.findIndex((x) => x.id === p.id);
              if (i >= 0) list[i] = p; else list.push(p);
              setProgs(c, list);
            });
            setEditing(null);
          }}
        />
      )}
      <ConfirmDialog open={!!removing} danger title="Удалить программу?" confirmLabel="Удалить" onCancel={() => setRemoving(null)} onConfirm={() => { change((c) => setProgs(c, (c.programs as unknown as Prog[]).filter((x) => x.id !== removing!.id))); setRemoving(null); }}>
        «{removing?.name}» исчезнет из каталога после сохранения; у квартир она пропадёт из программ.
      </ConfirmDialog>
    </>
  );
}

type Change = (fn: (c: FinanceCatalog) => void) => void;

function BanksSection({ draft, change, used }: { draft: FinanceCatalog; change: Change; used: Set<string> }) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const add = () => {
    if (!slug(id.trim())) return setErr('Код банка: латиница, цифры и дефис');
    if (!name.trim()) return setErr('Введите название банка');
    if (draft.banks.some((b) => b.id === id.trim())) return setErr('Такой банк уже есть');
    change((c) => { c.banks.push({ id: id.trim(), name: name.trim() }); });
    setId(''); setName(''); setErr(null);
  };
  return (
    <section aria-label="Банки" className="mb-8" data-testid="fin-banks">
      <h2 className="mb-2 text-lg font-extrabold">Банки</h2>
      <ul className="mb-3 flex flex-wrap gap-2">
        {draft.banks.map((b) => (
          <li key={b.id} data-testid="fin-bank" data-bank={b.id} className="flex items-center gap-2 rounded-xl border border-white/10 bg-ink-850 py-1 pl-3 pr-1 text-sm">
            {b.name}
            <Button size="sm" variant="ghost" aria-label={`Удалить банк ${b.name}`} disabled={used.has(b.id)} title={used.has(b.id) ? 'У банка есть программы' : 'Удалить банк'} data-testid={`fin-bank-delete-${b.id}`} onClick={() => change((c) => { c.banks = c.banks.filter((x) => x.id !== b.id); })}><Trash2 className="size-4" /></Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-start gap-2">
        <Input aria-label="Код банка" placeholder="код: halyk" className="w-40" value={id} onChange={(e) => setId(e.target.value)} data-testid="fin-bank-id" />
        <Input aria-label="Название банка" placeholder="Название" className="w-64" value={name} onChange={(e) => setName(e.target.value)} data-testid="fin-bank-name" />
        <Button onClick={add} data-testid="fin-bank-add"><Plus className="size-4" aria-hidden="true" /> Добавить банк</Button>
        {err && <p role="alert" className="self-center text-xs text-rose-400">{err}</p>}
      </div>
    </section>
  );
}

function PaymentSection({ draft, change }: { draft: FinanceCatalog; change: Change }) {
  const pay = draft.payment;
  const inst = pay.installment;
  const stageBox = (s: SalesStage) => (
    <label key={s} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="size-4 accent-indigo-400" checked={inst.stages.includes(s)} onChange={(e) => change((c) => { const st = c.payment.installment.stages; c.payment.installment.stages = e.target.checked ? [...st, s] : st.filter((x) => x !== s); })} />{STAGE_LABEL[s]}</label>
  );
  return (
    <section aria-label="Настройки оплаты" className="mb-8" data-testid="fin-payment">
      <h2 className="mb-2 text-lg font-extrabold">Способы оплаты</h2>
      <div className="grid gap-4 rounded-2xl border border-white/10 bg-ink-850 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Скидка при 100 % оплате, %"><NumberInput aria-label="Скидка при 100 % оплате" data-testid="fin-discount" value={toPct(pay.full.discount)} onChange={(v) => change((c) => { c.payment.full.discount = fromPct(v) ?? 0; })} /></Field>
        <Field label="Рассрочка: взнос от, %"><NumberInput aria-label="Рассрочка: взнос от" data-testid="fin-inst-dpmin" value={toPct(inst.dpMin)} onChange={(v) => change((c) => { c.payment.installment.dpMin = fromPct(v) ?? 0; })} /></Field>
        <Field label="Рассрочка: наименьший срок, мес."><NumberInput aria-label="Рассрочка: наименьший срок" data-testid="fin-inst-minmonths" value={inst.minMonths} onChange={(v) => change((c) => { c.payment.installment.minMonths = v ?? 1; })} /></Field>
        <Field label="Рассрочка: срок по умолчанию, мес." hint="если у очереди нет срока сдачи"><NumberInput aria-label="Рассрочка: срок по умолчанию" data-testid="fin-inst-defmonths" value={inst.defaultMonths} onChange={(v) => change((c) => { c.payment.installment.defaultMonths = v ?? 1; })} /></Field>
        <fieldset className="sm:col-span-2"><legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400">Рассрочка доступна на стадиях</legend><div className="flex gap-4">{STAGES.map(stageBox)}</div></fieldset>
        <fieldset className="sm:col-span-2"><legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400">Trade-in для категорий</legend>
          <div className="flex flex-wrap gap-4">
            {(['apartment', 'commercial', 'parking', 'storage'] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="size-4 accent-indigo-400" checked={pay.tradein.categories.includes(k)} onChange={(e) => change((c) => { const cs = c.payment.tradein.categories; c.payment.tradein.categories = e.target.checked ? [...cs, k] : cs.filter((x) => x !== k); })} />{{ apartment: 'квартиры', commercial: 'коммерция', parking: 'машино-места', storage: 'кладовые' }[k]}</label>
            ))}
          </div>
        </fieldset>
      </div>
    </section>
  );
}

function QuotasSection({ draft, change, used }: { draft: FinanceCatalog; change: Change; used: Set<string> }) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  return (
    <section aria-label="Квоты" className="mb-8" data-testid="fin-quotas">
      <h2 className="mb-2 text-lg font-extrabold">Квоты</h2>
      <ul className="mb-3 space-y-2">
        {draft.quotas.map((x, i) => (
          <li key={x.id} data-testid="fin-quota" data-quota={x.id} className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-ink-950 px-2 py-1 text-xs text-slate-400">{x.id}</code>
            <Input aria-label={`Название квоты ${x.id}`} className="w-72" value={x.name} onChange={(e) => change((c) => { c.quotas[i].name = e.target.value; })} />
            <Input aria-label={`Пояснение квоты ${x.id}`} className="w-96" placeholder="пояснение" value={x.note ?? ''} onChange={(e) => change((c) => { c.quotas[i].note = e.target.value; })} />
            <Button size="sm" variant="ghost" aria-label={`Удалить квоту ${x.name}`} disabled={used.has(x.id)} title={used.has(x.id) ? 'Квота есть у программы' : 'Удалить квоту'} onClick={() => change((c) => { c.quotas = c.quotas.filter((q) => q.id !== x.id); })}><Trash2 className="size-4" /></Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Код квоты" placeholder="код: nauryz-umay" className="w-48" value={id} onChange={(e) => setId(e.target.value)} />
        <Input aria-label="Название новой квоты" placeholder="Название" className="w-64" value={name} onChange={(e) => setName(e.target.value)} />
        <Button disabled={!slug(id.trim()) || !name.trim() || draft.quotas.some((q) => q.id === id.trim())} onClick={() => { change((c) => { c.quotas.push({ id: id.trim(), name: name.trim() }); }); setId(''); setName(''); }}><Plus className="size-4" aria-hidden="true" /> Добавить квоту</Button>
      </div>
    </section>
  );
}

// ---------------- Форма программы ----------------
function newProgram(bank: string): Prog {
  return { id: '', bank, name: '', kind: 'grid', enabled: true, category: 'apartment', stages: ['presale', 'ddu', 'ready'], markup: 0.05, dpMin: 0.2, termMax: 240, extra: [],
    grids: [{ label: 'Стандарт', income: 'confirmed', variant: 'standard', dp: [0.2, 0.3, 0.5], terms: [60, 120, 240], rates: [[0.18, 0.17, 0.16], [0.18, 0.17, 0.16], [0.18, 0.17, 0.16]] }] };
}

function ProgramDialog({ draft, target, onClose, onSave }: { draft: FinanceCatalog; target: Prog | 'new'; onClose: () => void; onSave: (p: Prog) => void }) {
  const creating = target === 'new';
  const [p, setP] = useState<Prog>(() => (creating ? newProgram(draft.banks[0]?.id ?? '') : clone(target)));
  const [errs, setErrs] = useState<string[]>([]);
  const set = <K extends keyof Prog>(k: K, v: Prog[K] | undefined) => setP((o) => { const n = { ...o }; if (v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v))) delete (n as Record<string, unknown>)[k as string]; else (n as Record<string, unknown>)[k as string] = v; return n; });
  const ids = useMemo(() => new Set((draft.programs as unknown as Prog[]).map((x) => x.id)), [draft]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const v: string[] = [];
    if (!p.name.trim()) v.push('Введите название');
    if (creating) {
      if (!slug(p.id) || p.id.length > 40) v.push('Код программы: латиница, цифры и дефис, до 40 символов');
      else if (ids.has(p.id) || p.id === 'installment') v.push('Такой код уже занят');
    }
    if (!p.stages.length) v.push('Выберите хотя бы одну стадию');
    if (!p.bank) v.push('Выберите банк');
    setErrs(v);
    if (v.length) return;
    onSave({ ...p, name: p.name.trim(), extra: (p.extra ?? []).filter((t) => t.trim()) });
  }

  const editGrids = p.kind === 'grid' ? p.grids ?? [] : [];
  return (
    <Modal open onClose={onClose} title={creating ? 'Новая программа' : `Программа «${(target as Prog).name}»`} width="lg"
      footer={<><Button onClick={onClose}>Отмена</Button><Button variant="primary" type="submit" form="program-form" data-testid="fin-program-apply">Применить</Button></>}>
      <form id="program-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2" data-testid="fin-program-form">
        {creating && <Field label="Код программы" hint="латиница, цифры и дефис: halyk-new"><Input aria-label="Код программы" data-testid="fin-id" value={p.id} onChange={(e) => set('id', e.target.value.trim())} /></Field>}
        <Field label="Название"><Input aria-label="Название программы" data-testid="fin-name" value={p.name} maxLength={120} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Банк"><Select aria-label="Банк" data-testid="fin-bank-select" value={p.bank} onChange={(e) => set('bank', e.target.value)} options={draft.banks.map((b) => ({ value: b.id, label: b.name }))} /></Field>
        <Field label="Вид"><Input readOnly aria-label="Вид программы" value={`${KIND[p.kind] ?? p.kind}${creating ? ' (расчёт по сетке ставок)' : ''}`} /></Field>
        <Field label="Категория объектов"><Select aria-label="Категория" value={p.category ?? 'apartment'} onChange={(e) => set('category', e.target.value as Prog['category'])} options={[{ value: 'apartment', label: 'квартиры' }, { value: 'commercial', label: 'коммерция' }]} /></Field>
        <Field label="Квота" hint="программа только для объектов с этой квотой"><Select aria-label="Квота программы" value={p.quota ?? ''} placeholder="без квоты" onChange={(e) => set('quota', e.target.value || null)} options={draft.quotas.map((q) => ({ value: q.id, label: q.name }))} /></Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400">Стадии продаж</legend>
          <div className="flex flex-wrap gap-4">
            {STAGES.map((s) => (
              <label key={s} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="size-4 accent-indigo-400" data-testid={`fin-stage-${s}`} checked={p.stages.includes(s)} onChange={(e) => set('stages', e.target.checked ? [...p.stages, s] : p.stages.filter((x) => x !== s))} />{STAGE_LABEL[s]}</label>
            ))}
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="size-4 accent-indigo-400" data-testid="fin-enabled" checked={p.enabled !== false} onChange={(e) => set('enabled', e.target.checked)} />Программа включена</label>
          </div>
        </fieldset>
        <Field label="Надбавка к цене, %"><NumberInput aria-label="Надбавка" data-testid="fin-markup" value={toPct(p.markup)} onChange={(v) => set('markup', fromPct(v) ?? 0)} /></Field>
        <Field label="Взнос от, %"><NumberInput aria-label="Взнос от" data-testid="fin-dpmin" value={toPct(p.dpMin)} onChange={(v) => set('dpMin', fromPct(v) ?? undefined)} /></Field>
        <Field label="Взнос до, %" hint="пусто — без ограничения"><NumberInput aria-label="Взнос до" data-testid="fin-dpmax" value={toPct(p.dpMax)} onChange={(v) => set('dpMax', fromPct(v) ?? undefined)} /></Field>
        <Field label="Срок до, мес."><NumberInput aria-label="Срок до" data-testid="fin-termmax" value={p.termMax ?? null} onChange={(v) => set('termMax', v ?? undefined)} /></Field>
        <Field label="Заём от, ₸"><NumberInput aria-label="Заём от" value={p.loanMin ?? null} onChange={(v) => set('loanMin', v ?? undefined)} /></Field>
        <Field label="Заём до, ₸"><NumberInput aria-label="Заём до" value={p.loanMax ?? null} onChange={(v) => set('loanMax', v ?? undefined)} /></Field>
        <Field label="Цена объекта до, ₸" className="sm:col-span-2"><NumberInput aria-label="Цена до" value={p.priceMax ?? null} onChange={(v) => set('priceMax', v ?? undefined)} /></Field>
        <Field label="Условия (по строке на пункт)" className="sm:col-span-2">
          <textarea aria-label="Условия" data-testid="fin-extra" className="min-h-24 w-full rounded-xl border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100" value={(p.extra ?? []).join('\n')} onChange={(e) => set('extra', e.target.value.split('\n'))} />
        </Field>

        {editGrids.map((g, gi) => (
          <GridEditor key={gi} index={gi} title={`Сетка ставок ${gi + 1}`} grid={g} rowKey="terms" onChange={(ng) => set('grids', editGrids.map((x, i) => (i === gi ? ng : x)))} onRemove={editGrids.length > 1 ? () => set('grids', editGrids.filter((_, i) => i !== gi)) : undefined} />
        ))}
        {p.kind === 'grid' && (
          <div className="sm:col-span-2"><Button onClick={() => set('grids', [...editGrids, { label: 'Новая сетка', income: 'confirmed', variant: 'standard', dp: [0.2], terms: [240], rates: [[0.18]] }])} data-testid="fin-add-grid"><Plus className="size-4" aria-hidden="true" /> Добавить сетку</Button></div>
        )}
        {p.kind === 'cascade' && (p.cascades ?? []).map((cc, ci) => (
          <GridEditor key={ci} index={ci} title={`Каскад: ${cc.object === 'ready' ? 'сданный' : 'ДДУ'} (строка — последний месяц ступени)`} grid={{ label: cc.object, dp: cc.dp, terms: cc.periods, rates: cc.rates }} rowKey="periods" noMeta onChange={(ng) => set('cascades', (p.cascades ?? []).map((x, i) => (i === ci ? { ...x, dp: ng.dp, periods: ng.terms, rates: ng.rates as number[][] } : x)))} />
        ))}
        {!['grid', 'cascade'].includes(p.kind) && <p className="text-xs text-slate-500 sm:col-span-2">Параметры вида «{KIND[p.kind] ?? p.kind}» (ставки, шаги, оценочный показатель) заданы каталогом и здесь не редактируются.</p>}

        {errs.length > 0 && <ul role="alert" data-testid="fin-program-errors" className="rounded-xl bg-rose-500/10 px-4 py-2 text-sm text-rose-200 ring-1 ring-rose-400/30 sm:col-span-2">{errs.map((e) => <li key={e}>{e}</li>)}</ul>}
      </form>
    </Modal>
  );
}

// ---------------- Редактор сетки ставок: срок × взнос ----------------
function GridEditor({ index, title, grid, rowKey, noMeta, onChange, onRemove }: { index: number; title: string; grid: Grid; rowKey: 'terms' | 'periods'; noMeta?: boolean; onChange: (g: Grid) => void; onRemove?: () => void }) {
  const rowName = rowKey === 'terms' ? 'срок до, мес.' : 'по месяц';
  const g = grid;
  const upd = (fn: (n: Grid) => void) => { const n = clone(g); fn(n); onChange(n); };
  return (
    <fieldset className="rounded-xl border border-white/10 p-3 sm:col-span-2" data-testid="fin-grid" data-grid={index}>
      <legend className="px-1 text-xs font-semibold tracking-wide text-slate-400">{title}</legend>
      {!noMeta && (
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          <Field label="Название сетки"><Input aria-label="Название сетки" value={g.label} onChange={(e) => upd((n) => { n.label = e.target.value; })} /></Field>
          <Field label="Доход"><Select aria-label="Доход" value={g.income ?? 'confirmed'} onChange={(e) => upd((n) => { n.income = e.target.value as Grid['income']; })} options={[{ value: 'confirmed', label: 'подтверждённый' }, { value: 'unconfirmed', label: 'без подтверждения' }]} /></Field>
          <Field label="Стадия объекта"><Select aria-label="Стадия объекта сетки" value={g.object ?? ''} placeholder="любая" onChange={(e) => upd((n) => { if (e.target.value) n.object = e.target.value as Grid['object']; else delete n.object; })} options={[{ value: 'ddu', label: 'ДДУ / pre-sales' }, { value: 'ready', label: 'сдан' }]} /></Field>
        </div>
      )}
      <div className="overflow-auto">
        <table className="border-collapse text-sm" aria-label={`Ставки: ${rowName} × взнос`}>
          <thead>
            <tr>
              <th className="px-1 pb-1 text-left text-[11px] font-semibold text-slate-500">{rowName} ↓ · взнос от, % →</th>
              {g.dp.map((d, c) => (
                <th key={c} className="px-1 pb-1">
                  <div className="flex items-center gap-1">
                    <NumberInput aria-label={`Взнос столбца ${c + 1}, %`} data-testid={`fin-dp-${index}-${c}`} className="h-8 !w-[4.5rem] px-2" value={toPct(d)} onChange={(v) => upd((n) => { n.dp[c] = fromPct(v) ?? 0; })} />
                    <button type="button" aria-label={`Удалить столбец ${c + 1}`} data-testid={`fin-del-col-${index}-${c}`} disabled={g.dp.length < 2} onClick={() => upd((n) => { n.dp.splice(c, 1); n.rates.forEach((r) => r.splice(c, 1)); })} className="grid size-6 place-items-center rounded text-slate-500 hover:text-rose-300 disabled:opacity-30"><Trash2 className="size-3.5" /></button>
                  </div>
                </th>
              ))}
              <th className="px-1 pb-1"><Button size="sm" data-testid={`fin-add-col-${index}`} onClick={() => upd((n) => { const last = n.dp[n.dp.length - 1] ?? 0; n.dp.push(Math.min(1, +(last + 0.1).toFixed(3))); n.rates.forEach((r) => r.push(r[r.length - 1] ?? null)); })}><Plus className="size-3.5" aria-hidden="true" /> столбец</Button></th>
            </tr>
          </thead>
          <tbody>
            {g.terms.map((t, r) => (
              <tr key={r}>
                <td className="px-1 py-0.5">
                  <div className="flex items-center gap-1">
                    <NumberInput aria-label={`${rowName}, строка ${r + 1}`} data-testid={`fin-term-${index}-${r}`} className="h-8 !w-20 px-2" value={t} onChange={(v) => upd((n) => { n.terms[r] = v ?? 0; })} />
                    <button type="button" aria-label={`Удалить строку ${r + 1}`} data-testid={`fin-del-row-${index}-${r}`} disabled={g.terms.length < 2} onClick={() => upd((n) => { n.terms.splice(r, 1); n.rates.splice(r, 1); })} className="grid size-6 place-items-center rounded text-slate-500 hover:text-rose-300 disabled:opacity-30"><Trash2 className="size-3.5" /></button>
                  </div>
                </td>
                {g.dp.map((_, c) => (
                  <td key={c} className="px-1 py-0.5"><NumberInput aria-label={`Ставка: строка ${r + 1}, столбец ${c + 1}, %`} data-testid={`fin-cell-${index}-${r}-${c}`} className={clsx("h-8 !w-[4.5rem] px-2", g.rates[r]?.[c] == null && 'border-dashed')} placeholder="—" value={toPct(g.rates[r]?.[c])} onChange={(v) => upd((n) => { n.rates[r][c] = fromPct(v); })} /></td>
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex gap-2">
        <Button size="sm" data-testid={`fin-add-row-${index}`} onClick={() => upd((n) => { const last = n.terms[n.terms.length - 1] ?? 0; n.terms.push(last + 12); n.rates.push([...(n.rates[n.rates.length - 1] ?? n.dp.map(() => null))]); })}><Plus className="size-3.5" aria-hidden="true" /> строка</Button>
        {onRemove && <Button size="sm" variant="ghost" onClick={onRemove} data-testid={`fin-remove-grid-${index}`}><Trash2 className="size-3.5" aria-hidden="true" /> Удалить сетку</Button>}
        <span className="ml-auto self-center text-[11px] text-slate-500">Ставка — первая строка, где срок ≤ значения; столбец — последний, где взнос ≥ значения. Пусто — нет ставки.</span>
      </div>
    </fieldset>
  );
}
