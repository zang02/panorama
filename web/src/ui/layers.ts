/* Слои поверх страницы (окна, шторки, поповеры): Esc закрывает только верхний слой, фокус не уходит за окно. */
import { useEffect, useRef, type RefObject } from 'react';

const stack: symbol[] = [];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Видимые элементы, на которые можно перейти по Tab. */
export function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
}

/**
 * Регистрирует слой: пока active, Esc вызывает onEscape, если слой верхний.
 * trapRef — держать Tab внутри элемента (модальные окна).
 */
export function useLayer(active: boolean, onEscape: () => void, trapRef?: RefObject<HTMLElement | null>) {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });

  useEffect(() => {
    if (!active) return;
    const me = Symbol('layer');
    stack.push(me);
    const isTop = () => stack[stack.length - 1] === me;
    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        escape.current();
        return;
      }
      const root = trapRef?.current;
      if (e.key !== 'Tab' || !root) return;
      const items = focusableIn(root);
      if (items.length === 0) {
        e.preventDefault();
        root.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (e.shiftKey && (current === first || !root.contains(current))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (current === last || !root.contains(current))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(me), 1);
    };
  }, [active, trapRef]);
}

let locks = 0;

/** Запрещает прокрутку страницы под модальным окном (с учётом вложенных окон). */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    locks += 1;
    document.body.style.overflow = 'hidden';
    return () => {
      locks -= 1;
      if (locks === 0) document.body.style.overflow = '';
    };
  }, [active]);
}

/** Возвращает фокус элементу, который был активен до открытия слоя. */
export function useRestoreFocus(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && document.contains(before)) before.focus();
    };
  }, [active]);
}
