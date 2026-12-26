import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { THEME_OPTIONS, nextThemePreference, themeLabel, type ThemePreference } from '../../lib/theme';
import { useTheme } from '../../context/ThemeContext';
import { cn } from '../../lib/cn';

const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

interface ThemeToggleProps {
  className?: string;
}

/**
 * Compact header toggle. It cycles System → Light → Dark, names the current
 * option in its accessible label, and meets the 44px touch target size.
 */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const Icon = ICONS[theme];
  const next = nextThemePreference(theme);
  const label = themeLabel(theme);
  const nextLabel = themeLabel(next);

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Appearance: ${label}. Change to ${nextLabel}.`}
      title={`Appearance: ${label} · change to ${nextLabel}`}
      className={cn(
        'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-soft shadow-sm shadow-black/[0.03] transition hover:border-line-strong hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
        className,
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}

interface ThemeSelectorProps {
  className?: string;
}

/** Full three-option Appearance control used in Profile & Settings. */
export function ThemeSelector({ className }: ThemeSelectorProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();

  return (
    <div className={className}>
      <div role="radiogroup" aria-label="Appearance" className="grid gap-2.5 sm:grid-cols-3">
        {THEME_OPTIONS.map((option) => {
          const selected = theme === option.value;
          const Icon = ICONS[option.value as ThemePreference];
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setTheme(option.value)}
              className={cn(
                'flex min-h-11 items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                selected
                  ? 'border-brand-soft-line-strong bg-brand-soft text-ink'
                  : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-muted',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                  selected
                    ? 'bg-surface text-accent ring-brand-soft-line'
                    : 'bg-surface-muted text-ink-muted ring-line',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{option.label}</span>
                  {selected ? <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" /> : null}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{option.description}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-ink-subtle" role="status">
        Current appearance: {themeLabel(theme)}
        {theme === 'system' ? ` (${resolvedTheme === 'dark' ? 'dark' : 'light'} on this device)` : ''}. Saved in this
        browser only.
      </p>
    </div>
  );
}
