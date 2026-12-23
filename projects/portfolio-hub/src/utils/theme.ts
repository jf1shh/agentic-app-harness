export type Theme = 'dark' | 'light';

// Same key and values as jaredfisher.dev, which shares this origin, so a visitor's choice carries over.
const KEY = 'theme';

export function initialTheme(): Theme {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch { /* storage blocked: follow the system setting */ }
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function rememberTheme(theme: Theme): void {
  try { localStorage.setItem(KEY, theme); } catch { /* storage blocked: the choice lasts for this visit */ }
}
