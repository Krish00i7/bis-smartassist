import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GitCompareArrows, Info, Loader2, RefreshCw, Search, SearchX, Sparkles, X } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { EmptyState } from '../components/ui/EmptyState';
import { fieldBase } from '../components/ui/Field';
import { StandardCard } from '../components/standards/StandardCard';
import { useAppState } from '../context/AppStateContext';
import { usePublishedStandards } from '../hooks/usePublishedStandards';
import {
  LIMITED_CATALOGUE_TEXT,
  LIMITED_CATALOGUE_TITLE,
  STANDARD_CATEGORIES,
  matchesStandardQuery,
} from '../lib/standardsCatalogue';
import { cn } from '../lib/cn';

function chipClass(active: boolean) {
  return cn(
    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
    active
      ? 'border-brand-600 bg-brand-600 text-white'
      : 'border-slate-200 bg-white text-slate-600 hover:border-brand-200 hover:bg-brand-50/50 hover:text-brand-700',
  );
}

export function StandardsPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const { standards, loading, error, reload } = usePublishedStandards();
  const { compareIds, removeFromCompare } = useAppState();

  // Drop comparison picks that are no longer in the published catalogue.
  useEffect(() => {
    if (loading || error) return;
    const valid = new Set(standards.map((standard) => standard.id));
    for (const id of compareIds) {
      if (!valid.has(id)) removeFromCompare(id);
    }
  }, [loading, error, standards, compareIds, removeFromCompare]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const standard of standards) {
      counts[standard.category] = (counts[standard.category] ?? 0) + 1;
    }
    return counts;
  }, [standards]);

  const filtered = useMemo(() => {
    return standards.filter((standard) => {
      if (category !== 'All' && standard.category !== category) return false;
      return matchesStandardQuery(standard, query);
    });
  }, [standards, query, category]);

  const compareStandards = useMemo(
    () =>
      compareIds
        .map((id) => standards.find((standard) => standard.id === id))
        .filter((standard): standard is NonNullable<typeof standard> => Boolean(standard)),
    [compareIds, standards],
  );

  const trimmedQuery = query.trim();
  const hasFilters = trimmedQuery.length > 0 || category !== 'All';
  const clearFilters = () => {
    setQuery('');
    setCategory('All');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Standards Search"
        description="Search the verified Indian Standards catalogue by IS number, title, category, or keyword. Save records or select up to three to compare."
        actions={
          <>
            <Link
              to="/app/assistant?q=Help%20me%20understand%20an%20Indian%20Standard%20and%20how%20to%20check%20it%20on%20the%20official%20BIS%20page."
              className={buttonClasses('secondary', 'md')}
            >
              <Sparkles className="h-4 w-4 text-saffron-600" aria-hidden="true" /> Ask AI
            </Link>
            <Link to="/app/compare" className={buttonClasses('secondary', 'md')}>
              <GitCompareArrows className="h-4 w-4 text-brand-600" aria-hidden="true" /> Compare ({compareStandards.length}/3)
            </Link>
          </>
        }
      />

      <Notice tone="info" icon={Info} title={LIMITED_CATALOGUE_TITLE}>
        {LIMITED_CATALOGUE_TEXT}
      </Notice>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-4">
          <div className="relative">
            <label htmlFor="standards-search" className="sr-only">
              Search Indian Standards
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="standards-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by IS number, title, category, or keyword…"
              className={cn(fieldBase, 'pl-10 pr-10')}
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search text"
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div>
            <p id="category-filter-label" className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
              Filter by category
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="category-filter-label">
              <button
                type="button"
                onClick={() => setCategory('All')}
                aria-pressed={category === 'All'}
                className={chipClass(category === 'All')}
              >
                All <span className="opacity-60">{standards.length}</span>
              </button>
              {STANDARD_CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  aria-pressed={category === item}
                  className={chipClass(category === item)}
                >
                  {item} <span className="opacity-60">{categoryCounts[item] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="flex min-h-[220px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
            Loading the standards catalogue…
          </p>
        </div>
      ) : error ? (
        <Notice
          tone="danger"
          title="The standards catalogue could not be loaded"
          action={
            <Button variant="secondary" size="sm" onClick={reload}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
            </Button>
          }
        >
          {error}
        </Notice>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-500">
              Showing <span className="font-semibold text-slate-800">{filtered.length}</span> of {standards.length}{' '}
              catalogue records
              {category !== 'All' ? (
                <>
                  {' '}
                  in <span className="font-semibold text-slate-800">{category}</span>
                </>
              ) : null}
              {trimmedQuery ? (
                <>
                  {' '}
                  for “<span className="font-semibold text-slate-800">{trimmedQuery}</span>”
                </>
              ) : null}
            </p>
            {hasFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>

          {standards.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No published catalogue records yet"
              description="The standards catalogue is empty. An administrator can add and publish verified records from the Standards Catalogue admin page."
              className="bg-white py-14"
            />
          ) : filtered.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {filtered.map((standard) => (
                <StandardCard key={standard.id} standard={standard} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={SearchX}
              title="No catalogue records match"
              description="Try a different IS number or keyword, or clear the filters to see all published records."
              action={
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
              className="bg-white py-14"
            />
          )}
        </>
      )}

      {compareStandards.length > 0 ? (
        <div className="sticky bottom-4 z-20">
          <div className="flex flex-col gap-3 rounded-2xl border border-brand-100 bg-white/95 p-3.5 shadow-xl shadow-brand-950/10 backdrop-blur sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Selected to compare</span>
              {compareStandards.map((standard) => (
                <span
                  key={standard.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 py-1 pl-2 pr-1 text-xs font-semibold text-brand-700"
                >
                  <span className="font-mono">{standard.is_number}</span>
                  <button
                    type="button"
                    onClick={() => removeFromCompare(standard.id)}
                    aria-label={`Remove ${standard.is_number} from comparison`}
                    className="rounded p-0.5 text-brand-400 transition hover:bg-brand-100 hover:text-brand-800"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <span className="text-xs text-slate-400">{compareStandards.length}/3</span>
            </div>
            {compareStandards.length < 2 ? (
              <span className="text-xs text-slate-500">
                Add {2 - compareStandards.length} more to compare.
              </span>
            ) : null}
            {compareStandards.length >= 2 ? (
              <Link to="/app/compare" className={buttonClasses('primary', 'sm')}>
                Compare now <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Button variant="primary" size="sm" disabled>
                Compare now <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
