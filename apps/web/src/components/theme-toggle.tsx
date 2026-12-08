'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { onRovingKeys } from '@/components/ui';

type Theme = 'light' | 'dark';
const KEY = 'fos.theme';
/** Runs before the first paint (see app/layout.tsx), so a chosen theme never flashes the other one. */
export const THEME_BOOT = `try{var t=localStorage.getItem('${KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

/** Light or dark, remembered per browser; until chosen, the system setting decides. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    const chosen = document.documentElement.dataset.theme as Theme | undefined;
    setTheme(chosen ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  }, []);
  const pick = (t: Theme) => {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem(KEY, t); } catch { /* storage unavailable: the choice lasts this visit */ }
  };
  return (
    <div role="radiogroup" aria-label="Theme" onKeyDown={onRovingKeys} className="groove flex h-10 items-center gap-0.5 rounded-full p-1">
      {(['light', 'dark'] as const).map((t) => {
        const on = theme === t;
        const Icon = t === 'light' ? Sun : Moon;
        return (
          <button key={t} type="button" role="radio" aria-checked={on} tabIndex={on || (theme == null && t === 'light') ? 0 : -1} aria-label={t === 'light' ? 'Light theme' : 'Dark theme'} title={t === 'light' ? 'Light theme' : 'Dark theme'} onClick={() => pick(t)}
            className={`flex size-8 items-center justify-center rounded-full transition-colors ${on ? 'btn-ink' : 'text-muted hover:text-ink'}`}>
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
