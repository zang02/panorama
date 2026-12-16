/* Вид последнего ввода: сенсорный или мышь. Нужен, чтобы не опираться на hover: на телефоне первое касание
   по квартире показывает план, второе открывает карточку. Слушатель ставится один раз на window. */
let last: string = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'mouse';

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { last = e.pointerType || last; }, { capture: true, passive: true });
}

/** Последнее взаимодействие было касанием (палец или стилус на сенсорном экране). */
export const lastInputIsTouch = (): boolean => last === 'touch';
/** Событие указателя пришло от пальца. */
export const isTouchEvent = (e: { pointerType?: string }): boolean => e.pointerType === 'touch';

/** Момент последнего нажатия по объекту в 3D: двойной тап по пустому месту сбрасывает камеру, по квартире — нет. */
let unitTapAt = 0;
export const markUnitTap = (): void => { unitTapAt = performance.now(); };
export const unitTappedSince = (t: number): boolean => unitTapAt >= t;
