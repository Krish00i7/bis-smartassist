import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Check,
  ExternalLink,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Button, buttonClasses } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Notice } from '../components/ui/Notice';
import { EmptyState } from '../components/ui/EmptyState';
import { useAppState } from '../context/AppStateContext';
import {
  LIMITED_CATALOGUE_TEXT,
  LIMITED_CATALOGUE_TITLE,
  STANDARD_STATUS_LABELS,
  fetchPublishedStandard,
  formatVerifiedDate,
  type StandardRecord,
} from '../lib/standardsCatalogue';

function statusTone(status: StandardRecord['standard_status']) {
  if (status === 'published') return 'success' as const;
  if (status === 'withdrawn') return 'saffron' as const;
  return 'neutral' as const;
}

export function StandardDetailPage() {
  const { standardId } = useParams<{ standardId: string }>();
  const {
    savedIds,
    toggleSaved,
    compareIds,
    toggleCompare,
    compareLimitReached,
    addActivity,
  } = useAppState();
  const lastLoggedRef = useRef<string | null>(null);

  const [standard, setStandard] = useState<StandardRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setStandard(null);
    if (!standardId) {
      setLoading(false);
      return;
    }
    void (async () => {
      const result = await fetchPublishedStandard(standardId);
      if (cancelled) return;
      if (result.ok) {
        setStandard(result.data);
        setError(null);
      } else {
        setStandard(null);
        setError(result.error);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [standardId, tick]);

  useEffect(() => {
    if (standard && lastLoggedRef.current !== standard.id) {
      lastLoggedRef.current = standard.id;
      addActivity('standard', `Viewed ${standard.is_number}`, standard.title);
    }
  }, [standard, addActivity]);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[320px] max-w-5xl items-center justify-center">
        <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
          Loading standard details…
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          to="/app/standards"
          className="inline-flex items-center gap-1.5 rounded text-sm font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to standards search
        </Link>
        <Notice
          tone="danger"
          title="This standard could not be loaded"
          action={
            <Button variant="secondary" size="sm" onClick={() => setTick((value) => value + 1)}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
            </Button>
          }
        >
          {error}
        </Notice>
      </div>
    );
  }

  if (!standard) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          to="/app/standards"
          className="inline-flex items-center gap-1.5 rounded text-sm font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to standards search
        </Link>
        <EmptyState
          icon={Info}
          title="Standard record not found"
          description="This record is not in the published catalogue. It may have been removed, unpublished, or the link may be wrong."
          action={
            <Link to="/app/standards" className={buttonClasses('primary', 'sm')}>
              Browse the catalogue
            </Link>
          }
          className="bg-white py-14"
        />
      </div>
    );
  }

  const saved = savedIds.includes(standard.id);
  const inCompare = compareIds.includes(standard.id);
  const compareDisabled = !inCompare && compareLimitReached;
  const assistantQuery = encodeURIComponent(
    `Explain ${standard.is_number} (${standard.title}) in simple words. Use the verified catalogue record and my sources. Include what the record covers and remind me to check the official BIS page.`,
  );
  const assistantHref = `/app/assistant?q=${assistantQuery}&standardId=${encodeURIComponent(standard.id)}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        to="/app/standards"
        className="inline-flex items-center gap-1.5 rounded text-sm font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to standards search
      </Link>

      <Notice tone="info" icon={Info} title={LIMITED_CATALOGUE_TITLE}>
        {LIMITED_CATALOGUE_TEXT}
      </Notice>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 bg-gradient-to-br from-white via-white to-brand-50/40 p-6 sm:p-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Standard details</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-brand-600 px-2.5 py-1 font-mono text-xs font-bold text-white">
              {standard.is_number}
            </span>
            <Badge tone={statusTone(standard.standard_status)}>
              {STANDARD_STATUS_LABELS[standard.standard_status]}
            </Badge>
            <Badge tone="neutral">{standard.category}</Badge>
            <Badge tone="outline">{standard.publication_year}</Badge>
          </div>

          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {standard.title}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600">{standard.description}</p>

          <div className="mt-6 flex flex-wrap gap-2">
            <Button
              variant={saved ? 'primary' : 'secondary'}
              onClick={() => toggleSaved(standard.id)}
              aria-pressed={saved}
            >
              {saved ? (
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" aria-hidden="true" />
              )}
              {saved ? 'Saved' : 'Save standard'}
            </Button>
            <Button
              variant={inCompare ? 'saffron' : 'secondary'}
              onClick={() => toggleCompare(standard.id)}
              disabled={compareDisabled}
              aria-pressed={inCompare}
              title={compareDisabled ? 'Remove one standard from the comparison first (limit: 3)' : undefined}
            >
              {inCompare ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {inCompare ? 'In comparison' : 'Add to compare'}
            </Button>
            <a
              href={standard.official_reference_url}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses('secondary', 'md')}
            >
              Official BIS page <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <Link to={assistantHref} className={buttonClasses('soft', 'md')}>
              <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask AI
            </Link>
          </div>
        </div>

        <div className="grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.6fr)]">
          <div className="space-y-7 p-6 sm:p-8">
            <section>
              <h2 className="font-display text-base font-bold text-slate-900">Independently written summary</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{standard.description}</p>
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                This summary is written by BIS SmartAssist. It is not copied BIS text and does not list technical
                requirements. Open the official BIS page for the full standard and amendments.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-slate-900">What this catalogue shows</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-400" aria-hidden="true" />
                  Verified catalogue metadata: IS number, title, publication year, category and recorded
                  lifecycle status. Catalogue publication is only visibility in this catalogue, not a lifecycle
                  status.
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-400" aria-hidden="true" />
                  The official BIS reference link and the date this record was last verified.
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-400" aria-hidden="true" />
                  The catalogue does not show clause-level requirements or compliance advice.
                </li>
              </ul>
            </section>
          </div>

          <aside className="border-t border-slate-100 bg-slate-50/60 p-6 sm:p-8 md:border-l md:border-t-0">
            <h2 className="font-display text-base font-bold text-slate-900">Record metadata</h2>
            <dl className="mt-4 space-y-3.5 text-sm">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">IS number</dt>
                <dd className="mt-1 font-mono font-semibold text-slate-700">{standard.is_number}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Publication year
                </dt>
                <dd className="mt-1 font-medium text-slate-700">{standard.publication_year}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Category</dt>
                <dd className="mt-1 font-medium text-slate-700">{standard.category}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Lifecycle status recorded on BIS portal
                </dt>
                <dd className="mt-1.5">
                  <Badge tone={statusTone(standard.standard_status)}>
                    {STANDARD_STATUS_LABELS[standard.standard_status]}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Last verified
                </dt>
                <dd className="mt-1 font-medium text-slate-700">{formatVerifiedDate(standard.last_verified_at)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Metadata source</dt>
                <dd className="mt-1 font-medium text-slate-700">BIS Standards Portal</dd>
              </div>
            </dl>
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-500">
              Status and title can change when BIS revises a standard. Always check the official BIS reference
              page before you rely on this record.
            </div>
          </aside>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link
          to="/app/standards"
          className="inline-flex items-center gap-1.5 rounded font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to search
        </Link>
        <Link
          to="/app/compare"
          className="inline-flex items-center gap-1.5 rounded font-semibold text-slate-600 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          Open comparison <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
