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

/** Цена по умолчанию в первой отделке корпуса. */
export function firstPrice(b: { kind?: string; finishes?: string[] | null }, roughPrice: number, area: number) {
  const fs = offered(b);
  if (!fs.length || SUR[fs[0]] === 0) return roughPrice;
  return r1(roughPrice + SUR[fs[0]] * area);
}

export function finishPrices(u: { category: string; price: number; area: number }, b: { kind?: string; finishes?: string[] | null }): Record<string, number> | null {
  const fs = offered(b);
  if (u.category !== 'apartment' || !fs.length) return null;
  const s0 = SUR[fs[0]];
  return Object.fromEntries(fs.map((f) => [f, r1(u.price + (SUR[f] - s0) * u.area)]));
}

/** Read-only поля Unit: finishPrices и mortgageByFinish. */
export function finishFields(u: { category: string; price: number; area: number; rooms: number }, b: { kind?: string; finishes?: string[] | null } | undefined) {
  const fp = b ? finishPrices(u, b) : null;
  return {
    finishPrices: fp,
    mortgageByFinish: fp ? Object.fromEntries(Object.entries(fp).map(([f, p]) => [f, computeMortgage({ ...u, price: p })])) : null,
  };
}
