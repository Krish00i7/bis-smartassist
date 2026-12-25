import { useEffect, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, GitCompareArrows, Info, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { EmptyState } from '../components/ui/EmptyState';
import { fieldBase } from '../components/ui/Field';
import { useAppState } from '../context/AppStateContext';
import { usePublishedStandards } from '../hooks/usePublishedStandards';
import {
  LIMITED_CATALOGUE_TEXT,
  LIMITED_CATALOGUE_TITLE,
  STANDARD_STATUS_LABELS,
  formatVerifiedDate,
  type StandardRecord,
} from '../lib/standardsCatalogue';
import { cn } from '../lib/cn';

interface CompareRow {
  label: string;
  render: (standard: StandardRecord) => ReactNode;
}

function statusTone(status: StandardRecord['standard_status']) {
  if (status === 'published') return 'success' as const;
  if (status === 'withdrawn') return 'saffron' as const;
  return 'neutral' as const;
}

const COMPARE_ROWS: CompareRow[] = [
  {
    label: 'Category',
    render: (standard) => standard.category,
  },
  {
    label: 'IS number',
    render: (standard) => <span className="font-mono font-semibold text-slate-800">{standard.is_number}</span>,
  },
  {
    label: 'Publication year',
    render: (standard) => standard.publication_year,
  },
  {
    label: 'Standard status',
    render: (standard) => (
      <Badge tone={statusTone(standard.standard_status)}>
        {STANDARD_STATUS_LABELS[standard.standard_status]}
      </Badge>
    ),
  },
  {
    label: 'Verified summary',
    render: (standard) => <span className="leading-relaxed">{standard.description}</span>,
  },
  {
    label: 'Last verified',
    render: (standard) => formatVerifiedDate(standard.last_verified_at),
  },
  {
    label: 'Official BIS reference',
    render: (standard) => (
      <a
        href={standard.official_reference_url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        Open BIS page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </a>
    ),
  },
];

export function ComparePage() {
  const {
    compareIds,
    compareLimitReached,
    toggleCompare,
    removeFromCompare,
    clearCompare,
    addActivity,
  } = useAppState();
  const { standards, loading, error, reload } = usePublishedStandards();

  // Drop comparison picks that are no longer in the published catalogue.
  useEffect(() => {
    if (loading || error) return;
    const valid = new Set(standards.map((standard) => standard.id));
    for (const id of compareIds) {
      if (!valid.has(id)) removeFromCompare(id);
    }
  }, [loading, error, standards, compareIds, removeFromCompare]);

  const compareStandards = useMemo(
    () =>
      compareIds
        .map((id) => standards.find((standard) => standard.id === id))
        .filter((standard): standard is StandardRecord => Boolean(standard)),
    [compareIds, standards],
  );

  const available = standards.filter((standard) => !compareIds.includes(standard.id));
  const slots = [0, 1, 2];

  function handlePick(id: string) {
    if (!id) return;
    const standard = standards.find((item) => item.id === id);
    toggleCompare(id);
    if (standard) {
      addActivity('compare', 'Added a standard to comparison', `${standard.is_number} · ${standard.title}`);
    }
  }

  function handleRemove(id: string) {
    const standard = standards.find((item) => item.id === id);
    removeFromCompare(id);
    if (standard) {
      addActivity('compare', 'Removed a standard from comparison', standard.is_number);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Compare Standards"
        description="Place two or three catalogue records side by side and compare their verified metadata. The catalogue does not show technical requirements or compliance differences."
        actions={
          <>
            <Badge tone="brand" className="h-8 px-3 text-xs">
              {compareStandards.length} of 3 selected
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              onClick={clearCompare}
              disabled={compareIds.length === 0}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear all
            </Button>
          </>
        }
      />

      <Notice tone="info" icon={Info} title={LIMITED_CATALOGUE_TITLE}>
        {LIMITED_CATALOGUE_TEXT}
      </Notice>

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
          <section aria-labelledby="compare-slots-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="compare-slots-heading" className="font-display text-lg font-bold text-slate-900">
                  Choose records to compare
                </h2>
                <p className="text-sm text-slate-500">
                  Pick catalogue records below, or use the Compare button in Standards Search. Choose two or three
                  records.
                </p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {slots.map((index) => {
                const standard = compareStandards[index];
                if (standard) {
                  return (
                    <Card key={standard.id} className="flex flex-col p-4">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-brand-600 px-2 py-1 font-mono text-[11px] font-bold text-white">
                          {standard.is_number}
                        </span>
                        <Badge tone={statusTone(standard.standard_status)}>
                          {STANDARD_STATUS_LABELS[standard.standard_status]}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => handleRemove(standard.id)}
                          aria-label={`Remove ${standard.is_number} from comparison`}
                          className="ml-auto rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="mt-2.5 font-display text-sm font-bold leading-snug text-slate-900">
                        {standard.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {standard.category} · {standard.publication_year}
                      </p>
                    </Card>
                  );
                }

                const isNext = index === compareIds.length && !compareLimitReached;
                return (
                  <div
                    key={`slot-${index}`}
                    className={cn(
                      'flex min-h-[108px] flex-col justify-center rounded-2xl border border-dashed p-4',
                      isNext ? 'border-brand-200 bg-brand-50/30' : 'border-slate-200 bg-slate-50/50',
                    )}
                  >
                    {isNext ? (
                      <>
                        <label
                          htmlFor={`compare-slot-${index}`}
                          className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-600"
                        >
                          Slot {index + 1} — add a standard
                        </label>
                        <div className="relative mt-2">
                          <select
                            id={`compare-slot-${index}`}
                            value=""
                            onChange={(event) => handlePick(event.target.value)}
                            className={cn(fieldBase, 'appearance-none pr-9')}
                          >
                            <option value="">Choose a record…</option>
                            {available.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.is_number} — {item.title}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                          />
                        </div>
                      </>
                    ) : (
                      <p className="text-center text-xs font-medium text-slate-400">Empty slot</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {compareStandards.length === 0 ? (
            <EmptyState
              icon={GitCompareArrows}
              title="Nothing to compare yet"
              description="Choose a standard in the first slot, or add records from Standards Search. You can compare two or three records at a time."
              action={
                <Link to="/app/standards" className={buttonClasses('secondary', 'sm')}>
                  Browse standards
                </Link>
              }
              className="bg-white py-14"
            />
          ) : (
            <>
              {compareStandards.length === 1 ? (
                <Notice tone="info" icon={Info} title="Add one more record">
                  Add at least one more standard to compare two or three records side by side.
                </Notice>
              ) : null}

              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                    <caption className="sr-only">
                      Side-by-side comparison of selected catalogue records using verified metadata only.
                    </caption>
                    <thead>
                      <tr className="bg-slate-50/80">
                        <th
                          scope="col"
                          className="w-44 border-b border-slate-200 px-5 py-4 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400"
                        >
                          Field
                        </th>
                        {compareStandards.map((standard) => (
                          <th
                            key={standard.id}
                            scope="col"
                            className="min-w-[220px] border-b border-l border-slate-200 px-5 py-4 align-top"
                          >
                            <Link
                              to={`/app/standards/${standard.id}`}
                              className="rounded font-display text-[15px] font-bold leading-snug text-slate-900 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                            >
                              {standard.title}
                            </Link>
                            <div className="mt-1.5 flex items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-brand-700">
                                {standard.is_number}
                              </span>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {COMPARE_ROWS.map((row, rowIndex) => (
                        <tr key={row.label} className={rowIndex % 2 === 1 ? 'bg-slate-50/40' : undefined}>
                          <th
                            scope="row"
                            className="border-t border-slate-100 px-5 py-4 align-top text-xs font-semibold text-slate-500"
                          >
                            {row.label}
                          </th>
                          {compareStandards.map((standard) => (
                            <td
                              key={standard.id}
                              className="border-l border-t border-slate-100 px-5 py-4 align-top text-slate-700"
                            >
                              {row.render(standard)}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr>
                        <th
                          scope="row"
                          className="border-t border-slate-100 px-5 py-4 align-top text-xs font-semibold text-slate-500"
                        >
                          Actions
                        </th>
                        {compareStandards.map((standard) => (
                          <td key={standard.id} className="border-l border-t border-slate-100 px-5 py-4 align-top">
                            <div className="flex flex-wrap items-center gap-3">
                              <Link
                                to={`/app/standards/${standard.id}`}
                                className="inline-flex items-center gap-1 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                              >
                                View details <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleRemove(standard.id)}
                                className="rounded text-xs font-semibold text-slate-400 transition hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Card>

              <Notice tone="neutral" icon={Info} title="Compare verified metadata only">
                This view compares catalogue metadata. It does not claim technical differences, compliance
                requirements, or applicability. Open the official BIS pages for the standards themselves.
              </Notice>
            </>
          )}
        </>
      )}
    </div>
  );
}
