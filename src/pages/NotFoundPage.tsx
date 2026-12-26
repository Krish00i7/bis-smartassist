import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Logo } from '../components/brand/Logo';
import { buttonClasses } from '../components/ui/Button';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export function NotFoundPage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-soft/70 via-surface to-surface px-5 py-16 text-center">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <Logo to="/" />
      <span className="mt-10 flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-accent shadow-sm ring-1 ring-brand-soft-line">
        <Compass className="h-6 w-6" aria-hidden="true" />
      </span>
      <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.2em] text-accent">Error 404</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink">
        This page could not be found
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-muted">
        The link may be wrong, or the page may have moved. Head back to the home page or open the dashboard preview.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/" className={buttonClasses('primary', 'md')}>
          Back to home
        </Link>
        <Link to="/app" className={buttonClasses('secondary', 'md')}>
          Open dashboard
        </Link>
      </div>
    </div>
  );
}
