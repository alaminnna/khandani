import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AdminUser } from '@/types/api';

interface AuthState {
  token: string | null;
  user: AdminUser | null;
  sessionExpired: boolean;
  login: (token: string, user: AdminUser) => void;
  setSessionExpired: (expired: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      sessionExpired: false,
      login: (token, user) => set({ token, user, sessionExpired: false }),
      setSessionExpired: (sessionExpired) => set({ sessionExpired }),
      logout: () => {
        set({ token: null, user: null, sessionExpired: false });
        try {
          if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            navigator.serviceWorker.controller?.postMessage({ type: 'CLEAR_CACHES' });
          }
          if (typeof caches !== 'undefined') {
            caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {});
          }
        } catch {
          // ignore cache cleanup failures
        }
      },
    }),
    {
      name: 'kf_admin_auth_v1',
      partialize: (state) => ({ token: state.token, user: state.user }),
    }
  )
);
