/* Заглушка витрины: проверяет связку с API. Наполняет агент витрины (src/showcase/**). */
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '../api/client';

export default function ShowcasePage() {
  const complexes = useQuery({ queryKey: ['complexes'], queryFn: async () => unwrap(await api.GET('/complexes')) });
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-extrabold">Выбор квартиры</h1>
      <p className="mt-2 text-slate-400">Каркас витрины. 3D-сцена появится здесь.</p>
      <ul className="mt-6 space-y-2" data-testid="complex-list">
        {complexes.data?.map((c) => (
          <li key={c.id} className="glass rounded-xl px-4 py-3">
            <span className="font-semibold">{c.name}</span>
            <span className="ml-3 text-sm text-slate-400">
              корпусов {c.buildingCount}, свободно {c.freeCount} из {c.unitCount}
            </span>
          </li>
        ))}
      </ul>
      {complexes.isError && <p className="mt-4 text-red-400">Не удалось загрузить ЖК: {String(complexes.error)}</p>}
    </main>
  );
}
