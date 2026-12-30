'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UserThemeState {
  theme: 'light' | 'dark';
  hasExplicitChoice: boolean;
  toggle: () => void;
  setTheme: (t: 'light' | 'dark') => void;
}

function applyUserTheme(t: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', t === 'dark');
  document.documentElement.style.colorScheme = t;
}

function readInitialTheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined') {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }
  return 'light';
}

export const useUserThemeStore = create<UserThemeState>()(
  persist(
    (set, get) => ({
      theme: readInitialTheme(),
      hasExplicitChoice: false,
      toggle: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark';
        applyUserTheme(next);
        set({ theme: next, hasExplicitChoice: true });
      },
      setTheme: (t) => {
        applyUserTheme(t);
        set({ theme: t, hasExplicitChoice: true });
      },
    }),
    {
      name: 'kf_user_theme_v1',
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        // Never overwrite inline <head> theme on first visit when no explicit choice was saved
        if (state.hasExplicitChoice && (state.theme === 'dark' || state.theme === 'light')) {
          applyUserTheme(state.theme);
        } else if (typeof document !== 'undefined') {
          const domTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
          state.theme = domTheme;
        }
      },
    }
  )
);
