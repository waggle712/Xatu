'use client';

import { useCallback, useEffect, useState } from 'react';
import { THEME_KEY as KEY } from './theme-script';

export type Theme = 'light' | 'dark' | 'system';

const dark = () => window.matchMedia('(prefers-color-scheme: dark)');
const apply = (t: Theme) => {
  document.documentElement.dataset.theme =
    t === 'dark' || (t === 'system' && dark().matches) ? 'dark' : 'light';
};
const saved = (): Theme => {
  const t = localStorage.getItem(KEY);
  return t === 'light' || t === 'dark' ? t : 'system';
};

/** Light, dark, or whatever the computer uses. Remembered on this computer only. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>('system');
  useEffect(() => {
    const read = () => {
      setTheme(saved());
      apply(saved());
    };
    read();
    const media = dark();
    media.addEventListener('change', read);
    // Another tab, or another control on this page.
    window.addEventListener('storage', read);
    window.addEventListener('varor-theme', read);
    return () => {
      media.removeEventListener('change', read);
      window.removeEventListener('storage', read);
      window.removeEventListener('varor-theme', read);
    };
  }, []);
  const change = useCallback((t: Theme) => {
    if (t === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
    window.dispatchEvent(new Event('varor-theme'));
  }, []);
  return [theme, change];
}
