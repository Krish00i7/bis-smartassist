import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, GitCompareArrows, Languages, ShieldCheck } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { Badge } from '../ui/Badge';
import { ThemeToggle } from '../ui/ThemeToggle';
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, INDEPENDENCE_DISCLAIMER } from '../../lib/brand';

interface AuthShellProps {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="grid min-h-screen bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,46%)]">
      <div className="flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between gap-4">
          <span className="sm:hidden">
            <Logo compact to="/" />
          </span>
          <span className="hidden sm:inline-flex">
            <Logo to="/" />
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <ThemeToggle />
            <Link
              to="/"
              aria-label="Back to home"
              className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-sm font-semibold text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Back to home</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[420px]">
            <div className="mb-7">
              <Badge tone="saffron">Secure access</Badge>
              <h1 className="mt-4 font-display text-[28px] font-extrabold tracking-tight text-ink sm:text-[32px]">
                {title}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{subtitle}</p>
            </div>
            {children}
            {footer ? <div className="mt-6 text-center text-sm text-ink-muted">{footer}</div> : null}
          </div>
        </div>

        <p className="text-center text-xs leading-relaxed text-ink-subtle lg:text-left">
          {INDEPENDENCE_DISCLAIMER}
        </p>
      </div>

      <aside className="relative hidden overflow-hidden bg-brand-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-grid-light opacity-60" aria-hidden="true" />
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-600/40 blur-3xl" aria-hidden="true" />
        <div className="absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-saffron-500/20 blur-3xl" aria-hidden="true" />

        <div className="relative">
          <Logo tone="light" />
        </div>

        <div className="relative max-w-md">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-saffron-300">
            {APP_NAME} workspace
          </p>
          <h2 className="mt-4 font-display text-4xl font-extrabold leading-[1.1] tracking-tight">
            {APP_TAGLINE}
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-brand-100/80">
            {APP_DESCRIPTION} One calm workspace built for MSMEs, startups, students, and quality teams.
          </p>
          <ul className="mt-8 space-y-4 text-sm">
            <li className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-saffron-300">
                <Languages className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">English and 11 Indian languages</p>
                <p className="mt-0.5 text-xs leading-relaxed text-brand-100/65">
                  Choose the language for assistant answers.
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-saffron-300">
                <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">Compare up to three standards</p>
                <p className="mt-0.5 text-xs leading-relaxed text-brand-100/65">
                  Scan scope, key aspects, and tags side by side.
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-saffron-300">
                <BadgeCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">Answers designed around sources</p>
                <p className="mt-0.5 text-xs leading-relaxed text-brand-100/65">
                  Every answer will show the citations behind it.
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div className="relative rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-xs leading-relaxed text-brand-100/75 backdrop-blur">
          <p className="mb-2 flex items-center gap-2 font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-saffron-300" aria-hidden="true" /> Secure by design
          </p>
          Your account uses Supabase Auth on the existing project. Sessions persist in this browser, and your profile
          is read from the profiles table under its Row Level Security policies.
        </div>
      </aside>
    </div>
  );
}
