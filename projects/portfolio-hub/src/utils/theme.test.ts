import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialTheme, rememberTheme } from './theme';

const systemPrefersLight = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Try to break it: day and night mode', () => {
  it('Given a choice made on jaredfisher.dev, When the page opens, Then it wins over the system setting', () => {
    systemPrefersLight(true);
    localStorage.setItem('theme', 'dark');
    expect(initialTheme()).toBe('dark');
  });

  it('Given no valid choice, When the page opens, Then it follows the system setting', () => {
    localStorage.setItem('theme', 'purple');
    systemPrefersLight(true);
    expect(initialTheme()).toBe('light');
    systemPrefersLight(false);
    expect(initialTheme()).toBe('dark');
  });

  it('Given a new choice, When it is remembered, Then the next visit opens with it', () => {
    systemPrefersLight(false);
    rememberTheme('light');
    expect(initialTheme()).toBe('light');
  });

  it('Given blocked storage, When the theme is read or saved, Then nothing throws', () => {
    systemPrefersLight(true);
    const deny = () => { throw new DOMException('denied', 'SecurityError'); };
    vi.stubGlobal('localStorage', { getItem: deny, setItem: deny, clear: () => undefined });
    expect(initialTheme()).toBe('light');
    expect(() => rememberTheme('dark')).not.toThrow();
  });
});
