import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Factory,
  FlaskConical,
  GitCompareArrows,
  GraduationCap,
  Landmark,
  LayoutDashboard,
  Menu,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Logo } from '../components/brand/Logo';
import { HeroPreview } from '../components/landing/HeroPreview';
import { buttonClasses } from '../components/ui/Button';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, INDEPENDENCE_DISCLAIMER } from '../lib/brand';
import { cn } from '../lib/cn';

const NAV_LINKS = [
  { label: 'Features', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Who it is for', href: '#audience' },
  { label: 'Data status', href: '#status' },
];

const AUDIENCE_STRIP: { label: string; icon: LucideIcon }[] = [
  { label: 'MSMEs & manufacturers', icon: Store },
  { label: 'Startups & product teams', icon: Rocket },
  { label: 'Students & researchers', icon: GraduationCap },
  { label: 'Quality & compliance teams', icon: ShieldCheck },
  { label: 'Consumers & buyers', icon: Users },
];

interface Feature {
  icon: LucideIcon;
  title: string;
  description: string;
  status: string;
  live: boolean;
  accent: 'brand' | 'saffron';
}

const FEATURES: Feature[] = [
  {
    icon: Sparkles,
    title: 'AI Assistant',
    description:
      'Ask questions in English or an Indian language and receive answers grounded in original guides and verified sources, with citations beside the content.',
    status: 'Live with cited sources',
    live: true,
    accent: 'brand',
  },
  {
    icon: Search,
    title: 'Standards Search',
    description:
      'Search a limited verified catalogue by IS number, title, category, or keyword. Save records and send up to three to the comparison view.',
    status: 'Limited verified catalogue',
    live: true,
    accent: 'brand',
  },
  {
    icon: BadgeCheck,
    title: 'Certification Guidance',
    description:
      'Answer a few questions to see potentially applicable routes, catalogue records to review, general steps, and a preparation checklist.',
    status: 'Live rule-based wizard',
    live: true,
    accent: 'saffron',
  },
  {
    icon: GitCompareArrows,
    title: 'Compare Standards',
    description:
      'Put up to three verified catalogue records side by side and compare metadata only, with clear limits.',
    status: 'Limited verified catalogue',
    live: true,
    accent: 'saffron',
  },
  {
    icon: Factory,
    title: 'Industry Guides',
    description:
      'Explore six industry overviews with live catalogue records, potential routes, preparation steps, and official BIS links.',
    status: 'Live guides + catalogue',
    live: true,
    accent: 'brand',
  },
  {
    icon: Landmark,
    title: 'BIS Services',
    description:
      `Open an official BIS services directory with verified external links, clear explanations, and ${APP_NAME} preparation tools.`,
    status: 'Official service directory',
    live: true,
    accent: 'saffron',
  },
];

const STEPS: { number: string; title: string; description: string; icon: LucideIcon }[] = [
  {
    number: '01',
    title: 'Ask or search',
    description: 'Type a question in your language or search by product, process, or standard code.',
    icon: Search,
  },
  {
    number: '02',
    title: 'Review the sources',
    description: 'Read an answer with citations that point to the records behind it, so you can check before you act.',
    icon: ShieldCheck,
  },
  {
    number: '03',
    title: 'Compare and save',
    description: 'Place up to three standards side by side and keep the records you need close at hand.',
    icon: GitCompareArrows,
  },
  {
    number: '04',
    title: 'Take the next step',
    description: 'Open certification guidance or find the right BIS service touchpoint for your product.',
    icon: BadgeCheck,
  },
];

const AUDIENCES: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: Store,
    title: 'MSMEs & manufacturers',
    description:
      'Understand what a record covers, compare options, and prepare clear questions before you talk to a certification body.',
  },
  {
    icon: Rocket,
    title: 'Startups & product teams',
    description: 'Check standards early in product design and keep the records you rely on in one workspace.',
  },
  {
    icon: GraduationCap,
    title: 'Students & researchers',
    description:
      'See how standards are organised by industry and category using the limited verified catalogue and educational guides.',
  },
  {
    icon: ShieldCheck,
    title: 'Quality & compliance teams',
    description: 'Compare up to three records at once and use saved certification guidance and checklists.',
  },
  {
    icon: Users,
    title: 'Consumers & buyers',
    description: 'Learn what marks, labels, and services such as hallmarking mean before you buy.',
  },
  {
    icon: Landmark,
    title: 'Consultants & trainers',
    description: 'Bring a structured, language-friendly reference to client conversations and training sessions.',
  },
];

const STATUS_COLUMNS: {
  title: string;
  icon: LucideIcon;
  itemIcon: LucideIcon;
  items: string[];
  iconClass: string;
}[] = [
  {
    title: 'Works today',
    icon: CheckCircle2,
    itemIcon: Check,
    iconClass: 'text-brand-200',
    items: [
      'Email and password accounts with Supabase Auth',
      'AI answers with citations from original guides, indexed sources, and verified catalogue records',
      'Limited verified standards search, saving, and comparison',
      'Rule-based certification guidance with saved sessions and checklists',
      'Live industry guides and an official BIS services directory',
    ],
  },
  {
    title: 'Limits and external services',
    icon: FlaskConical,
    itemIcon: FlaskConical,
    iconClass: 'text-saffron-300',
    items: [
      'Standards catalogue is a small verified subset, not the full BIS database',
      'Industry guide matches use broad categories and do not decide applicability',
      `BIS services open external official portals; ${APP_NAME} does not submit applications or complaints`,
      'Certification guidance shows no fees or timelines',
    ],
  },
  {
    title: 'Next stages',
    icon: Clock,
    itemIcon: ArrowRight,
    iconClass: 'text-saffron-300',
    items: [
      'More verified catalogue records after review',
      'Expanded official service coverage where verified references exist',
      'Profile editing where RLS allows it',
    ],
  },
];

const FOOTER_WORKSPACE_LINKS = [
  { label: 'Dashboard', to: '/app' },
  { label: 'AI Assistant', to: '/app/assistant' },
  { label: 'Standards Search', to: '/app/standards' },
  { label: 'Compare Standards', to: '/app/compare' },
];

const FOOTER_GUIDANCE_LINKS = [
  { label: 'Certification Guidance', to: '/app/certification' },
  { label: 'Industry Guides', to: '/app/guides' },
  { label: 'BIS Services', to: '/app/services' },
  { label: 'Profile & Settings', to: '/app/settings' },
];

export function LandingPage() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-surface text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-line/70 bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-6 lg:px-8">
          <Logo to="/" compact />

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Landing page sections">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-ink-soft transition hover:bg-surface-inset hover:text-ink"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="hidden items-center gap-2 lg:flex">
              {user ? (
                <Link to="/app" className={buttonClasses('primary', 'sm')}>
                  Open dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link to="/login" className={buttonClasses('ghost', 'sm')}>
                    Sign in
                  </Link>
                  <Link to="/register" className={buttonClasses('primary', 'sm')}>
                    Get started <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line text-ink-soft hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:hidden"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <div className="border-t border-line/70 bg-surface px-5 pb-5 pt-3 lg:hidden">
            <nav className="flex flex-col" aria-label="Mobile landing page sections">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-ink-soft hover:bg-surface-muted"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <div className={user ? 'mt-3' : 'mt-3 grid grid-cols-2 gap-2'}>
              {user ? (
                <Link
                  to="/app"
                  onClick={() => setMenuOpen(false)}
                  className={buttonClasses('primary', 'md', 'w-full')}
                >
                  Open dashboard
                </Link>
              ) : (
                <>
                  <Link to="/login" onClick={() => setMenuOpen(false)} className={buttonClasses('secondary', 'md')}>
                    Sign in
                  </Link>
                  <Link to="/register" onClick={() => setMenuOpen(false)} className={buttonClasses('primary', 'md')}>
                    Get started
                  </Link>
                </>
              )}
            </div>
          </div>
        ) : null}
      </header>

      <main id="main-content">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-brand-soft/80 via-surface to-surface" aria-hidden="true" />
          <div className="bg-grid-slate mask-fade-b absolute inset-0 -z-10 opacity-70" aria-hidden="true" />
          <div className="absolute -left-32 top-10 -z-10 h-80 w-80 rounded-full bg-brand-soft-line/40 blur-3xl" aria-hidden="true" />
          <div className="absolute right-0 top-40 -z-10 h-72 w-72 rounded-full bg-warn-soft-line/40 blur-3xl" aria-hidden="true" />

          <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 pb-20 pt-14 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-10 lg:px-8 lg:pb-28 lg:pt-20">
            <div className="animate-fade-up">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-soft-line bg-surface/80 px-3 py-1.5 text-xs font-semibold text-accent shadow-sm">
                <Sparkles className="h-3.5 w-3.5 text-saffron-500" aria-hidden="true" />
                {APP_TAGLINE}
              </span>

              <h1 className="mt-5 font-display text-[38px] font-extrabold leading-[1.06] tracking-tight text-ink sm:text-5xl xl:text-[58px]">
                Your intelligent assistant for{' '}
                <span className="relative inline-block whitespace-nowrap text-accent">
                  Indian Standards
                  <svg
                    className="absolute -bottom-1.5 left-0 h-2.5 w-full text-saffron-400"
                    viewBox="0 0 240 12"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path d="M3 8.5C48 2.5 125 2.5 237 7.5" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
                {APP_DESCRIPTION} Find the right record, compare options, and get guidance in your language.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link to="/register" className={buttonClasses('primary', 'lg')}>
                  Get started free <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link to="/app" className={buttonClasses('secondary', 'lg')}>
                  <LayoutDashboard className="h-4 w-4 text-accent" aria-hidden="true" /> Explore the dashboard
                </Link>
              </div>

              <div className="mt-6 flex max-w-xl items-start gap-2.5 rounded-2xl border border-warn-line/70 bg-warn-soft/60 px-4 py-3 text-xs leading-relaxed text-ink-soft">
                <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
                <p>
                  <span className="font-semibold text-warn-strong">Data status:</span> standards use a limited
                  verified catalogue. AI answers use original guides, indexed sources, and verified catalogue
                  records. Guidance shows its limits clearly.
                </p>
              </div>

              <p className="mt-4 max-w-xl text-xs leading-relaxed text-ink-muted">{INDEPENDENCE_DISCLAIMER}</p>
            </div>

            <div className="animate-fade-up pb-8 pt-6 sm:px-6 lg:px-0 lg:pb-0" style={{ animationDelay: '120ms' }}>
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* Audience strip */}
        <section aria-label={`Who ${APP_NAME} is built for`} className="border-y border-line/70 bg-surface/70">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-4 px-5 py-6 sm:px-6 lg:justify-between lg:px-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink-subtle">Built for</p>
            {AUDIENCE_STRIP.map((item) => (
              <span key={item.label} className="inline-flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <item.icon className="h-4 w-4 text-accent" aria-hidden="true" />
                {item.label}
              </span>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">One workspace</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              Everything you need to understand Indian Standards
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-soft">
              Six connected tools take you from a first question to a clear next step. Each card shows its current
              status, so you know what is live and what is limited.
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <article
                key={feature.title}
                className="flex h-full flex-col rounded-2xl border border-line/80 bg-surface p-6 shadow-sm shadow-black/[0.03] transition duration-200 hover:-translate-y-0.5 hover:border-brand-soft-line hover:shadow-lg hover:shadow-brand-950/[0.06]"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={cn(
                      'flex h-11 w-11 items-center justify-center rounded-xl ring-1',
                      feature.accent === 'brand'
                        ? 'bg-brand-soft text-accent ring-brand-soft-line'
                        : 'bg-warn-soft text-warn ring-warn-line/70',
                    )}
                  >
                    <feature.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-1 text-[11px] font-semibold text-ink-muted ring-1 ring-inset ring-line/80">
                    <span
                      className={cn('h-1.5 w-1.5 rounded-full', feature.live ? 'bg-emerald-500' : 'bg-saffron-400')}
                      aria-hidden="true"
                    />
                    {feature.status}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-lg font-bold text-ink">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          className="scroll-mt-24 border-y border-line/70 bg-gradient-to-b from-brand-soft/50 to-surface"
        >
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-6 lg:px-8 lg:py-24">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">How it works</p>
              <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                From question to clarity in four steps
              </h2>
              <p className="mt-4 text-base leading-relaxed text-ink-soft">
                {APP_NAME} is designed to keep the source close to the answer. You always see where guidance comes from
                and what still needs official verification.
              </p>
            </div>

            <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step) => (
                <li
                  key={step.number}
                  className="flex h-full flex-col rounded-2xl border border-line/80 bg-surface p-6 shadow-sm shadow-black/[0.03]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-extrabold tracking-[0.18em] text-accent">
                      {step.number}
                    </span>
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-accent ring-1 ring-brand-soft-line">
                      <step.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold text-ink">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{step.description}</p>
                </li>
              ))}
            </ol>

            <p className="mt-8 text-center text-xs leading-relaxed text-ink-muted">
              <BookOpen className="mr-1.5 inline h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Answers carry source citations, and catalogue records show their official BIS reference page.
            </p>
          </div>
        </section>

        {/* Audience */}
        <section id="audience" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Who it is for</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              Built for everyone in the standards journey
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-soft">
              Whether you make products, study them, sell them, or simply buy them, standards affect your decisions.
              {APP_NAME} meets each audience where they are.
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {AUDIENCES.map((audience) => (
              <article key={audience.title} className="rounded-2xl border border-line/80 bg-surface p-6 shadow-sm shadow-black/[0.03]">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-accent ring-1 ring-brand-soft-line">
                  <audience.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-display text-base font-bold text-ink">{audience.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{audience.description}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Preview status */}
        <section id="status" className="mx-auto max-w-7xl scroll-mt-24 px-5 pb-20 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[32px] bg-brand-950 px-6 py-12 text-white sm:px-10 lg:px-14 lg:py-16">
            <div className="bg-grid-light absolute inset-0 opacity-50" aria-hidden="true" />
            <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-600/40 blur-3xl" aria-hidden="true" />
            <div className="absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-saffron-500/15 blur-3xl" aria-hidden="true" />

            <div className="relative">
              <div className="max-w-2xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-saffron-300">Honest by design</p>
                <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                  Know what is live, what is limited, and what comes next
                </h2>
                <p className="mt-4 text-base leading-relaxed text-brand-100/80">
                  {APP_NAME} does not present placeholder content as official guidance. Each module shows its real
                  data status, and every empty section says why it is empty.
                </p>
              </div>

              <div className="mt-10 grid gap-5 md:grid-cols-3">
                {STATUS_COLUMNS.map((column) => (
                  <div key={column.title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-6 backdrop-blur-sm">
                    <h3 className="flex items-center gap-2.5 font-display text-base font-bold text-white">
                      <column.icon className={cn('h-5 w-5', column.iconClass)} aria-hidden="true" />
                      {column.title}
                    </h3>
                    <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-brand-50/85">
                      {column.items.map((item) => (
                        <li key={item} className="flex gap-2.5">
                          <column.itemIcon className="mt-0.5 h-4 w-4 shrink-0 text-saffron-300/90" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[32px] border border-brand-soft-line bg-gradient-to-br from-brand-soft via-surface to-warn-soft px-6 py-12 text-center sm:px-12 lg:py-16">
            <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-warn-soft-line/40 blur-3xl" aria-hidden="true" />
            <div className="relative mx-auto max-w-2xl">
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                Start exploring {APP_NAME} today
              </h2>
              <p className="mt-4 text-base leading-relaxed text-ink-soft">
                Create an account, sign in, and open your workspace. Search the limited verified standards
                catalogue, ask the AI Assistant, and try the guidance wizard.
              </p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                {user ? (
                  <Link to="/app" className={buttonClasses('primary', 'lg')}>
                    Open dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <>
                    <Link to="/register" className={buttonClasses('primary', 'lg')}>
                      Get started <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Link to="/login" className={buttonClasses('secondary', 'lg')}>
                      Sign in
                    </Link>
                  </>
                )}
              </div>
              <p className="mt-5 text-xs text-ink-muted">
                {user
                  ? 'Your session is active. Continue where you left off.'
                  : 'Accounts use Supabase Auth. AI answers use original guides, indexed sources, and verified catalogue records.'}
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative overflow-hidden border-t border-line/70 bg-surface">
        <div className="mx-auto max-w-7xl px-5 pt-14 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div className="max-w-sm">
              <Logo />
              <p className="mt-4 text-sm leading-relaxed text-ink-muted">{APP_DESCRIPTION}</p>
              <p className="mt-4 rounded-xl border border-warn-line/70 bg-warn-soft/60 px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
                <strong className="font-semibold text-warn-strong">Data status varies by module.</strong> Standards
                use a limited verified catalogue. AI answers use original guides and verified catalogue records.
                External BIS service links open official portals.
              </p>
            </div>

            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-subtle">Product</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {NAV_LINKS.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} className="text-ink-soft transition hover:text-accent">
                      {link.label}
                    </a>
                  </li>
                ))}
                <li>
                  <Link to="/register" className="inline-flex items-center gap-1 text-ink-soft transition hover:text-accent">
                    Get started <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-subtle">Workspace</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {FOOTER_WORKSPACE_LINKS.map((link) => (
                  <li key={link.to}>
                    <Link to={link.to} className="text-ink-soft transition hover:text-accent">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-subtle">Guidance</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {FOOTER_GUIDANCE_LINKS.map((link) => (
                  <li key={link.to}>
                    <Link to={link.to} className="text-ink-soft transition hover:text-accent">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

        </div>

        <section
          aria-labelledby="developer-signature-heading"
          className="relative mt-14 border-t border-line/70"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(53_109_243/0.10)_0%,transparent_68%)] dark:bg-[radial-gradient(ellipse_at_center,rgb(53_109_243/0.22)_0%,transparent_68%)]"
          />
          <div className="relative mx-auto flex max-w-3xl flex-col items-center px-5 py-16 text-center sm:px-6 sm:py-20">
            <div aria-hidden="true" className="flex w-full max-w-md items-center gap-4">
              <span className="h-px flex-1 bg-gradient-to-r from-transparent to-brand-soft-line-strong" />
              <span className="flex h-2.5 w-2.5 rotate-45 items-center justify-center rounded-[2px] border border-brand-soft-line-strong bg-surface">
                <span className="h-1 w-1 rounded-[1px] bg-accent" />
              </span>
              <span className="h-px flex-1 bg-gradient-to-l from-transparent to-brand-soft-line-strong" />
            </div>

            <h2
              id="developer-signature-heading"
              className="mt-8 text-balance text-[11px] font-semibold uppercase leading-relaxed tracking-[0.22em] text-ink-subtle sm:text-xs sm:tracking-[0.26em]"
            >
              Conceptualized, designed &amp; engineered by
            </h2>

            <p className="mt-4 bg-gradient-to-r from-brand-800 via-brand-600 to-brand-500 bg-clip-text pb-1 font-display text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-transparent sm:text-4xl lg:text-[2.5rem] dark:from-brand-100 dark:via-brand-200 dark:to-brand-300">
              Krishnakumar M
            </p>

            <p className="mt-4 text-sm leading-relaxed text-ink-muted sm:text-base">
              Built with curiosity. Driven by innovation.
            </p>

            <ul
              className="mt-8 flex flex-wrap items-center justify-center gap-3"
              aria-label="Developer social profiles"
            >
              <li>
                <a
                  href="https://github.com/Krish00i7"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Krishnakumar M on GitHub (opens in a new tab)"
                  className="group inline-flex min-h-11 items-center gap-2.5 rounded-full border border-line bg-surface/80 px-5 py-2.5 text-sm font-medium text-ink-soft shadow-sm transition duration-200 ease-out hover:border-brand-soft-line-strong hover:bg-brand-soft hover:text-accent hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
                >
                  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="currentColor" aria-hidden="true">
                    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                  </svg>
                  <span>GitHub</span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 text-ink-subtle transition duration-200 ease-out group-hover:text-accent motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </a>
              </li>
              <li>
                <a
                  href="https://linkedin.com/in/krishnakumar-m-073027312"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Krishnakumar M on LinkedIn (opens in a new tab)"
                  className="group inline-flex min-h-11 items-center gap-2.5 rounded-full border border-line bg-surface/80 px-5 py-2.5 text-sm font-medium text-ink-soft shadow-sm transition duration-200 ease-out hover:border-brand-soft-line-strong hover:bg-brand-soft hover:text-accent hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
                >
                  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="currentColor" aria-hidden="true">
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z" />
                  </svg>
                  <span>LinkedIn</span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 text-ink-subtle transition duration-200 ease-out group-hover:text-accent motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </a>
              </li>
            </ul>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2 border-t border-line/70 pt-6 text-xs leading-relaxed text-ink-subtle sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <p>© {year} {APP_NAME}. Independent educational workspace.</p>
            <p className="sm:text-right">{INDEPENDENCE_DISCLAIMER}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
