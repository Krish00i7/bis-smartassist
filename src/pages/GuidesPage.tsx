import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ChevronRight,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { usePublishedStandards } from '../hooks/usePublishedStandards';
import { STANDARD_STATUS_LABELS, formatVerifiedDate, type StandardRecord } from '../lib/standardsCatalogue';
import {
  INDUSTRY_GUIDES,
  OVERSEAS_MANUFACTURER_NOTE,
  assistantHrefForIndustry,
  certificationPathForIndustry,
  getIndustryGuide,
  selectIndustryStandards,
} from '../lib/industryGuides';
import { INDUSTRY_ICONS } from '../data/industries';
import { cn } from '../lib/cn';

function assistantHrefForStandard(standard: StandardRecord): string {
  const prompt = `Explain ${standard.is_number} (${standard.title}) using its verified catalogue record and the BIS SmartAssist guides. Do not invent technical requirements. Remind me to check the official BIS page.`;
  return `/app/assistant?q=${encodeURIComponent(prompt)}&standardId=${encodeURIComponent(standard.id)}`;
}

function statusTone(status: StandardRecord['standard_status']) {
  if (status === 'published') return 'success' as const;
  if (status === 'withdrawn') return 'saffron' as const;
  return 'neutral' as const;
}

export function GuidesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const guide = getIndustryGuide(searchParams.get('industry'));
  const Icon = INDUSTRY_ICONS[guide.id];
  const { standards, loading: catalogueLoading, error: catalogueError, reload: reloadCatalogue } =
    usePublishedStandards();

  const matchingStandards = useMemo(
    () => selectIndustryStandards(guide, standards),
    [guide, standards],
  );

  function selectGuide(slug: string) {
    setSearchParams({ industry: slug });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Guidance"
        title="Industry Guides"
        description="Read industry overviews written by BIS SmartAssist, review live catalogue records, see potential routes from the original guides, and prepare your next questions for BIS."
        actions={
          <Badge tone="brand" className="h-8 px-3 text-xs">
            {INDUSTRY_GUIDES.length} industries
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[300px_minmax(0,1fr)] xl:items-start">
        <Card className="hidden p-2 xl:block">
          <p className="px-3 pb-2 pt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
            Industries
          </p>
          <ul className="space-y-1">
            {INDUSTRY_GUIDES.map((item) => {
              const active = item.slug === guide.slug;
              const ItemIcon = INDUSTRY_ICONS[item.id];
              return (
                <li key={item.slug}>
                  <button
                    type="button"
                    onClick={() => selectGuide(item.slug)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                      active
                        ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                        active
                          ? 'bg-white text-brand-600 ring-brand-100'
                          : 'bg-slate-50 text-slate-400 ring-slate-200/70',
                      )}
                    >
                      <ItemIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug">{item.name}</span>
                    <ChevronRight
                      className={cn('h-4 w-4 shrink-0', active ? 'text-brand-400' : 'text-slate-300')}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="min-w-0 xl:hidden">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Industries</p>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {INDUSTRY_GUIDES.map((item) => {
              const active = item.slug === guide.slug;
              const ItemIcon = INDUSTRY_ICONS[item.id];
              return (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => selectGuide(item.slug)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                    active
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600',
                  )}
                >
                  <ItemIcon className="h-3.5 w-3.5" aria-hidden="true" /> {item.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 bg-gradient-to-br from-white via-white to-brand-50/40 p-5 sm:p-6">
              <div className="flex flex-wrap items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm shadow-brand-600/25">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">
                    Industry guide
                  </p>
                  <h2 className="mt-1 font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                    {guide.name}
                  </h2>
                  <p className="mt-1 text-sm font-medium text-brand-700">{guide.tagline}</p>
                </div>
                <Badge tone="brand">Live guide</Badge>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Link to={certificationPathForIndustry(guide)} className={buttonClasses('primary', 'md')}>
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" /> Start Certification Guidance
                </Link>
                <Link to={assistantHrefForIndustry(guide)} className={buttonClasses('soft', 'md')}>
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask AI about this industry
                </Link>
                <Link to="/app/standards" className={buttonClasses('secondary', 'md')}>
                  <Search className="h-4 w-4" aria-hidden="true" /> Search standards
                </Link>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
                The Certification Guidance button opens the wizard with{' '}
                <span className="font-semibold text-slate-700">{guide.name}</span> preselected.
              </p>
            </div>

            <div className="p-5 sm:p-6">
              <h3 className="font-display text-base font-bold text-slate-900">Industry overview</h3>
              <p className="mt-2 max-w-4xl text-sm leading-relaxed text-slate-600">{guide.overview}</p>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                <BadgeCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Potential certification routes
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Routes come from the original BIS SmartAssist guides. They are options to check with BIS, not a
                  decision that a scheme applies or is mandatory for your product.
                </p>
              </div>
            </div>

            <ul className="mt-4 grid gap-3 lg:grid-cols-2">
              {guide.routes.map((item) => (
                <li key={item.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h4 className="font-display text-sm font-bold text-slate-900">{item.name}</h4>
                    {item.onlyIf ? <Badge tone="saffron">Conditional</Badge> : <Badge tone="brand">Potential route</Badge>}
                  </div>
                  {item.onlyIf ? (
                    <p className="mt-2 rounded-lg bg-saffron-50/70 px-3 py-2 text-xs font-medium leading-relaxed text-saffron-900">
                      {item.onlyIf}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.summary}</p>
                  <a
                    href={item.guideUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    Official reference: {item.guideTitle}{' '}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-500">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
              <p>{OVERSEAS_MANUFACTURER_NOTE}</p>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-saffron-50 text-saffron-600 ring-1 ring-saffron-200/70">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-slate-900">General preparation steps</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  General steps based on the original guides. Confirm the current order, forms, fees, and
                  requirements on the official BIS pages.
                </p>
              </div>
            </div>

            <ol className="mt-4 space-y-3">
              {guide.prepSteps.map((step, index) => (
                <li key={step.title} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 ring-1 ring-brand-100">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900">{step.title}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{step.detail}</p>
                    <p className="mt-1.5 text-[11px] text-slate-400">Source: {step.sourceGuide}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Relevant catalogue records
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    Live published records in the {guide.catalogueCategory} category. A broad category match is
                    a starting point for review and does not show that a standard applies.
                  </p>
                </div>
                {!catalogueLoading && !catalogueError ? (
                  <Badge tone="neutral">{matchingStandards.length} records</Badge>
                ) : null}
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {catalogueLoading ? (
                <p className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
                  Loading published catalogue records…
                </p>
              ) : catalogueError ? (
                <Notice
                  tone="danger"
                  title="Catalogue records are not loaded right now"
                  action={
                    <Button variant="secondary" size="sm" onClick={reloadCatalogue}>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
                    </Button>
                  }
                >
                  {catalogueError}
                </Notice>
              ) : matchingStandards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-500">
                  {guide.matchesJewelleryRecordsOnly
                    ? 'No published Consumer Products record currently mentions gold, silver, jewellery, precious metal, fineness, or hallmarking. Search the full catalogue or ask AI for general information.'
                    : 'No published catalogue record currently matches this category. Search the full catalogue or ask AI for general information.'}
                  <div className="mt-3">
                    <Link to="/app/standards" className={buttonClasses('soft', 'sm')}>
                      Search the catalogue <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {guide.catalogueNote ? (
                    <p className="mb-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-500">
                      {guide.catalogueNote}
                    </p>
                  ) : null}
                  <ul className="space-y-3">
                    {matchingStandards.map((standard) => (
                      <li key={standard.id} className="rounded-xl border border-slate-200 bg-white p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-brand-600 px-2 py-1 font-mono text-[11px] font-bold text-white">
                            {standard.is_number}
                          </span>
                          <Badge tone="outline">{standard.publication_year}</Badge>
                          <Badge tone={statusTone(standard.standard_status)}>
                            {STANDARD_STATUS_LABELS[standard.standard_status]}
                          </Badge>
                        </div>
                        <h4 className="mt-2 font-display text-sm font-bold text-slate-900">{standard.title}</h4>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{standard.description}</p>
                        <p className="mt-2 text-[11px] text-slate-400">
                          Last verified: {formatVerifiedDate(standard.last_verified_at)}. Lifecycle status is the
                          status recorded on the BIS portal at that verification; catalogue visibility is
                          separate.
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold">
                          <Link
                            to={`/app/standards/${standard.id}`}
                            className="rounded text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            View details
                          </Link>
                          <a
                            href={standard.official_reference_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            Official BIS page <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                          <Link
                            to={assistantHrefForStandard(standard)}
                            className="inline-flex items-center gap-1 rounded text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            <Sparkles className="h-3 w-3" aria-hidden="true" /> Ask AI
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <Card className="p-5 sm:p-6">
              <h3 className="font-display text-base font-bold text-slate-900">Official BIS reference links</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                These links open official BIS pages or portals named in the original guides.
              </p>
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {guide.links.map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-full items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-brand-200 hover:bg-brand-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                    >
                      <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-slate-800">{link.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{link.note}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </Card>

            <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
              <p className="flex items-center gap-2 text-sm font-bold text-brand-900">
                <Sparkles className="h-4 w-4 text-brand-600" aria-hidden="true" /> Need help choosing?
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Ask the assistant a question about this industry, or start the wizard to see routes and a
                checklist for your product.
              </p>
              <div className="mt-4 space-y-2">
                <Link
                  to={certificationPathForIndustry(guide)}
                  className={buttonClasses('primary', 'sm', 'w-full')}
                >
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Start guidance
                </Link>
                <Link
                  to={assistantHrefForIndustry(guide)}
                  className={buttonClasses('soft', 'sm', 'w-full bg-white')}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Ask the assistant
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
