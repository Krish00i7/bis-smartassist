import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Logo } from '../components/brand/Logo';
import { buttonClasses } from '../components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-50/70 via-white to-white px-5 py-16 text-center">
      <Logo to="/" />
      <span className="mt-10 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-sm ring-1 ring-brand-100">
        <Compass className="h-6 w-6" aria-hidden="true" />
      </span>
      <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-600">Error 404</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900">
        This page could not be found
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-500">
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
