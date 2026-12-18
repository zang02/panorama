/* Выбор ЖК: кнопка с названием открывает окно со списком ЖК и полем «Название ЖК» (поиск).
   Десктоп — всплывающая панель под кнопкой, телефон — лист снизу на всю высоту. */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import clsx from 'clsx';
import { useSearchParams } from 'react-router';
import type { ComplexSummary } from '../../api/client';
import { useLayer } from '../../ui/layers';
import { shortComplexName } from '../../lib/phases';
import { useComplexes } from '../data';
import { useShowcase } from '../store';
import { useIsMobile } from './common';

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
/** Для поиска название без «ЖК» и кавычек: «life» находит «ЖК «Arena City Life»». */
const key = (s: string) => norm(shortComplexName(s));
const query = (q: string) => norm(q).replace(/[«»"]/g, '').replace(/(^|\s)жк(\s|$)/g, ' ').trim();

export const OTHER_GROUP = 'Другие ЖК';
const groupTitle = (d: string | null | undefined) =>
  !d ? OTHER_GROUP : d.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

/** Фильтр списка ЖК по названию (подстрока без учёта регистра, без «ЖК» и кавычек). */
export function filterComplexes(list: ComplexSummary[], q: string): ComplexSummary[] {
  const t = query(q);
  if (!t) return list;
  return list.filter((c) => key(c.name).includes(t));
}

/** Группы по району; ЖК без района — «Другие ЖК» в конце. */
export function groupComplexes(list: ComplexSummary[]): { title: string; items: ComplexSummary[] }[] {
  const by = new Map<string, ComplexSummary[]>();
  for (const c of list) {
    const t = groupTitle(c.district);
    by.set(t, [...(by.get(t) ?? []), c]);
  }
  const titles = [...by.keys()].sort((a, b) => (a === OTHER_GROUP ? 1 : b === OTHER_GROUP ? -1 : a.localeCompare(b, 'ru')));
  return titles.map((title) => ({ title, items: by.get(title)! }));
}

function Panel({ list, activeId, onPick, onClose, mobile, anchor }: {
  list: ComplexSummary[];
  activeId: string | null;
  onPick: (c: ComplexSummary) => void;
  onClose: () => void;
  mobile: boolean;
  anchor: DOMRect | null;
}) {
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const listId = useId();
  useLayer(true, onClose, panel);
  const groups = useMemo(() => groupComplexes(filterComplexes(list, q)), [list, q]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => setCursor(Math.max(0, flat.findIndex((c) => c.id === activeId))), [flat.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    panel.current?.querySelector(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);
  // клик вне окна закрывает
  useEffect(() => {
    const on = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (panel.current?.contains(t) || t.closest('[data-testid=complex-picker]')) return;
      onClose();
    };
    document.addEventListener('pointerdown', on, true);
    return () => document.removeEventListener('pointerdown', on, true);
  }, [onClose]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(flat.length - 1, c + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); const c = flat[cursor]; if (c) onPick(c); }
  };

  let idx = -1;
  const style: React.CSSProperties = mobile
    ? { top: 'calc(var(--sat) + 8px)', bottom: 0 }
    : { left: Math.max(8, Math.min(anchor?.left ?? 16, window.innerWidth - 396)), top: (anchor?.bottom ?? 60) + 8, width: 380, maxHeight: 'min(520px, calc(100vh - 100px))' };
  return createPortal(
    <>
      {mobile && <div className="fixed inset-0 z-[60] bg-black/50" aria-hidden />}
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Выбор ЖК"
        data-testid="complex-dialog"
        data-layout={mobile ? 'sheet' : 'popover'}
        onKeyDown={onKey}
        style={style}
        className={clsx('glass fixed z-[61] flex flex-col overflow-hidden shadow-2xl', mobile ? 'inset-x-0 rounded-t-3xl' : 'rounded-2xl')}
      >
        <div className={clsx('flex items-center gap-2 p-3', mobile && 'pt-4')}>
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={input}
              value={q}
              onChange={(e) => { setQ(e.target.value); setCursor(0); }}
              placeholder="Название ЖК"
              aria-label="Название ЖК"
              aria-controls={listId}
              aria-activedescendant={flat[cursor] ? `${listId}-${flat[cursor].id}` : undefined}
              data-testid="complex-search"
              autoComplete="off"
              spellCheck={false}
              className="h-11 w-full rounded-xl bg-ink-950/70 pl-9 pr-3 text-[15px] text-white ring-1 ring-white/10 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </label>
          {mobile && (
            <button type="button" onClick={onClose} aria-label="Закрыть" data-testid="complex-close" className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/10">
              <X className="size-5" />
            </button>
          )}
        </div>
        <div id={listId} role="listbox" aria-label="Жилые комплексы" data-testid="complex-list" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" style={mobile ? { paddingBottom: 'calc(var(--sab) + 12px)' } : undefined}>
          {flat.length === 0 && <div className="px-3 py-6 text-center text-sm text-slate-400" data-testid="complex-empty">Ничего не найдено</div>}
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title} data-testid="complex-group" data-group={g.title}>
              <div className="px-3 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">{g.title}</div>
              {g.items.map((c) => {
                idx++;
                const i = idx;
                const active = c.id === activeId;
                return (
                  <div
                    key={c.id}
                    id={`${listId}-${c.id}`}
                    role="option"
                    aria-selected={active}
                    data-index={i}
                    data-testid="complex-option"
                    data-complex-id={c.id}
                    data-active={i === cursor ? '1' : '0'}
                    onClick={() => onPick(c)}
                    onMouseMove={() => setCursor(i)}
                    className={clsx('flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2', i === cursor ? 'bg-white/10' : '', active && 'ring-1 ring-indigo-400/60')}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-bold text-white">{c.name}</span>
                      <span className="block text-xs text-slate-400" data-testid="complex-free">свободно {c.freeCount} из {c.unitCount}</span>
                    </span>
                    {active && <Check className="size-4 shrink-0 text-indigo-300" aria-label="Текущий ЖК" />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </>,
    document.body,
  );
}

export function ComplexPicker() {
  const complexes = useComplexes();
  const complexId = useShowcase((s) => s.complexId);
  const setComplexId = useShowcase((s) => s.setComplexId);
  const [, setParams] = useSearchParams();
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const list = complexes.data ?? [];
  const current = list.find((c) => c.id === complexId);
  if (list.length < 2) return <div className="truncate text-sm font-semibold text-slate-300" data-testid="complex-name">{list[0]?.name}</div>;
  const close = () => { setOpen(false); btn.current?.focus(); };
  const pick = (c: ComplexSummary) => {
    setOpen(false);
    btn.current?.focus();
    if (c.id === complexId) return;
    setComplexId(c.id);
    setParams((p) => { p.set('complex', c.id); return p; });
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        data-testid="complex-picker"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => { setAnchor(btn.current?.getBoundingClientRect() ?? null); if (!open) void complexes.refetch(); setOpen((o) => !o); }}
        className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-ink-950/70 px-2.5 py-1.5 text-left text-sm font-semibold text-white ring-1 ring-white/10 hover:ring-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        <span className="min-w-0 truncate" data-testid="complex-name">{current?.name ?? '…'}</span>
        <ChevronDown className="size-4 shrink-0 text-slate-400" aria-hidden />
      </button>
      {open && <Panel list={list} activeId={complexId} onPick={pick} onClose={close} mobile={mobile} anchor={anchor} />}
    </>
  );
}
