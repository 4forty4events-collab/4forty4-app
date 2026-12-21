import { Appearance, Platform } from 'react-native';

// Light or dark, decided once as the app starts. Every stylesheet in the app is built from
// the tokens at load, so switching reloads the page instead of re-rendering everything.
// Web: Light by default, with Dark and Match device in Settings. Native follows the device.
export const THEME_KEY = 'app.theme'; // 'light' | 'dark' | 'system' (public/index.html reads it too)

export function themeChoice() {
  if (Platform.OS !== 'web') return 'system';
  try {
    const v = window.localStorage.getItem(THEME_KEY);
    return v === 'dark' || v === 'system' ? v : 'light';
  } catch { return 'light'; }
}

export function setThemeChoice(v) {
  if (Platform.OS !== 'web' || v === themeChoice()) return;
  try { window.localStorage.setItem(THEME_KEY, v); window.location.reload(); } catch {}
}

function resolve() {
  const choice = themeChoice();
  if (choice !== 'system') return choice;
  try { return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export const scheme = resolve();
export const isDark = scheme === 'dark';
