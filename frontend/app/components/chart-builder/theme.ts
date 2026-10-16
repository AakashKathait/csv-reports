'use client'
import { useSyncExternalStore } from 'react';

const DARK = '(prefers-color-scheme: dark)';

const subscribe = (onChange: () => void) => {
  const query = matchMedia(DARK);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Re-renders when the OS switches between light and dark mode. */
export const useColorScheme = () =>
  useSyncExternalStore(
    subscribe,
    () => (matchMedia(DARK).matches ? 'dark' : 'light'),
    () => 'light',
  );

/** Reads a theme token from globals.css, e.g. token('--foreground'). */
export const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** The app's --chart-1…5 series colors, in order. */
export const themeChartColors = () =>
  [1, 2, 3, 4, 5].map((i) => token(`--chart-${i}`)).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
