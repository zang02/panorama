/* Действия витрины, общие для подписей в 3D, фильтров и навигации: очереди и соседние ЖК района. */
import { phaseBuildings } from '../lib/phases';
import { isSceneMode, useShowcase } from './store';
import { viewAt } from './scene/views';

/** Камера на квадрат очереди (вид в три четверти сверху). */
export function flyToPhase(phase: string, az = 35, el = 36, k = 1.1) {
  const st = useShowcase.getState();
  const list = phaseBuildings(st.buildings, phase);
  if (!list.length) return;
  const v = viewAt(list, az, el, k);
  st.flyTo(v.pos, v.target);
}

/** Клик по метке очереди: камера на квадрат и фильтр квартир по очереди (повторный клик по выбранной снимает фильтр). */
export function pickPhase(phase: string) {
  const st = useShowcase.getState();
  const only = st.filters.phases.length === 1 && st.filters.phases[0] === phase;
  if (only) {
    st.setFilters({ phases: [] });
    return;
  }
  st.setFilters({ phases: [phase] });
  if (isSceneMode(st.mode)) flyToPhase(phase);
}

/** Клик по метке соседнего ЖК: переключение на него (как выбор в окне ЖК). */
export function switchComplex(id: string) {
  const st = useShowcase.getState();
  if (st.complexId === id) return;
  st.setComplexId(id);
  const u = new URL(window.location.href);
  u.searchParams.set('complex', id);
  window.history.replaceState(window.history.state, '', u);
}
