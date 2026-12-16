/* Адреса бэкенда. В вебе всё по относительным путям (тот же origin, /api и /static проксирует шлюз).
   В оболочке Capacitor страница открыта с https://localhost, поэтому адрес сервера задаётся при сборке: VITE_API_BASE=https://zhk.example.kz */
export const SERVER_ORIGIN: string = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '');

/** Путь от корня сервера (/static/..., /api/v1/...) → адрес с учётом VITE_API_BASE. */
export const serverUrl = (path: string): string => (/^https?:\/\//.test(path) ? path : SERVER_ORIGIN + path);

/** Приложение собрано как оболочка Capacitor (VITE_NATIVE=1): hash-роутер, относительные пути ресурсов. */
export const IS_NATIVE_BUILD = import.meta.env.VITE_NATIVE === '1';
