import { useCallback, useEffect, useState } from 'react';

import { STORAGE_KEYS } from '@/config/constants';
import type { ThemeMode } from '@/types/settings';

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEYS.theme);
    return saved === 'monochrome' ? 'monochrome' : 'electric';
  } catch {
    return 'electric';
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'electric' ? 'monochrome' : 'electric'));
  }, []);

  return { theme, setTheme, toggleTheme };
}
