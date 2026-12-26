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
    <article className="flex h-full flex-col rounded-2xl border border-line/80 bg-surface p-5 shadow-sm shadow-black/[0.03] transition duration-200 hover:border-brand-soft-line hover:shadow-md hover:shadow-brand-950/[0.05]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-brand-soft px-2 py-1 font-mono text-[11px] font-bold tracking-wide text-accent">
          {standard.is_number}
        </span>
        <Badge tone={statusTone(standard.standard_status)}>{STANDARD_STATUS_LABELS[standard.standard_status]}</Badge>
        <span className="ml-auto text-[11px] font-semibold text-ink-subtle">{standard.category}</span>
      </div>

      <h2 className="mt-3 font-display text-lg font-bold leading-snug text-ink">
        <Link
          to={`/app/standards/${standard.id}`}
          className="rounded-sm transition hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          {standard.title}
        </Link>
      </h2>
      <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-ink-muted">{standard.description}</p>

      <dl className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        <div className="flex gap-1">
          <dt className="font-medium text-ink-subtle">Year:</dt>
          <dd className="font-semibold text-ink-soft">{standard.publication_year}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="font-medium text-ink-subtle">Verified:</dt>
          <dd className="font-semibold text-ink-soft">{formatVerifiedDate(standard.last_verified_at)}</dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-4">
        <Link
          to={`/app/standards/${standard.id}`}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-accent transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          View details <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <a
          href={standard.official_reference_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-ink-soft transition hover:bg-surface-inset hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          BIS page <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        <Link
          to={askHref}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-warn-strong transition hover:bg-warn-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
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
              saved ? 'bg-brand-600 text-white hover:bg-brand-700' : 'text-ink-muted hover:bg-surface-inset hover:text-ink',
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
                ? 'bg-warn-soft-strong text-warn-strong hover:bg-warn-soft-line'
                : 'text-ink-muted hover:bg-surface-inset hover:text-ink',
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
