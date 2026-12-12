/* «Инсталляция»: форма, цвет и подпись объекта задаются CSS-переменными (--obj-color, --obj-w/h/d, --obj-shape,
   --obj-glow, --obj-label), как в прототипе. Источники стиля по приоритету: customCss объекта, css-пресет, значения по умолчанию.
   Стили customCss сужаются до объекта классом .zhk-o-<id>. */
import { useEffect, useState } from 'react';
import type { EnvObject } from '../api/client';

export interface InstallationStyle {
  color: string;
  w: number;
  h: number;
  d: number;
  shape: 'box' | 'cylinder' | 'sphere' | 'cone' | 'torus';
  glow: number;
  label: string;
}

export const DEFAULT_INSTALLATION: InstallationStyle = { color: '#a855f7', w: 2, h: 4, d: 2, shape: 'box', glow: 0.3, label: '' };

const cssCache = new Map<string, Promise<string>>();
const DEFAULT_PRESET = 'css/objects/installation.css';

/** Текст css-пресета: путь вида «css/objects/x.css» относится к статике витрины (web/public). */
function fetchCss(path: string): Promise<string> {
  const url = /^(https?:)?\/\//.test(path) || path.startsWith('/') ? path : `${import.meta.env.BASE_URL}${path}`;
  const hit = cssCache.get(url);
  if (hit) return hit;
  const p = fetch(url).then((r) => (r.ok ? r.text() : '')).catch(() => '');
  cssCache.set(url, p);
  return p;
}

/** Сужает стили до одного объекта; метка получает тот же класс объекта. */
function scope(id: string, css: string): string {
  return css
    .replace(/\.zhk-inst-label\b/g, `.zhk-o-${id}.zhk-inst-label`)
    .replace(/\.zhk-inst(?![\w-])/g, `.zhk-o-${id}`);
}

function injectCss(id: string, text: string) {
  let s = document.getElementById(`zhk-css-${id}`);
  if (!s) {
    s = document.createElement('style');
    s.id = `zhk-css-${id}`;
    document.head.appendChild(s);
  }
  s.textContent = text;
}

function readVars(id: string): InstallationStyle {
  const el = document.createElement('div');
  el.className = `zhk-inst zhk-o-${id}`;
  el.style.cssText = 'position:absolute;left:-9999px;visibility:hidden';
  document.body.appendChild(el);
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const num = (n: string, d: number) => {
    const x = parseFloat(v(n));
    return Number.isFinite(x) ? x : d;
  };
  const shape = v('--obj-shape').replace(/['"]/g, '');
  const out: InstallationStyle = {
    color: v('--obj-color') || DEFAULT_INSTALLATION.color,
    w: num('--obj-w', DEFAULT_INSTALLATION.w),
    h: num('--obj-h', DEFAULT_INSTALLATION.h),
    d: num('--obj-d', DEFAULT_INSTALLATION.d),
    shape: (['box', 'cylinder', 'sphere', 'cone', 'torus'].includes(shape) ? shape : 'box') as InstallationStyle['shape'],
    glow: num('--obj-glow', DEFAULT_INSTALLATION.glow),
    label: v('--obj-label').replace(/^['"]|['"]$/g, ''),
  };
  el.remove();
  return out;
}

/** Стиль инсталляции из CSS: пресет, затем customCss; обновляется при смене любого из них. */
export function useInstallationStyle(e: Pick<EnvObject, 'id' | 'css' | 'customCss'>): InstallationStyle {
  const [style, setStyle] = useState<InstallationStyle>(DEFAULT_INSTALLATION);
  useEffect(() => {
    let alive = true;
    void fetchCss(e.css || DEFAULT_PRESET).then((preset) => {
      if (!alive) return;
      injectCss(e.id, scope(e.id, preset) + '\n' + scope(e.id, e.customCss ?? ''));
      setStyle(readVars(e.id));
    });
    return () => {
      alive = false;
    };
  }, [e.id, e.css, e.customCss]);
  return style;
}
