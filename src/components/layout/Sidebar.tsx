import { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowUpRight, FlaskConical, PanelLeftOpen, X } from 'lucide-react';
import { Logo, LogoMark } from '../brand/Logo';
import { NAV_GROUPS } from './nav';
import { SignOutButton } from '../auth/SignOutButton';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole } from '../../lib/auth';
import { getInitials } from '../../lib/format';
import { APP_NAME, INDEPENDENCE_DISCLAIMER } from '../../lib/brand';
import { cn } from '../../lib/cn';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  /** Icon-only rail mode used on the AI Assistant page. */
  rail?: boolean;
  railExpanded?: boolean;
  onToggleRail?: () => void;
}

export function Sidebar({
  open,
  onClose,
  rail = false,
  railExpanded = false,
  onToggleRail,
}: SidebarProps) {
  const { profile } = useAuth();

  useEffect(() => {
    if (!open && !railExpanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (railExpanded) onToggleRail?.();
        if (open) onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, railExpanded, onClose, onToggleRail]);

  const displayName = profile?.fullName || 'Account';
  const isAdmin = isAdminRole(profile?.role);
  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.adminOnly || isAdmin),
  })).filter((group) => group.items.length > 0);

  function handleNavigate() {
    onClose();
    if (railExpanded) onToggleRail?.();
  }

  const renderContent = (showClose: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Link
          to="/app"
          onClick={handleNavigate}
          aria-label={`${APP_NAME} dashboard`}
          className="rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30"
        >
          <Logo compact />
        </Link>
        {showClose ? (
          <button
            type="button"
            onClick={handleNavigate}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4 pt-2">
        <nav aria-label="Main navigation" className="space-y-6">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-2 text-[10.5px] font-bold uppercase tracking-[0.16em] text-slate-400">
                {group.label}
              </p>
              <ul className="space-y-1">
                {group.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={handleNavigate}
                      className={({ isActive }) =>
                        cn(
                          'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                          isActive
                            ? 'bg-brand-50 font-semibold text-brand-700'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-saffron-400 transition-opacity',
                              isActive ? 'opacity-100' : 'opacity-0',
                            )}
                          />
                          <item.icon
                            aria-hidden="true"
                            className={cn(
                              'h-[18px] w-[18px] shrink-0',
                              isActive ? 'text-brand-600' : 'text-slate-400 group-hover:text-slate-600',
                            )}
                          />
                          <span>{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="mt-6 rounded-2xl border border-saffron-200/70 bg-saffron-50/60 p-3.5">
          <p className="flex items-center gap-2 text-xs font-bold text-saffron-900">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Data status varies by module
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Standards use a limited verified catalogue. AI answers use original guides, indexed sources, and
            verified catalogue records. Guidance is rule-based and shows its limits.
          </p>
          <Link
            to="/app/settings"
            onClick={handleNavigate}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            Integration status <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <p className="mt-2 border-t border-saffron-200/70 pt-2 text-[10.5px] leading-relaxed text-slate-500">
            {INDEPENDENCE_DISCLAIMER}
          </p>
        </div>
      </div>

      <div className="shrink-0 border-t border-slate-200/80 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
            {getInitials(profile?.fullName ?? '')}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">{displayName}</p>
            <p className="truncate text-xs text-slate-500">{profile?.email || 'Signed in'}</p>
          </div>
          <SignOutButton compact variant="ghost" size="sm" label="Sign out" />
        </div>
      </div>
    </div>
  );

  if (rail) {
    return (
      <>
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[68px] flex-col items-center border-r border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950 lg:flex">
          <Link
            to="/app"
            onClick={handleNavigate}
            aria-label={`${APP_NAME} dashboard`}
            className="mt-3.5 rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30"
          >
            <LogoMark className="h-9 w-9" />
          </Link>
          <button
            type="button"
            onClick={onToggleRail}
            aria-label={railExpanded ? 'Collapse navigation' : 'Expand navigation'}
            title={railExpanded ? 'Collapse navigation' : 'Expand navigation'}
            className="mt-3 rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
          </button>

          <nav
            aria-label="Main navigation"
            className="scrollbar-thin mt-3 flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto px-2 pb-2"
          >
            {visibleGroups.map((group, groupIndex) => (
              <div
                key={group.label}
                className={cn(
                  'flex w-full flex-col items-center gap-1',
                  groupIndex > 0 && 'mt-2 border-t border-slate-200/80 pt-2 dark:border-slate-800',
                )}
              >
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={handleNavigate}
                    title={item.label}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      cn(
                        'relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                        isActive
                          ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive ? (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-saffron-400"
                          />
                        ) : null}
                        <item.icon className="h-[19px] w-[19px]" aria-hidden="true" />
                        <span className="sr-only">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          <div className="flex w-full flex-col items-center gap-2 border-t border-slate-200/80 py-3 dark:border-slate-800">
            <Link
              to="/app/settings"
              onClick={handleNavigate}
              title={displayName}
              aria-label="Open profile and settings"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              {getInitials(profile?.fullName ?? '')}
            </Link>
            <SignOutButton compact variant="ghost" size="sm" label="Sign out" />
          </div>
        </aside>

        {railExpanded ? (
          <div className="fixed inset-0 z-50 hidden lg:block">
            <div
              className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px]"
              onClick={onToggleRail}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
            >
              {renderContent(true)}
            </aside>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[268px] border-r border-slate-200/80 bg-white lg:block">
        {renderContent(false)}
      </aside>

      <div
        className={cn('fixed inset-0 z-50 lg:hidden', open ? 'visible' : 'pointer-events-none invisible')}
        aria-hidden={!open}
      >
        <div
          className={cn(
            'absolute inset-0 bg-slate-950/40 backdrop-blur-sm transition-opacity duration-200',
            open ? 'opacity-100' : 'opacity-0',
          )}
          onClick={onClose}
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          className={cn(
            'absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-slate-200 bg-white shadow-2xl transition-transform duration-200 dark:border-slate-800 dark:bg-slate-950',
            open ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          {renderContent(true)}
        </aside>
      </div>
    </>
  );
}
