import { Link } from 'react-router-dom';
import { ArrowUpRight, Bookmark, BookmarkCheck, Check, ExternalLink, Plus, Sparkles } from 'lucide-react';
import type { StandardRecord } from '../../lib/standardsCatalogue';
import { STANDARD_STATUS_LABELS, formatVerifiedDate } from '../../lib/standardsCatalogue';
import { useAppState } from '../../context/AppStateContext';
import { Badge } from '../ui/Badge';
import { cn } from '../../lib/cn';

function statusTone(status: StandardRecord['standard_status']) {
  if (status === 'published') return 'success' as const;
  if (status === 'withdrawn') return 'saffron' as const;
  return 'neutral' as const;
}

export function StandardCard({ standard }: { standard: StandardRecord }) {
  const { savedIds, toggleSaved, compareIds, toggleCompare, compareLimitReached } = useAppState();
  const saved = savedIds.includes(standard.id);
  const inCompare = compareIds.includes(standard.id);
  const compareDisabled = !inCompare && compareLimitReached;
  const askHref = `/app/assistant?q=${encodeURIComponent(
    `Explain ${standard.is_number} (${standard.title}) in simple words. Include what the standard covers and remind me to check the official BIS page.`,
  )}&standardId=${encodeURIComponent(standard.id)}`;

  return (
    <article className="flex h-full flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-900/[0.03] transition duration-200 hover:border-brand-200 hover:shadow-md hover:shadow-brand-950/[0.05]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-brand-50 px-2 py-1 font-mono text-[11px] font-bold tracking-wide text-brand-700">
          {standard.is_number}
        </span>
        <Badge tone={statusTone(standard.standard_status)}>{STANDARD_STATUS_LABELS[standard.standard_status]}</Badge>
        <span className="ml-auto text-[11px] font-semibold text-slate-400">{standard.category}</span>
      </div>

      <h2 className="mt-3 font-display text-lg font-bold leading-snug text-slate-900">
        <Link
          to={`/app/standards/${standard.id}`}
          className="rounded-sm transition hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          {standard.title}
        </Link>
      </h2>
      <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-slate-500">{standard.description}</p>

      <dl className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <div className="flex gap-1">
          <dt className="font-medium text-slate-400">Year:</dt>
          <dd className="font-semibold text-slate-600">{standard.publication_year}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="font-medium text-slate-400">Verified:</dt>
          <dd className="font-semibold text-slate-600">{formatVerifiedDate(standard.last_verified_at)}</dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <Link
          to={`/app/standards/${standard.id}`}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-brand-700 transition hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          View details <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <a
          href={standard.official_reference_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          BIS page <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        <Link
          to={askHref}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-saffron-800 transition hover:bg-saffron-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Ask AI
        </Link>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggleSaved(standard.id)}
            aria-pressed={saved}
            aria-label={
              saved ? `Remove ${standard.is_number} from saved standards` : `Save ${standard.is_number} to saved standards`
            }
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
              saved ? 'bg-brand-600 text-white hover:bg-brand-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
            )}
          >
            {saved ? (
              <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {saved ? 'Saved' : 'Save'}
          </button>
          <button
            type="button"
            onClick={() => toggleCompare(standard.id)}
            disabled={compareDisabled}
            aria-pressed={inCompare}
            aria-label={
              inCompare ? `Remove ${standard.is_number} from comparison` : `Add ${standard.is_number} to comparison`
            }
            title={compareDisabled ? 'Remove one standard from the comparison first (limit: 3)' : undefined}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-45',
              inCompare
                ? 'bg-saffron-100 text-saffron-900 hover:bg-saffron-200'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
            )}
          >
            {inCompare ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {inCompare ? 'In compare' : 'Compare'}
          </button>
        </div>
      </div>
    </article>
  );
}
