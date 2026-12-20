import { NavLink, Navigate, Route, Routes } from 'react-router';
import clsx from 'clsx';
import { Building2, ClipboardList, Film, FolderOpen, History, Home, Landmark, LayoutGrid, LogOut, MapPin, Users } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from '../auth/store';
import { Button, Select, Spinner, ToastProvider } from '../ui';
import { useComplexes, useSelectedComplex } from './api';
import { LoginPage } from './pages/LoginPage';
import { ComplexesPage } from './pages/ComplexesPage';
import { BuildingsPage } from './pages/BuildingsPage';
import { UnitsPage } from './pages/UnitsPage';
import { EnvPage } from './pages/EnvPage';
import { AssetsPage } from './pages/AssetsPage';
import { RenderPage } from './pages/RenderPage';
import { LeadsPage } from './pages/LeadsPage';
import { MortgagePage } from './pages/MortgagePage';
import { AuditPage } from './pages/AuditPage';

type NavItem = { to: string; label: string; icon: ReactNode; adminOnly?: boolean };

const NAV: NavItem[] = [
  { to: '/admin/complexes', label: 'ЖК', icon: <Building2 className="size-4" /> },
  { to: '/admin/buildings', label: 'Корпуса', icon: <LayoutGrid className="size-4" /> },
  { to: '/admin/units', label: 'Квартиры', icon: <Home className="size-4" /> },
  { to: '/admin/env', label: 'Район', icon: <MapPin className="size-4" /> },
  { to: '/admin/assets', label: 'Файлы', icon: <FolderOpen className="size-4" /> },
  { to: '/admin/render', label: 'Рендер', icon: <Film className="size-4" /> },
  { to: '/admin/leads', label: 'Заявки', icon: <Users className="size-4" /> },
  { to: '/admin/finance', label: 'Ипотека', icon: <Landmark className="size-4" />, adminOnly: true },
  { to: '/admin/audit', label: 'Журнал', icon: <History className="size-4" />, adminOnly: true },
];

function Shell() {
  const { user, logout } = useAuth();
  const complexes = useComplexes();
  const { id, set } = useSelectedComplex();

  // Выбранного ЖК больше нет (удалён) — берём первый
  useEffect(() => {
    if (!complexes.data || complexes.isFetching) return;
    if (!id || !complexes.data.some((c) => c.id === id)) set(complexes.data[0]?.id ?? null);
  }, [complexes.data, complexes.isFetching, id, set]);

  return (
    <div className="flex h-full bg-ink-900 text-slate-100">
      <aside className="flex w-56 shrink-0 flex-col border-r border-white/10 bg-ink-950 p-3">
        <div className="flex items-center gap-2 px-2 py-3 text-lg font-extrabold">
          <ClipboardList className="size-5 text-indigo-400" aria-hidden="true" />
          Админка
        </div>
        <nav aria-label="Разделы" className="mt-2 flex flex-col gap-1">
          {NAV.filter((n) => !n.adminOnly || user?.role === 'admin').map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-indigo-400',
                  isActive ? 'bg-indigo-600/20 text-indigo-200' : 'text-slate-300 hover:bg-white/5',
                )
              }
            >
              {n.icon}
              {n.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-4 border-b border-white/10 px-6 py-3">
          <label className="flex items-center gap-2 text-sm text-slate-400">
            ЖК
            <Select
              aria-label="Текущий ЖК"
              className="w-64"
              value={id ?? ''}
              onChange={(e) => set(e.target.value || null)}
              options={(complexes.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            />
          </label>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span data-testid="who" className="text-slate-300">
              {user?.email} · <span className="font-semibold text-indigo-300">{user?.role === 'admin' ? 'админ' : 'редактор'}</span>
            </span>
            <Button size="sm" onClick={logout}>
              <LogOut className="size-4" aria-hidden="true" />
              Выйти
            </Button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto p-6">
          {complexes.isLoading ? (
            <Spinner showLabel />
          ) : (
            <Routes>
              <Route index element={<Navigate to="/admin/complexes" replace />} />
              <Route path="complexes" element={<ComplexesPage />} />
              <Route path="buildings" element={<BuildingsPage />} />
              <Route path="units" element={<UnitsPage />} />
              <Route path="env" element={<EnvPage />} />
              <Route path="assets" element={<AssetsPage />} />
              <Route path="render" element={<RenderPage />} />
              <Route path="leads" element={<LeadsPage />} />
              <Route path="finance" element={user?.role === 'admin' ? <MortgagePage /> : <Navigate to="/admin/complexes" replace />} />
              <Route path="audit" element={user?.role === 'admin' ? <AuditPage /> : <Navigate to="/admin/complexes" replace />} />
              <Route path="*" element={<Navigate to="/admin/complexes" replace />} />
            </Routes>
          )}
        </main>
      </div>
    </div>
  );
}

/** Админка: пока нет сессии (или сервер ответил 401 и сессия сброшена) — форма входа. */
export default function AdminApp() {
  const token = useAuth((s) => s.token);
  return <ToastProvider>{token ? <Shell /> : <LoginPage />}</ToastProvider>;
}
