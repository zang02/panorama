/* Карточка объекта: планировка, параметры, ипотечные программы по названиям, форма заявки (POST /leads). */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Crosshair, X } from 'lucide-react';
import { ApiError, api, unwrap, type Unit } from '../../api/client';
import { formatArea, formatNumber, formatPerSqm, formatPriceShort, formatRub, unitKind } from '../../lib/format';
import { LocatorSVG, PlanSVG } from '../../lib/plan';
import { CATEGORY } from '../../lib/status';
import { useMortgagePrograms } from '../data';
import { useShowcase } from '../store';
import { IconButton, StatusBadge } from './common';

function Fact({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  return (
    <div className="rounded-xl bg-ink-950/50 px-3 py-2.5 ring-1 ring-white/5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 text-[15px] font-bold text-white" data-testid={testId}>{value}</div>
    </div>
  );
}

function leadError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return 'Слишком много заявок за короткое время. Подождите минуту и отправьте снова.';
    if (e.status === 422) return e.message || 'Проверьте имя и телефон.';
    if (e.status === 404) return 'Объект больше недоступен. Обновите страницу.';
    return e.message;
  }
  return 'Не удалось отправить заявку. Проверьте соединение.';
}

function LeadForm({ unit }: { unit: Unit }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [comment, setComment] = useState('');
  const send = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/leads', { body: { unitId: unit.id, name: name.trim(), phone: phone.trim(), comment: comment.trim() || null } })),
  });
  const input = 'w-full rounded-lg bg-ink-950/70 px-3 py-2.5 text-sm text-white ring-1 ring-white/10 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400';

  if (send.isSuccess) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-emerald-500/10 p-4 text-emerald-200 ring-1 ring-emerald-400/30" data-testid="lead-success" role="status">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
        <div>
          <div className="font-bold">Заявка отправлена</div>
          <div className="mt-0.5 text-sm text-emerald-200/80">Менеджер свяжется с вами по номеру {phone} и подтвердит просмотр.</div>
        </div>
      </div>
    );
  }
  return (
    <form
      className="space-y-2.5"
      data-testid="lead-form"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <input className={input} placeholder="Ваше имя" aria-label="Имя" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} data-testid="lead-name" maxLength={120} />
      <input className={input} placeholder="Телефон" aria-label="Телефон" autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="lead-phone" maxLength={30} />
      <textarea className={`${input} min-h-16 resize-none`} placeholder="Комментарий (необязательно)" aria-label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} data-testid="lead-comment" maxLength={1000} />
      {send.isError && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300 ring-1 ring-red-400/30" role="alert" data-testid="lead-error" data-status={send.error instanceof ApiError ? send.error.status : 0}>
          {leadError(send.error)}
        </p>
      )}
      <button
        type="submit"
        disabled={send.isPending}
        data-testid="lead-submit"
        className="w-full rounded-xl bg-indigo-500 py-3 text-[15px] font-bold text-white shadow-lg shadow-indigo-500/25 transition-colors hover:bg-indigo-400 disabled:opacity-60"
      >
        {send.isPending ? 'Отправляем…' : 'Оставить заявку'}
      </button>
      <p className="text-center text-[11px] text-slate-500">Нажимая кнопку, вы соглашаетесь на обработку персональных данных.</p>
    </form>
  );
}

export function UnitCard({ unit, onClose, onLocate }: { unit: Unit; onClose: () => void; onLocate: () => void }) {
  const building = useShowcase((s) => s.buildings.find((b) => b.id === unit.buildingId));
  const units = useShowcase((s) => s.units);
  const programs = useMortgagePrograms();
  const names = (unit.mortgage ?? []).map((id) => programs.data?.find((p) => p.id === id)?.name ?? id);
  const sold = unit.status === 'sold';

  return (
    <article className="flex flex-col gap-4" data-testid="unit-card" data-unit-id={unit.id}>
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{CATEGORY[unit.category].label} №{unit.number}</div>
          <h2 className="text-xl font-extrabold leading-tight text-white" data-testid="card-title">{unitKind(unit)}</h2>
          <div className="mt-1.5"><StatusBadge status={unit.status} /></div>
        </div>
        <IconButton label="Показать в 3D" onClick={onLocate} testId="card-locate"><Crosshair className="size-5" /></IconButton>
        <IconButton label="Закрыть карточку" onClick={onClose} testId="card-close"><X className="size-5" /></IconButton>
      </header>

      <PlanSVG unit={unit} />

      <div className="grid grid-cols-2 gap-2">
        <Fact label="Цена" value={formatPriceShort(unit.price)} testId="card-price" />
        <Fact label="За м²" value={formatPerSqm(unit.price, unit.area)} />
        <Fact label="Площадь" value={formatArea(unit.area)} testId="card-area" />
        <Fact label="Этаж" value={building ? `${unit.floor} из ${building.floors}` : unit.floor} />
        {unit.section != null && <Fact label="Секция" value={unit.section} testId="card-section" />}
        {unit.depth != null && <Fact label="Глубина" value={`${formatNumber(unit.depth, 1)} м`} testId="card-depth" />}
      </div>
      <div className="-mt-2 text-xs text-slate-500">{formatRub(unit.price)}{unit.category === 'apartment' ? ` · ${formatNumber(unit.area / Math.max(1, unit.rooms || 1), 1)} м² на комнату` : ''}</div>

      {(unit.view || unit.purpose) && (
        <div className="text-sm text-slate-300">
          {unit.purpose && <div><span className="text-slate-500">Назначение: </span>{unit.purpose}</div>}
          {unit.view && <div><span className="text-slate-500">Вид: </span>{unit.view}</div>}
        </div>
      )}

      {building && building.kind !== 'parking' && <LocatorSVG building={building} units={units} unit={unit} />}

      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Ипотечные программы</h3>
        <ul className="flex flex-wrap gap-1.5" data-testid="card-mortgage">
          {names.map((n) => (
            <li key={n} className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200 ring-1 ring-indigo-400/25">{n}</li>
          ))}
          {!names.length && <li className="text-sm text-slate-500">Нет доступных программ</li>}
        </ul>
      </section>

      <section className="border-t border-white/10 pt-4">
        {sold ? (
          <p className="rounded-xl bg-slate-500/10 px-4 py-3 text-sm text-slate-300 ring-1 ring-white/5">Объект продан. Оставьте заявку на другой — подберём похожие варианты.</p>
        ) : (
          <>
            <h3 className="mb-2.5 text-sm font-bold text-white">{unit.status === 'reserved' ? 'Объект в брони — встать в очередь' : 'Записаться на просмотр'}</h3>
            <LeadForm key={unit.id} unit={unit} />
          </>
        )}
      </section>
    </article>
  );
}
