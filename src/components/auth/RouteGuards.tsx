import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { LogoMark } from '../brand/Logo';
import { useAuth } from '../../context/AuthContext';
import { safeRedirectPath } from '../../lib/auth';

function AuthLoadingScreen({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface-muted px-6 text-center">
      <LogoMark className="h-11 w-11" />
      <p className="flex items-center gap-2 text-sm font-medium text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        {label}
      </p>
    </div>
  );
}

/** Blocks the workspace until a valid Supabase session is restored. */
export function RequireAuth() {
  const { user, authLoading } = useAuth();
  const location = useLocation();

  if (authLoading) return <AuthLoadingScreen label="Restoring your session…" />;
  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  return <Outlet />;
}

/** Keeps signed-in users away from the login and registration screens. */
export function GuestOnly() {
  const { user, authLoading } = useAuth();
  const location = useLocation();

  if (authLoading) return <AuthLoadingScreen label="Checking your session…" />;
  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={safeRedirectPath(from)} replace />;
  }
  return <Outlet />;
}
