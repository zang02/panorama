/* Заглушка админки. Наполняет агент админки (src/admin/**). */
export default function AdminApp() {
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-extrabold">Админка</h1>
      <p className="mt-2 text-slate-400">Каркас: вход, ЖК, корпуса, квартиры, район, файлы, рендер.</p>
    </main>
  );
}
