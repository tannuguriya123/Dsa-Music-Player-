import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { keyValueStorage } from '../services/keyValueStorage';

type ThemeStore = {
  isNight: boolean;
  toggleTheme: () => void;
};

export const useThemeStore = create<ThemeStore>()(
  persist(
    (set) => ({
      isNight: true,
      toggleTheme: () => set((state) => ({ isNight: !state.isNight })),
    }),
    {
      name: 'dsa-theme-settings',
      storage: createJSONStorage(() => keyValueStorage),
      partialize: (state) => ({ isNight: state.isNight }) as ThemeStore,
    }
  )
);
