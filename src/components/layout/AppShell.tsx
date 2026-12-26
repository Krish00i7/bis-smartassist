import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { cn } from '../../lib/cn';

/**
 * Layout for the workspace pages. Access is enforced by the RequireAuth
 * route guard, which checks the restored Supabase session.
 */
export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [railExpanded, setRailExpanded] = useState(false);
  const { pathname } = useLocation();
  const isAssistant = pathname === '/app/assistant' || pathname.startsWith('/app/assistant/');

  useEffect(() => {
    setMobileOpen(false);
    setRailExpanded(false);
  }, [pathname]);

  // Lock page scrolling behind the mobile drawer so touches stay inside it.
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  return (
    <div
      className={cn(
        'bg-surface-muted',
        isAssistant ? 'h-dvh overflow-hidden' : 'min-h-screen',
      )}
    >
      <Sidebar
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        rail={isAssistant}
        railExpanded={railExpanded}
        onToggleRail={() => setRailExpanded((value) => !value)}
      />
      <div
        className={cn(
          'flex min-w-0 flex-col',
          isAssistant ? 'h-dvh lg:pl-[68px]' : 'min-h-screen lg:pl-[268px]',
        )}
      >
        {!isAssistant ? <Topbar onMenu={() => setMobileOpen(true)} open={mobileOpen} /> : null}
        <main
          className={
            isAssistant ? 'min-h-0 flex-1 overflow-hidden' : 'flex-1 px-4 pb-10 pt-6 sm:px-6 lg:px-8'
          }
        >
          <Outlet context={{ onOpenNav: () => setMobileOpen(true), navOpen: mobileOpen }} />
        </main>
      </div>
    </div>
  );
}
