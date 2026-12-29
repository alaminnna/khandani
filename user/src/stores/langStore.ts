'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Lang = 'bn' | 'en';

interface LangState {
  lang: Lang;
  setLang: (lang: Lang) => void;
  toggle: () => void;
}

export const useLangStore = create<LangState>()(
  persist(
    (set, get) => ({
      lang: 'bn',
      setLang: (lang) => {
        if (typeof document !== 'undefined') {
          document.documentElement.lang = lang;
          document.cookie = `kf_lang=${lang};path=/;max-age=31536000;SameSite=Lax`;
        }
        set({ lang });
      },
      toggle: () => {
        const next: Lang = get().lang === 'bn' ? 'en' : 'bn';
        get().setLang(next);
      },
    }),
    { name: 'kf_next_lang_v1' }
  )
);
