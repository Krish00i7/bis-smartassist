import { Link, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { getRouteMeta } from './nav';
import { ThemeToggle } from '../ui/ThemeToggle';
import { useAuth } from '../../context/AuthContext';
import { getInitials } from '../../lib/format';
import { cn } from '../../lib/cn';

const STATUS_PILL = {
  live: 'border-success-line/80 bg-success-soft text-success',
  limited: 'border-warn-line/80 bg-warn-soft text-warn-strong',
  neutral: 'border-line bg-surface-muted text-ink-soft',
} as const;

const STATUS_DOT = {
  live: 'bg-emerald-500',
  limited: 'bg-saffron-500',
  neutral: 'bg-ink-subtle',
} as const;

export function Topbar({ onMenu, open = false }: { onMenu: () => void; open?: boolean }) {
  const { pathname } = useLocation();
  const { profile } = useAuth();
  const meta = getRouteMeta(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line/70 bg-surface/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onMenu}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-soft transition hover:bg-surface-inset hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:hidden"
        aria-label="Open navigation"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="app-mobile-navigation-drawer"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{meta.section}</p>
        <p className="truncate text-sm font-bold text-ink">{meta.title}</p>
      </div>

      <span
        title={`Data status for this module: ${meta.dataStatus}`}
        className={cn(
          'hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold lg:inline-flex',
          STATUS_PILL[meta.statusTone],
        )}
      >
        <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[meta.statusTone])} aria-hidden="true" />
        {meta.dataStatus}
      </span>

      <ThemeToggle />

      <Link
        to="/app/settings"
        aria-label="Open profile and settings"
        className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface py-1.5 pl-1.5 pr-2.5 text-sm font-semibold text-ink-soft shadow-sm shadow-black/[0.03] transition hover:border-line-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-[11px] font-bold text-white">
          {getInitials(profile?.fullName ?? '')}
        </span>
        <span className="hidden max-w-[140px] truncate md:inline">{profile?.fullName || 'Account'}</span>
      </Link>
    </header>
  );
}
