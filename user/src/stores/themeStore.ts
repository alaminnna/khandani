'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UserThemeState {
  theme: 'light' | 'dark';
  toggle: () => void;
  setTheme: (t: 'light' | 'dark') => void;
}

function applyUserTheme(t: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', t === 'dark');
}

export const useUserThemeStore = create<UserThemeState>()(
  persist(
    (set, get) => ({
      theme: 'light',
      toggle: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark';
        applyUserTheme(next);
        set({ theme: next });
      },
      setTheme: (t) => {
        applyUserTheme(t);
        set({ theme: t });
      },
    }),
    {
      name: 'kf_user_theme_v1',
      onRehydrateStorage: () => (state) => {
        if (state?.theme) applyUserTheme(state.theme);
      },
    }
  )
);
