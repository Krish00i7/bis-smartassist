/**
 * Appearance preference logic. The selected theme is stored in localStorage and
 * defaults to the operating system preference. No database column is used.
 */

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'manakmitra:v1:theme';

export const THEME_OPTIONS: { value: ThemePreference; label: string; description: string }[] = [
  { value: 'light', label: 'Light', description: 'Light backgrounds and dark text.' },
  { value: 'dark', label: 'Dark', description: 'Dark navy backgrounds and light text.' },
  { value: 'system', label: 'System', description: 'Match your device appearance setting.' },
];

const CYCLE: ThemePreference[] = ['system', 'light', 'dark'];

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

type StorageLike = Pick<Storage, 'getItem'> | null | undefined;

/** Reads the saved preference. Missing or invalid values fall back to System. */
export function readStoredTheme(storage: StorageLike = typeof window !== 'undefined' ? window.localStorage : null): ThemePreference {
  try {
    const raw = storage?.getItem(THEME_STORAGE_KEY);
    if (!raw) return 'system';
    // Accept both JSON strings ("dark") and legacy plain values (dark).
    let parsed: unknown = raw;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = raw;
    }
    return isThemePreference(parsed) ? parsed : 'system';
  } catch {
    return 'system';
  }
}

type WritableStorageLike = Pick<Storage, 'setItem'> | null | undefined;

export function writeStoredTheme(
  preference: ThemePreference,
  storage: WritableStorageLike = typeof window !== 'undefined' ? window.localStorage : null,
): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, JSON.stringify(preference));
  } catch {
    // Storage can be full or blocked (private mode). The theme still works in memory.
  }
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function nextThemePreference(current: ThemePreference): ThemePreference {
  const index = CYCLE.indexOf(current);
  return CYCLE[(index + 1) % CYCLE.length];
}

export function themeLabel(preference: ThemePreference): string {
  return THEME_OPTIONS.find((option) => option.value === preference)?.label ?? 'System';
}

/** Applies the resolved appearance to the document root before React paints. */
export function applyResolvedTheme(root: HTMLElement, resolved: ResolvedTheme): void {
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
}

export function updateThemeColorMeta(resolved: ResolvedTheme): void {
  const meta = document.getElementById('theme-color-meta');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#080f1e' : '#1f52e0');
}
