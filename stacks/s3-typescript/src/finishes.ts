// Отделки и цены по отделкам (контракт 1.3). Порт contract/tools/finishes.py; каталог — contract/finishes.json.
import { readFileSync } from 'node:fs';
import { config, computeMortgage } from './lib.ts';

export const finishesCatalog = JSON.parse(readFileSync(config.finishesPath, 'utf8')) as { finishes: { id: string; surcharge: number }[] } & Record<string, unknown>;
export const envCatalog = JSON.parse(readFileSync(config.envCatalogPath, 'utf8')) as { types: Record<string, unknown> } & Record<string, unknown>;
const SUR: Record<string, number> = Object.fromEntries(finishesCatalog.finishes.map((f) => [f.id, f.surcharge]));
export const FINISH_IDS: string[] = finishesCatalog.finishes.map((f) => f.id);
export const ENV_TYPES: string[] = Object.keys(envCatalog.types);

export const r1 = (v: number) => Math.floor(v * 10 + 0.5) / 10;
export const defaultFinishes = (kind: string) => (kind === 'residential' ? [...FINISH_IDS] : []);
export const offered = (b: { kind?: string; finishes?: string[] | null }) => (b.finishes ? [...b.finishes] : defaultFinishes(b.kind ?? 'residential'));

type FB = { kind?: string; finishes?: string[] | null; finishMix?: number | null };
const roundHalfEven = (v: number) => { const f = Math.floor(v), d = v - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1; };
/** Контракт 1.6: finishMix — доля квартир, продаваемых только в последней отделке; выбор (idx + 5·этаж) mod 12 < round(finishMix·12). */
export function unitFinish(b: FB, floor: number, idx: number): string | null {
  const fs = offered(b);
  if (b.finishMix == null || fs.length < 2) return null;
  return (idx + 5 * floor) % 12 < roundHalfEven(Number(b.finishMix) * 12) ? fs[fs.length - 1] : fs[0];
}

/** Цена по умолчанию в первой отделке корпуса (с finishMix — в отделке квартиры). */
export function firstPrice(b: FB, roughPrice: number, area: number, floor?: number, idx?: number) {
  const fs = offered(b);
  const uf = floor != null && idx != null ? unitFinish(b, floor, idx) : null;
  const f0 = uf ?? fs[0];
  if (!f0 || SUR[f0] === 0) return roughPrice;
  return r1(roughPrice + SUR[f0] * area);
}

export function finishPrices(u: { category: string; price: number; area: number; floor?: number; idx?: number }, b: FB): Record<string, number> | null {
  const fs = offered(b);
  if (u.category !== 'apartment' || !fs.length) return null;
  const uf = u.floor != null && u.idx != null ? unitFinish(b, u.floor, u.idx) : null;
  if (uf) return { [uf]: u.price };
  const s0 = SUR[fs[0]];
  return Object.fromEntries(fs.map((f) => [f, r1(u.price + (SUR[f] - s0) * u.area)]));
}

/** Read-only поля Unit: finishPrices и mortgageByFinish. */
export function finishFields(u: { category: string; price: number; area: number; rooms: number; floor?: number; idx?: number }, b: FB | undefined) {
  const fp = b ? finishPrices(u, b) : null;
  return {
    finishPrices: fp,
    mortgageByFinish: fp ? Object.fromEntries(Object.entries(fp).map(([f, p]) => [f, computeMortgage({ ...u, price: p })])) : null,
  };
}
