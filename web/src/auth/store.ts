/* Сессия админки: JWT в sessionStorage (закрыл вкладку — вышел). Роли: admin, editor. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { components } from '../api/schema';
import { serverUrl } from '../lib/base';

type User = components['schemas']['User'];

type AuthState = {
  token: string | null;
  user: User | null;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
  isAdmin: () => boolean;
};

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      async login(email, password) {
        // fetch напрямую, без клиента API: клиент сам зависит от этого стора
        const res = await fetch(serverUrl('/api/v1/auth/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(res.status === 401 ? 'Неверный email или пароль' : (j.error?.message ?? 'Не удалось войти'));
        set({ token: j.token, user: j.user });
        return j.user as User;
      },
      logout() {
        set({ token: null, user: null });
      },
      isAdmin: () => get().user?.role === 'admin',
    }),
    { name: 'zhk-auth', storage: createJSONStorage(() => sessionStorage), partialize: (s) => ({ token: s.token, user: s.user }) },
  ),
);
