import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/manrope';
import './styles.css';

// Витрина и админка — отдельные чанки: покупатель не скачивает код админки
const ShowcasePage = lazy(() => import('./showcase/ShowcasePage'));
const AdminApp = lazy(() => import('./admin/AdminApp'));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true, retry: 1 } },
});

function Splash() {
  return (
    <div className="grid h-full place-items-center text-slate-400" role="status">
      <div className="flex items-center gap-3">
        <span className="size-3 animate-pulse rounded-full bg-indigo-500" />
        Загрузка…
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="grid h-full place-items-center">
      <div className="text-center">
        <p className="text-5xl font-extrabold text-indigo-400">404</p>
        <p className="mt-2 text-slate-300">Такой страницы нет</p>
        <Link to="/" className="mt-6 inline-block rounded-xl bg-indigo-600 px-4 py-2 font-semibold hover:bg-indigo-500">
          К выбору квартиры
        </Link>
      </div>
    </div>
  );
}

const router = createBrowserRouter(
  [
    { path: '/', element: <Suspense fallback={<Splash />}><ShowcasePage /></Suspense> },
    { path: '/admin/*', element: <Suspense fallback={<Splash />}><AdminApp /></Suspense> },
    { path: '*', element: <NotFound /> },
  ],
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') },
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
