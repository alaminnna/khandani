import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AdminLang = 'bn' | 'en';

interface LangState {
  lang: AdminLang;
  setLang: (lang: AdminLang) => void;
  toggle: () => void;
}

export const useLangStore = create<LangState>()(
  persist(
    (set, get) => ({
      lang: 'bn',
      setLang: (lang) => set({ lang }),
      toggle: () => set({ lang: get().lang === 'bn' ? 'en' : 'bn' }),
    }),
    { name: 'kf_admin_lang_v1' }
  )
);

export function useIsEn(): boolean {
  return useLangStore((s) => s.lang === 'en');
}
