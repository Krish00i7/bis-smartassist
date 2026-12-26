import { useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowUpRight, FlaskConical, PanelLeftOpen, X } from 'lucide-react';
import { Logo, LogoMark } from '../brand/Logo';
import { NAV_GROUPS } from './nav';
import { SignOutButton } from '../auth/SignOutButton';
import { ThemeToggle } from '../ui/ThemeToggle';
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
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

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

  // Move keyboard focus into the mobile drawer when it opens, then restore it.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => closeButtonRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      previous?.focus?.();
    };
  }, [open]);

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

  const renderContent = (showClose: boolean, isMobileDrawer = false) => (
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
            ref={isMobileDrawer ? closeButtonRef : undefined}
            onClick={handleNavigate}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-inset hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4 pt-2">
        <nav aria-label="Main navigation" className="space-y-6">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-2 text-[10.5px] font-bold uppercase tracking-[0.16em] text-ink-subtle">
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
                          'group relative flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                          isActive
                            ? 'bg-brand-soft font-semibold text-accent'
                            : 'text-ink-soft hover:bg-surface-inset hover:text-ink',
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
                              isActive ? 'text-accent' : 'text-ink-subtle group-hover:text-ink-soft',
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

        <div className="mt-6 rounded-2xl border border-warn-line/70 bg-warn-soft/60 p-3.5">
          <p className="flex items-center gap-2 text-xs font-bold text-warn-strong">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Data status varies by module
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
            Standards use a limited verified catalogue. AI answers use original guides, indexed sources, and
            verified catalogue records. Guidance is rule-based and shows its limits.
          </p>
          <Link
            to="/app/settings"
            onClick={handleNavigate}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:text-accent-strong"
          >
            Integration status <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <p className="mt-2 border-t border-warn-line/70 pt-2 text-[10.5px] leading-relaxed text-ink-muted">
            {INDEPENDENCE_DISCLAIMER}
          </p>
        </div>
      </div>

      <div className="shrink-0 border-t border-line/80 p-3">
        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          <span className="text-xs font-semibold text-ink-muted">Appearance</span>
          <ThemeToggle />
        </div>
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
            {getInitials(profile?.fullName ?? '')}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
            <p className="truncate text-xs text-ink-muted">{profile?.email || 'Signed in'}</p>
          </div>
          <SignOutButton compact variant="ghost" size="sm" label="Sign out" />
        </div>
      </div>
    </div>
  );

  // The mobile drawer is shared by the standard sidebar and the Assistant rail.
  // Without it, the Assistant menu button only changed state with no visible drawer.
  const mobileDrawer = (
    <div
      id="app-mobile-navigation-drawer"
      className={cn('fixed inset-0 z-50 lg:hidden', open ? 'visible' : 'pointer-events-none invisible')}
      aria-hidden={!open}
    >
      <div
        className={cn(
          'absolute inset-0 bg-scrim/40 backdrop-blur-sm transition-opacity duration-200',
          open ? 'opacity-100' : 'opacity-0',
        )}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        tabIndex={-1}
        className={cn(
          'absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-line bg-surface shadow-2xl transition-transform duration-200',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {renderContent(true, true)}
      </aside>
    </div>
  );

  if (rail) {
    return (
      <>
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[68px] flex-col items-center border-r border-line/80 bg-surface lg:flex">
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
            className="mt-3 inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-inset hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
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
                  groupIndex > 0 && 'mt-2 border-t border-line/80 pt-2',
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
                          ? 'bg-brand-soft text-accent'
                          : 'text-ink-muted hover:bg-surface-inset hover:text-ink',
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

          <div className="flex w-full flex-col items-center gap-2 border-t border-line/80 py-3">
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
              className="absolute inset-0 bg-scrim/35 backdrop-blur-[2px]"
              onClick={onToggleRail}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-line bg-surface shadow-2xl"
            >
              {renderContent(true)}
            </aside>
          </div>
        ) : null}

        {mobileDrawer}
      </>
    );
  }

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[268px] border-r border-line/80 bg-surface lg:block">
        {renderContent(false)}
      </aside>

      {mobileDrawer}
    </>
  );
}
