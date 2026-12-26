import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  THEME_STORAGE_KEY,
  applyResolvedTheme,
  isThemePreference,
  nextThemePreference,
  readStoredTheme,
  resolveTheme,
  themeLabel,
  writeStoredTheme,
  type ThemePreference,
} from '../src/lib/theme.ts';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

test('theme preference defaults to system for new users', () => {
  assert.equal(THEME_STORAGE_KEY, 'manakmitra:v1:theme');
  assert.equal(readStoredTheme(memoryStorage()), 'system');
  assert.equal(readStoredTheme(null), 'system');
});

test('theme preference persists and survives invalid or legacy values', () => {
  const storage = memoryStorage();
  writeStoredTheme('dark', storage);
  assert.equal(storage.getItem(THEME_STORAGE_KEY), '"dark"');
  assert.equal(readStoredTheme(storage), 'dark');

  writeStoredTheme('light', storage);
  assert.equal(readStoredTheme(storage), 'light');

  const legacy = memoryStorage({ [THEME_STORAGE_KEY]: 'dark' });
  assert.equal(readStoredTheme(legacy), 'dark');

  const invalid = memoryStorage({ [THEME_STORAGE_KEY]: JSON.stringify('sepia') });
  assert.equal(readStoredTheme(invalid), 'system');

  const broken = memoryStorage({ [THEME_STORAGE_KEY]: '{not-json' });
  assert.equal(readStoredTheme(broken), 'system');
});

test('theme resolution follows the operating system only in System mode', () => {
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
});

test('theme toggle cycles through all three appearance options', () => {
  const seen: ThemePreference[] = ['system'];
  for (let i = 0; i < 3; i += 1) seen.push(nextThemePreference(seen[seen.length - 1]));
  assert.deepEqual(seen, ['system', 'light', 'dark', 'system']);
  assert.equal(themeLabel('light'), 'Light');
  assert.equal(themeLabel('dark'), 'Dark');
  assert.equal(themeLabel('system'), 'System');
  assert.equal(isThemePreference('dark'), true);
  assert.equal(isThemePreference('sepia'), false);
});

test('applying a theme toggles the root dark class and color scheme', () => {
  const classes = new Set<string>();
  const root = {
    classList: {
      toggle(name: string, force?: boolean) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
    },
    style: { colorScheme: '' },
  } as unknown as HTMLElement;

  applyResolvedTheme(root, 'dark');
  assert.equal(classes.has('dark'), true);
  assert.equal(root.style.colorScheme, 'dark');

  applyResolvedTheme(root, 'light');
  assert.equal(classes.has('dark'), false);
  assert.equal(root.style.colorScheme, 'light');
});

test('the initial HTML script applies the saved theme before React loads', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes("var key = 'manakmitra:v1:theme';"));
  assert.ok(html.includes('prefers-color-scheme: dark'));
  assert.ok(html.includes('root.classList.add(\'dark\')'));
  assert.ok(html.includes('name="color-scheme" content="light dark"'));
});

test('mobile navigation drawer regression: the Assistant rail still renders the mobile drawer', () => {
  const sidebar = readFileSync(new URL('../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');
  const railIndex = sidebar.indexOf('if (rail)');
  assert.ok(railIndex > 0, 'Sidebar must keep its rail branch for the AI Assistant page');
  assert.ok(sidebar.includes('id="app-mobile-navigation-drawer"'));
  assert.ok(sidebar.includes('role="dialog"'));
  assert.ok(sidebar.includes('aria-label="Navigation"'));

  // The shared mobile drawer must be rendered in the rail branch and in the standard branch.
  const drawerUsages = Array.from(sidebar.matchAll(/\{mobileDrawer\}/g), (match) => match.index ?? 0);
  assert.equal(drawerUsages.length, 2, 'mobileDrawer must render in both Sidebar modes');
  assert.ok(
    drawerUsages.some((index) => index > railIndex),
    'The rail branch must render the mobile navigation drawer',
  );
});

test('mobile navigation triggers expose dialog state and the Assistant drawer is separate', () => {
  const topbar = readFileSync(new URL('../src/components/layout/Topbar.tsx', import.meta.url), 'utf8');
  const assistant = readFileSync(new URL('../src/pages/AssistantPage.tsx', import.meta.url), 'utf8');
  const shell = readFileSync(new URL('../src/components/layout/AppShell.tsx', import.meta.url), 'utf8');

  assert.ok(topbar.includes('aria-controls="app-mobile-navigation-drawer"'));
  assert.ok(topbar.includes('aria-expanded={open}'));
  assert.ok(topbar.includes('h-11 w-11'));

  assert.ok(assistant.includes('aria-controls="app-mobile-navigation-drawer"'));
  assert.ok(assistant.includes('aria-expanded={outletContext?.navOpen ?? false}'));
  assert.ok(assistant.includes('aria-controls="assistant-history-drawer"'));
  assert.ok(assistant.includes('id="assistant-history-drawer"'));
  assert.ok(assistant.includes('h-11 w-11'));

  assert.ok(shell.includes('navOpen: mobileOpen'));
  assert.ok(shell.includes('document.body.style.overflow = \'hidden\''));
});
