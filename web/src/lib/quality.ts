/* Качество 3D: профили low/mid/high, режим «экономия», автоматическое снижение по FPS (на телефонах и планшетах).
   Параметр адреса ?q=low|mid|high фиксирует уровень (авто-снижение выключено). На десктопе по умолчанию high и без авто-снижения. */
import { create } from 'zustand';

export type Level = 'low' | 'mid' | 'high';
export type Pref = 'auto' | Level;

export interface Profile {
  /** Верхняя граница devicePixelRatio. */
  dpr: number;
  /** Тени солнца и размер карты теней. */
  shadows: boolean;
  shadowMap: number;
  /** Карты нормалей у фото-текстур. */
  normals: boolean;
  /** Доля деревьев и уличных машин от полного набора. */
  density: number;
  /** Сглаживание задаётся при создании контекста WebGL и позже не меняется. */
  antialias: boolean;
}

const LEVELS: Level[] = ['low', 'mid', 'high'];
const isLevel = (v: unknown): v is Level => v === 'low' || v === 'mid' || v === 'high';

export const isCoarseDevice = (): boolean =>
  typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

/** Профиль уровня; на мобильных dpr не выше 1.5, на десктопе — как раньше (до 1.75). */
export function profileOf(level: Level, eco: boolean, mobile: boolean): Profile {
  const base: Profile =
    level === 'high' ? { dpr: mobile ? 1.5 : 1.75, shadows: true, shadowMap: 2048, normals: true, density: 1, antialias: true }
    : level === 'mid' ? { dpr: mobile ? 1.25 : 1.5, shadows: true, shadowMap: 1024, normals: true, density: 0.7, antialias: true }
    : { dpr: 1, shadows: false, shadowMap: 512, normals: false, density: 0.4, antialias: !mobile };
  if (!eco) return base;
  // «Экономия»: текстуры 1k без нормалей, лёгкие тени, пониженная плотность
  return { ...base, dpr: Math.min(base.dpr, 1.25), shadows: base.shadows, shadowMap: Math.min(base.shadowMap, 512), normals: false, density: Math.min(base.density, 0.6) };
}

function readParams() {
  if (typeof location === 'undefined') return {} as Record<string, string | null>;
  const q = new URLSearchParams((location.search + '&' + (location.hash.split('?')[1] ?? '')).replace(/^\?/, ''));
  return { q: q.get('q'), eco: q.get('eco') };
}
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } },
};

interface QState {
  mobile: boolean;
  pref: Pref;
  /** Текущий уровень: при pref=auto меняется по FPS. */
  level: Level;
  eco: boolean;
  /** Закреплён параметром ?q= (настройка из меню его не сохраняет). */
  forced: boolean;
  /** Сколько раз качество снижено автоматически (для проверок и отладки). */
  drops: number;
  setPref: (p: Pref) => void;
  setEco: (v: boolean) => void;
  /** Автоснижение на ступень; false, если ниже некуда или авто выключено. */
  degrade: () => boolean;
}

function initial(): Pick<QState, 'mobile' | 'pref' | 'level' | 'eco' | 'forced'> {
  const mobile = isCoarseDevice();
  const { q, eco } = readParams();
  if (isLevel(q)) return { mobile, pref: q, level: q, eco: eco === '1' || store.get('zhk.eco') === '1', forced: true };
  const saved = store.get('zhk.q');
  const pref: Pref = isLevel(saved) ? saved : 'auto';
  return { mobile, pref, level: pref === 'auto' ? (mobile ? 'mid' : 'high') : pref, eco: eco === '1' || store.get('zhk.eco') === '1', forced: false };
}

export const useQuality = create<QState>((set, get) => ({
  ...initial(),
  drops: 0,
  setPref: (pref) => {
    if (!get().forced) store.set('zhk.q', pref);
    set({ pref, forced: false, level: pref === 'auto' ? (get().mobile ? 'mid' : 'high') : pref });
  },
  setEco: (eco) => {
    store.set('zhk.eco', eco ? '1' : '0');
    set({ eco });
  },
  degrade: () => {
    const s = get();
    // авто-снижение только в режиме «Авто» на мобильных; на десктопе профиль не меняется сам
    if (s.pref !== 'auto' || !s.mobile) return false;
    const i = LEVELS.indexOf(s.level);
    if (i <= 0) return false;
    set({ level: LEVELS[i - 1], drops: s.drops + 1 });
    return true;
  },
}));

export const currentProfile = (s = useQuality.getState()): Profile => profileOf(s.level, s.eco, s.mobile);

/** Профиль для React: пересчитывается при смене уровня или режима «экономия». */
export function useProfile(): Profile & { level: Level; eco: boolean } {
  const level = useQuality((s) => s.level);
  const eco = useQuality((s) => s.eco);
  const mobile = useQuality((s) => s.mobile);
  return { ...profileOf(level, eco, mobile), level, eco };
}

(window as unknown as Record<string, unknown>).__quality = useQuality;
