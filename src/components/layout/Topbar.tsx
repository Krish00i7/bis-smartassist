import { Link, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { getRouteMeta } from './nav';
import { useAuth } from '../../context/AuthContext';
import { getInitials } from '../../lib/format';
import { cn } from '../../lib/cn';

const STATUS_PILL = {
  live: 'border-emerald-200/80 bg-emerald-50 text-emerald-800',
  limited: 'border-saffron-200/80 bg-saffron-50 text-saffron-900',
  neutral: 'border-slate-200 bg-slate-50 text-slate-600',
} as const;

const STATUS_DOT = {
  live: 'bg-emerald-500',
  limited: 'bg-saffron-500',
  neutral: 'bg-slate-400',
} as const;

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const { profile } = useAuth();
  const meta = getRouteMeta(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onMenu}
        className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{meta.section}</p>
        <p className="truncate text-sm font-bold text-slate-800">{meta.title}</p>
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

      <Link
        to="/app/settings"
        aria-label="Open profile and settings"
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pl-1.5 pr-2.5 text-sm font-semibold text-slate-700 shadow-sm shadow-slate-900/[0.03] transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-[11px] font-bold text-white">
          {getInitials(profile?.fullName ?? '')}
        </span>
        <span className="hidden max-w-[140px] truncate md:inline">{profile?.fullName || 'Account'}</span>
      </Link>
    </header>
  );
}
