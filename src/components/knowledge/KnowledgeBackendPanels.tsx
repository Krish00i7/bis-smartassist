import { useEffect, useState } from 'react';
import {
  BookMarked,
  ChevronDown,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { normalizeLegacyBrandText } from '../../lib/brand';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { EmptyState } from '../ui/EmptyState';
import { Select } from '../ui/Field';
import {
  embedPendingChunks,
  getRun,
  kbErrorMessage,
  listDocumentVersions,
  listDocuments,
  listErrors,
  listRuns,
  startManualRun,
  type DocumentStatus,
  type KbDocumentHeader,
  type KbDocumentSummary,
  type KbDocumentVersionSummary,
  type KbFailedDocumentSummary,
  type KbRunDetail,
  type KbRunErrorEntry,
  type KbRunErrorRow,
  type KbRunSummary,
  type KbSource,
} from '../../lib/kbAdmin';
import { formatTimestamp } from '../../lib/knowledge';

const RUN_PAGE_SIZE = 20;
const DOCUMENT_PAGE_SIZE = 20;

const DOCUMENT_STATUS_OPTIONS: { value: DocumentStatus; label: string }[] = [
  { value: 'discovered', label: 'Discovered' },
  { value: 'fetched', label: 'Fetched' },
  { value: 'unchanged', label: 'Unchanged' },
  { value: 'failed', label: 'Failed' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'blocked', label: 'Blocked' },
];

function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex min-h-[160px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
        {label}
      </p>
    </div>
  );
}

function LoadErrorNotice({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <Notice
      tone="danger"
      title={title}
      action={
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
        </Button>
      }
    >
      {message}
    </Notice>
  );
}

function RunStatusBadge({ status }: { status: string }) {
  const tone: BadgeTone =
    status === 'succeeded'
      ? 'success'
      : status === 'partial'
        ? 'saffron'
        : status === 'running' || status === 'queued'
          ? 'brand'
          : 'neutral';
  if (status === 'failed') {
    return <Badge className="bg-rose-50 text-rose-700">{status}</Badge>;
  }
  return <Badge tone={tone}>{status}</Badge>;
}

function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  if (status === 'failed') return <Badge className="bg-rose-50 text-rose-700">failed</Badge>;
  if (status === 'fetched' || status === 'unchanged') return <Badge tone="success">{status}</Badge>;
  if (status === 'blocked') return <Badge tone="saffron">{status}</Badge>;
  return <Badge tone="outline">{status}</Badge>;
}

/* -------------------------------------------------------------------------- */
/* Ingestion runs                                                             */
/* -------------------------------------------------------------------------- */

export function RunsPanel({ sources }: { sources: KbSource[] }) {
  const [runs, setRuns] = useState<KbRunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const [triggerSourceId, setTriggerSourceId] = useState('');
  const [starting, setStarting] = useState(false);
  const [triggerFeedback, setTriggerFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null,
  );

  const [detail, setDetail] = useState<KbRunDetail | null>(null);
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const eligibleSources = sources.filter(
    (source) => source.status === 'approved' && source.path_counts.approved > 0,
  );
  const selectedTriggerSource =
    eligibleSources.find((source) => source.id === triggerSourceId) ?? eligibleSources[0] ?? null;
  const activeRun = runs.find((run) => run.status === 'queued' || run.status === 'running') ?? null;
  const hasActiveRun = activeRun !== null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetailError(null);
    setDetailLoadingId(null);
    void (async () => {
      const res = await listRuns({ limit: RUN_PAGE_SIZE, offset: 0 });
      if (cancelled) return;
      if (!res.ok) {
        setRuns([]);
        setHasMore(false);
        setError(kbErrorMessage(res));
      } else {
        setRuns(res.data.runs);
        setHasMore(res.data.runs.length === RUN_PAGE_SIZE);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = window.setTimeout(() => setRefreshTick((value) => value + 1), 4000);
    return () => window.clearTimeout(timer);
  }, [hasActiveRun, refreshTick]);

  async function handleStartRun() {
    if (!selectedTriggerSource || starting || loading || hasActiveRun) return;
    setStarting(true);
    setTriggerFeedback(null);
    try {
      const res = await startManualRun(selectedTriggerSource.id);
      if (!res.ok) {
        setTriggerFeedback({ tone: 'danger', message: kbErrorMessage(res) });
        return;
      }
      setTriggerFeedback({
        tone: 'success',
        message: `Run queued for ${normalizeLegacyBrandText(selectedTriggerSource.name)}. The worker checks robots.txt first, then fetches approved HTML pages one at a time.`,
      });
      setRefreshTick((value) => value + 1);
    } finally {
      setStarting(false);
    }
  }

  async function loadMore() {
    if (loadingMore || loading) return;
    setLoadingMore(true);
    setError(null);
    try {
      const res = await listRuns({ limit: RUN_PAGE_SIZE, offset: runs.length });
      if (!res.ok) {
        setError(kbErrorMessage(res));
        return;
      }
      setRuns((previous) => [...previous, ...res.data.runs]);
      setHasMore(res.data.runs.length === RUN_PAGE_SIZE);
    } finally {
      setLoadingMore(false);
    }
  }

  async function openDetail(runId: string) {
    if (detailLoadingId) return;
    setDetailLoadingId(runId);
    setDetailError(null);
    try {
      const res = await getRun(runId);
      if (!res.ok) {
        setDetail(null);
        setDetailError(kbErrorMessage(res));
        return;
      }
      setDetail(res.data.run);
    } finally {
      setDetailLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Notice tone="info" title="Manual ingestion pilot">
        Start a manual run for an approved source. The worker checks robots.txt first and fetches only approved canonical
        HTML paths where the source and path are approved and all three checks are verified. Up to 15 pages run one at a
        time with a polite delay. Links are not followed and PDFs are not fetched.
      </Notice>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Ingestion runs</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Manual run history from Supabase. Rows are ordered newest first and load in pages of {RUN_PAGE_SIZE}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRefreshTick((value) => value + 1)}
              disabled={loading || loadingMore}
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Refresh
            </Button>
          </div>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="font-display text-sm font-bold text-slate-900">Start manual ingestion</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              The pilot limit is 15 approved HTML pages per run. One run can be queued or running at a time. Manual runs
              need KB_ADMIN_WRITE_ENABLED and KB_INGEST_ENABLED on the deployed functions.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Select
                id="kb-run-source"
                label="Approved source"
                value={selectedTriggerSource?.id ?? ''}
                onChange={(event) => {
                  setTriggerSourceId(event.target.value);
                  setTriggerFeedback(null);
                }}
                disabled={starting || hasActiveRun || eligibleSources.length === 0}
                containerClassName="min-w-[240px] flex-1 sm:max-w-md"
                className="py-2"
              >
                {eligibleSources.length === 0 ? (
                  <option value="">No approved source with an approved path</option>
                ) : (
                  eligibleSources.map((source) => (
                    <option key={source.id} value={source.id}>
                      {normalizeLegacyBrandText(source.name)} ({source.path_counts.approved} approved path
                      {source.path_counts.approved === 1 ? '' : 's'})
                    </option>
                  ))
                )}
              </Select>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleStartRun()}
                disabled={!selectedTriggerSource || starting || loading || hasActiveRun}
                title={
                  hasActiveRun
                    ? 'Wait for the active run to finish.'
                    : 'Start a manual ingestion run for the selected source.'
                }
              >
                {starting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {starting ? 'Starting…' : 'Start manual run'}
              </Button>
            </div>
            {hasActiveRun ? (
              <p className="mt-2 text-xs text-slate-500">
                A run is already {activeRun?.status}. This list refreshes while it is active.
              </p>
            ) : null}
            {triggerFeedback ? (
              <Notice
                tone={triggerFeedback.tone === 'danger' ? 'danger' : 'info'}
                className="mt-3"
                title={triggerFeedback.tone === 'danger' ? 'Run not started' : 'Run queued'}
              >
                {triggerFeedback.message}
              </Notice>
            ) : null}
          </div>

          {error ? (
            <LoadErrorNotice
              title="Could not load ingestion runs"
              message={error}
              onRetry={() => setRefreshTick((value) => value + 1)}
            />
          ) : null}

          {detailError ? (
            <Notice
              tone="danger"
              title="Could not load run details"
              action={
                <Button variant="ghost" size="sm" onClick={() => setDetailError(null)}>
                  Dismiss
                </Button>
              }
            >
              {detailError}
            </Notice>
          ) : null}

          {detail ? (
            <RunDetailCard run={detail} onClose={() => setDetail(null)} />
          ) : null}

          {loading ? (
            <LoadingBlock label="Loading ingestion runs…" />
          ) : !error && runs.length === 0 ? (
            <EmptyState
              icon={RefreshCw}
              title="No ingestion runs have been recorded"
              description="Start a manual run for an approved source. Run records appear here after the worker accepts the run."
            />
          ) : runs.length > 0 ? (
            <>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3">Started</th>
                      <th className="px-4 py-3">Finished</th>
                      <th className="px-4 py-3">Pages</th>
                      <th className="px-4 py-3">Documents</th>
                      <th className="px-4 py-3">Chunks</th>
                      <th className="px-4 py-3">Errors</th>
                      <th className="px-4 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {runs.map((run) => (
                      <tr key={run.id} className="align-top">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-800">
                            {run.source_name ? normalizeLegacyBrandText(run.source_name) : 'Unknown source'}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-400">{run.trigger_type}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <RunStatusBadge status={run.status} />
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">{formatTimestamp(run.created_at)}</td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">{formatTimestamp(run.started_at)}</td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">{formatTimestamp(run.finished_at)}</td>
                        <td className="px-4 py-3.5 text-xs leading-relaxed text-slate-600">
                          <span className="font-semibold text-slate-800">{run.pages_attempted}</span> attempted
                          <br />
                          {run.pages_succeeded} ok · {run.pages_failed} failed · {run.pages_skipped} skipped
                        </td>
                        <td className="px-4 py-3.5 text-xs leading-relaxed text-slate-600">
                          <span className="font-semibold text-slate-800">{run.documents_created}</span> new ·{' '}
                          {run.documents_updated} updated
                          <br />
                          {run.documents_unchanged} unchanged
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">{run.chunks_created}</td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">{run.error_count}</td>
                        <td className="px-4 py-3.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void openDetail(run.id)}
                            disabled={detailLoadingId !== null}
                          >
                            {detailLoadingId === run.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Showing {runs.length} run{runs.length === 1 ? '' : 's'}.
                </span>
                {hasMore ? (
                  <Button variant="secondary" size="sm" onClick={() => void loadMore()} disabled={loadingMore}>
                    {loadingMore ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {loadingMore ? 'Loading…' : 'Load more runs'}
                  </Button>
                ) : (
                  <span>No more runs to load.</span>
                )}
              </div>
            </>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

function RunCounters({ run }: { run: KbRunDetail }) {
  const items = [
    { label: 'Max pages', value: run.max_pages },
    { label: 'Request delay', value: `${run.request_delay_ms} ms` },
    { label: 'Pages attempted', value: run.pages_attempted },
    { label: 'Pages succeeded', value: run.pages_succeeded },
    { label: 'Pages failed', value: run.pages_failed },
    { label: 'Pages skipped', value: run.pages_skipped },
    { label: 'Documents created', value: run.documents_created },
    { label: 'Documents updated', value: run.documents_updated },
    { label: 'Documents unchanged', value: run.documents_unchanged },
    { label: 'Chunks created', value: run.chunks_created },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{item.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-800">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RunErrorList({ errors }: { errors: KbRunErrorEntry[] }) {
  if (errors.length === 0) {
    return <p className="text-xs text-slate-500">No errors were stored for this run.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[560px] text-left text-xs">
        <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
          <tr>
            <th className="px-3 py-2">Stage</th>
            <th className="px-3 py-2">Code</th>
            <th className="px-3 py-2">Message</th>
            <th className="px-3 py-2">URL</th>
            <th className="px-3 py-2">At</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {errors.map((entry, index) => (
            <tr key={`${entry.code ?? 'error'}-${index}`} className="align-top">
              <td className="px-3 py-2 text-slate-600">{entry.stage ?? '—'}</td>
              <td className="px-3 py-2 font-mono text-slate-700">{entry.code ?? '—'}</td>
              <td className="px-3 py-2 text-slate-600">{entry.message ?? '—'}</td>
              <td className="max-w-[220px] break-all px-3 py-2 font-mono text-slate-500">{entry.url ?? '—'}</td>
              <td className="px-3 py-2 text-slate-500">{entry.at ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RunDetailCard({ run, onClose }: { run: KbRunDetail; onClose: () => void }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Run details · {run.source_name ? normalizeLegacyBrandText(run.source_name) : 'Unknown source'}
          </h3>
          <p className="mt-0.5 font-mono text-[11px] text-slate-400">{run.id}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" aria-hidden="true" /> Close
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <RunStatusBadge status={run.status} />
        <span>Trigger: {run.trigger_type}</span>
        <span>Created: {formatTimestamp(run.created_at)}</span>
        <span>Started: {formatTimestamp(run.started_at)}</span>
        <span>Finished: {formatTimestamp(run.finished_at)}</span>
      </div>

      {run.error_message ? (
        <Notice tone="danger" className="mt-3" title="Run error message">
          {run.error_message}
        </Notice>
      ) : null}

      <div className="mt-3">
        <RunCounters run={run} />
      </div>

      <div className="mt-3">
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
          Stored errors ({run.error_count})
        </p>
        <RunErrorList errors={run.errors} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Documents                                                                  */
/* -------------------------------------------------------------------------- */

export function DocumentsPanel() {
  const [statusFilter, setStatusFilter] = useState<'' | DocumentStatus>('');
  const [documents, setDocuments] = useState<KbDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const [detailDoc, setDetailDoc] = useState<KbDocumentSummary | null>(null);
  const [detailHeader, setDetailHeader] = useState<KbDocumentHeader | null>(null);
  const [versions, setVersions] = useState<KbDocumentVersionSummary[]>([]);
  const [versionsLoadingId, setVersionsLoadingId] = useState<string | null>(null);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [embedding, setEmbedding] = useState(false);
  const [embedFeedback, setEmbedFeedback] = useState<{ tone: 'info' | 'danger'; message: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetailDoc(null);
    setDetailHeader(null);
    setVersions([]);
    setVersionsError(null);
    setVersionsLoadingId(null);
    void (async () => {
      const res = await listDocuments({
        status: statusFilter || undefined,
        limit: DOCUMENT_PAGE_SIZE,
        offset: 0,
      });
      if (cancelled) return;
      if (!res.ok) {
        setDocuments([]);
        setHasMore(false);
        setError(kbErrorMessage(res));
      } else {
        setDocuments(res.data.documents);
        setHasMore(res.data.documents.length === DOCUMENT_PAGE_SIZE);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [statusFilter, refreshTick]);

  async function loadMore() {
    if (loadingMore || loading) return;
    setLoadingMore(true);
    setError(null);
    try {
      const res = await listDocuments({
        status: statusFilter || undefined,
        limit: DOCUMENT_PAGE_SIZE,
        offset: documents.length,
      });
      if (!res.ok) {
        setError(kbErrorMessage(res));
        return;
      }
      setDocuments((previous) => [...previous, ...res.data.documents]);
      setHasMore(res.data.documents.length === DOCUMENT_PAGE_SIZE);
    } finally {
      setLoadingMore(false);
    }
  }

  async function openVersions(doc: KbDocumentSummary) {
    if (versionsLoadingId) return;
    setVersionsLoadingId(doc.id);
    setVersionsError(null);
    setDetailDoc(doc);
    setDetailHeader(null);
    setVersions([]);
    try {
      const res = await listDocumentVersions(doc.id);
      if (!res.ok) {
        setVersionsError(kbErrorMessage(res));
        return;
      }
      setDetailHeader(res.data.document);
      setVersions(res.data.versions);
    } finally {
      setVersionsLoadingId(null);
    }
  }

  function closeVersions() {
    setDetailDoc(null);
    setDetailHeader(null);
    setVersions([]);
    setVersionsError(null);
  }

  async function handleEmbedPending() {
    if (embedding) return;
    setEmbedding(true);
    setEmbedFeedback(null);
    try {
      const res = await embedPendingChunks(64);
      if (!res.ok) {
        setEmbedFeedback({ tone: 'danger', message: kbErrorMessage(res) });
        return;
      }
      const { embed } = res.data;
      const more = embed.has_more ? ' More chunks are waiting. Run again to continue.' : '';
      setEmbedFeedback({
        tone: 'info',
        message: `Checked ${embed.found} pending chunk${embed.found === 1 ? '' : 's'}. Embedded ${embed.embedded}, failed ${embed.failed}.${more}`,
      });
      setRefreshTick((value) => value + 1);
    } finally {
      setEmbedding(false);
    }
  }

  return (
    <div className="space-y-4">
      <Notice tone="info" title="Stored documents">
        Documents are stored by the kb-ingest worker through the kb-admin function. Cleaned text versions and chunks
        appear after a run stores them. Failed and blocked pages stay visible in the document list.
      </Notice>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Discovered documents</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Stored documents and version metadata from Supabase, newest first, in pages of {DOCUMENT_PAGE_SIZE}.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Select
              id="kb-documents-status-filter"
              label="Status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as '' | DocumentStatus)}
              disabled={loading || loadingMore}
              containerClassName="w-44"
              className="py-2"
            >
              <option value="">All statuses</option>
              {DOCUMENT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleEmbedPending()}
              disabled={embedding || loading || loadingMore}
              title="Generate Gemini embeddings for chunks that do not have one yet."
            >
              {embedding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {embedding ? 'Embedding…' : 'Generate embeddings'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRefreshTick((value) => value + 1)}
              disabled={loading || loadingMore}
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Refresh
            </Button>
          </div>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          {embedFeedback ? (
            <Notice
              tone={embedFeedback.tone === 'danger' ? 'danger' : 'info'}
              title={embedFeedback.tone === 'danger' ? 'Embeddings not generated' : 'Embedding run finished'}
              action={
                <Button variant="ghost" size="sm" onClick={() => setEmbedFeedback(null)}>
                  Dismiss
                </Button>
              }
            >
              {embedFeedback.message}
            </Notice>
          ) : null}

          {error ? (
            <LoadErrorNotice
              title="Could not load documents"
              message={error}
              onRetry={() => setRefreshTick((value) => value + 1)}
            />
          ) : null}

          {detailDoc ? (
            <DocumentVersionsCard
              doc={detailDoc}
              header={detailHeader}
              versions={versions}
              loading={versionsLoadingId === detailDoc.id}
              error={versionsError}
              onClose={closeVersions}
            />
          ) : null}

          {loading ? (
            <LoadingBlock label="Loading documents…" />
          ) : !error && documents.length === 0 ? (
            <EmptyState
              icon={BookMarked}
              title={statusFilter ? 'No documents with this status' : 'No documents have been stored'}
              description={
                statusFilter
                  ? 'Change the status filter or refresh to check again.'
                  : 'No documents have been stored yet. Start a manual run from the Ingestion runs tab. Titles, URLs, and version metadata will appear here after a run stores them.'
              }
            />
          ) : documents.length > 0 ? (
            <>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Document</th>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">HTTP</th>
                      <th className="px-4 py-3">Last fetched</th>
                      <th className="px-4 py-3">Latest version</th>
                      <th className="px-4 py-3">Versions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {documents.map((doc) => (
                      <tr key={doc.id} className="align-top">
                        <td className="max-w-[320px] px-4 py-3.5">
                          <p className="break-words font-semibold text-slate-800">
                            {doc.title || doc.path}
                          </p>
                          <p className="mt-0.5 break-all font-mono text-[11px] text-slate-400">{doc.url}</p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {doc.source_name ? normalizeLegacyBrandText(doc.source_name) : 'Unknown source'}
                        </td>
                        <td className="px-4 py-3.5">
                          <DocumentStatusBadge status={doc.status} />
                          {doc.last_refresh_failed_at ? (
                            <p className="mt-1 text-[11px] leading-snug text-amber-700">
                              Refresh failed
                              {doc.last_refresh_error_code ? `: ${doc.last_refresh_error_code}` : ''} at{' '}
                              {formatTimestamp(doc.last_refresh_failed_at)}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                          {doc.last_http_status ?? '—'}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">
                          {formatTimestamp(doc.last_fetched_at)}
                        </td>
                        <td className="px-4 py-3.5 text-xs leading-relaxed text-slate-600">
                          {doc.latest_version ? (
                            <>
                              <span className="font-semibold text-slate-800">
                                v{doc.latest_version.version_number}
                              </span>{' '}
                              · {doc.latest_version.chunk_count} chunk
                              {doc.latest_version.chunk_count === 1 ? '' : 's'}
                              <br />
                              {formatTimestamp(doc.latest_version.created_at)}
                            </>
                          ) : (
                            'No version yet'
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void openVersions(doc)}
                            disabled={versionsLoadingId !== null}
                          >
                            {versionsLoadingId === doc.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            View versions
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Showing {documents.length} document{documents.length === 1 ? '' : 's'}.
                </span>
                {hasMore ? (
                  <Button variant="secondary" size="sm" onClick={() => void loadMore()} disabled={loadingMore}>
                    {loadingMore ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {loadingMore ? 'Loading…' : 'Load more documents'}
                  </Button>
                ) : (
                  <span>No more documents to load.</span>
                )}
              </div>
            </>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

function DocumentVersionsCard({
  doc,
  header,
  versions,
  loading,
  error,
  onClose,
}: {
  doc: KbDocumentSummary;
  header: KbDocumentHeader | null;
  versions: KbDocumentVersionSummary[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const info = header ?? doc;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-bold text-slate-900">Document versions</h3>
          <p className="mt-0.5 break-words text-sm font-semibold text-slate-800">{info.title || info.path}</p>
          <a
            href={info.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 inline-block break-all font-mono text-[11px] text-brand-700 hover:underline"
          >
            {info.url}
          </a>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" aria-hidden="true" /> Close
        </Button>
      </div>

      <div className="mt-3 grid gap-2 text-xs text-slate-500 sm:grid-cols-3">
        <p>
          <span className="font-semibold text-slate-700">Status:</span> {info.status}
        </p>
        <p>
          <span className="font-semibold text-slate-700">Last HTTP status:</span> {info.last_http_status ?? '—'}
        </p>
        <p>
          <span className="font-semibold text-slate-700">First seen:</span> {formatTimestamp(doc.first_seen_at)}
        </p>
        <p>
          <span className="font-semibold text-slate-700">Last fetched:</span>{' '}
          {formatTimestamp(info.last_fetched_at)}
        </p>
        <p>
          <span className="font-semibold text-slate-700">Last success:</span>{' '}
          {formatTimestamp(info.last_success_at)}
        </p>
        <p>
          <span className="font-semibold text-slate-700">Document id:</span>{' '}
          <span className="font-mono text-[11px]">{doc.id}</span>
        </p>
        {info.last_refresh_failed_at ? (
          <p className="sm:col-span-3">
            <span className="font-semibold text-amber-700">Last refresh failure:</span>{' '}
            {info.last_refresh_error_code ?? 'error'} at {formatTimestamp(info.last_refresh_failed_at)}. The last
            successful status and stored version are kept. A stored version is still available.
          </p>
        ) : null}
      </div>

      <div className="mt-4">
        {loading ? (
          <p className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" aria-hidden="true" />
            Loading versions…
          </p>
        ) : error ? (
          <Notice tone="danger" title="Could not load document versions">
            {error}
          </Notice>
        ) : versions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-4 text-xs text-slate-500">
            No stored versions yet. Version metadata appears here after a real ingestion run stores cleaned text.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Version</th>
                  <th className="px-3 py-2">HTTP</th>
                  <th className="px-3 py-2">Language</th>
                  <th className="px-3 py-2">Words</th>
                  <th className="px-3 py-2">Characters</th>
                  <th className="px-3 py-2">Content SHA-256</th>
                  <th className="px-3 py-2">Fetched</th>
                  <th className="px-3 py-2">Created</th>
                  <th className="px-3 py-2">Run</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {versions.map((version) => (
                  <tr key={version.id} className="align-top">
                    <td className="px-3 py-2 font-semibold text-slate-700">v{version.version_number}</td>
                    <td className="px-3 py-2 font-mono text-slate-600">{version.http_status}</td>
                    <td className="px-3 py-2 text-slate-600">{version.language}</td>
                    <td className="px-3 py-2 text-slate-600">{version.word_count}</td>
                    <td className="px-3 py-2 text-slate-600">{version.char_count}</td>
                    <td className="px-3 py-2 font-mono text-slate-500" title={version.content_sha256}>
                      {version.content_sha256.slice(0, 12)}…
                    </td>
                    <td className="px-3 py-2 text-slate-500">{formatTimestamp(version.fetched_at)}</td>
                    <td className="px-3 py-2 text-slate-500">{formatTimestamp(version.created_at)}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500" title={version.run_id ?? undefined}>
                      {version.run_id ? `${version.run_id.slice(0, 8)}…` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export function ErrorsPanel() {
  const [limit, setLimit] = useState(50);
  const [runErrors, setRunErrors] = useState<KbRunErrorRow[]>([]);
  const [failedDocs, setFailedDocs] = useState<KbFailedDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      const res = await listErrors({ limit });
      if (cancelled) return;
      if (!res.ok) {
        setRunErrors([]);
        setFailedDocs([]);
        setError(kbErrorMessage(res));
      } else {
        setRunErrors(res.data.run_errors);
        setFailedDocs(res.data.failed_documents);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [limit, refreshTick]);

  const total = runErrors.length + failedDocs.length;

  return (
    <div className="space-y-4">
      <Notice tone="info" title="Stored ingestion errors">
        Stored run errors and failed documents from real ingestion runs. The errors action returns up to a row limit and
        does not support offset paging.
      </Notice>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Ingestion errors</h2>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-500">
              Stored run errors and failed documents from Supabase. Use the row limit to load fewer or more records.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Select
              id="kb-errors-limit"
              label="Row limit"
              value={String(limit)}
              onChange={(event) => setLimit(Number(event.target.value))}
              disabled={loading}
              containerClassName="w-32"
              className="py-2"
            >
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </Select>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRefreshTick((value) => value + 1)}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Refresh
            </Button>
          </div>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {error ? (
            <LoadErrorNotice
              title="Could not load ingestion errors"
              message={error}
              onRetry={() => setRefreshTick((value) => value + 1)}
            />
          ) : null}

          {loading ? (
            <LoadingBlock label="Loading ingestion errors…" />
          ) : !error && total === 0 ? (
            <EmptyState
              icon={TriangleAlert}
              title="No ingestion errors recorded"
              description="No run has recorded errors yet. An empty view does not prove a crawl is clean."
            />
          ) : (
            <>
              <section aria-label="Run errors">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Run errors ({runErrors.length})
                  </h3>
                </div>
                {runErrors.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-3 py-4 text-xs text-slate-500">
                    No stored run errors in the loaded rows.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Source</th>
                          <th className="px-3 py-2">Run status</th>
                          <th className="px-3 py-2">Stage</th>
                          <th className="px-3 py-2">Code</th>
                          <th className="px-3 py-2">Message</th>
                          <th className="px-3 py-2">URL</th>
                          <th className="px-3 py-2">At</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {runErrors.map((row, index) => (
                          <tr key={`${row.run_id}-${index}`} className="align-top">
                            <td className="px-3 py-2.5 text-slate-700">
                              {row.source_name ? normalizeLegacyBrandText(row.source_name) : 'Unknown source'}
                            </td>
                            <td className="px-3 py-2.5">
                              <RunStatusBadge status={row.run_status} />
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">{row.error.stage ?? '—'}</td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">{row.error.code ?? '—'}</td>
                            <td className="max-w-[260px] px-3 py-2.5 text-slate-600">{row.error.message ?? '—'}</td>
                            <td className="max-w-[220px] break-all px-3 py-2.5 font-mono text-slate-500">
                              {row.error.url ?? '—'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-500">{row.error.at ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section aria-label="Failed documents">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Failed documents ({failedDocs.length})
                  </h3>
                </div>
                {failedDocs.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-3 py-4 text-xs text-slate-500">
                    No failed documents in the loaded rows.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[720px] text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Source</th>
                          <th className="px-3 py-2">Path</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">HTTP</th>
                          <th className="px-3 py-2">Last fetched</th>
                          <th className="px-3 py-2">Updated</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {failedDocs.map((doc) => (
                          <tr key={doc.id} className="align-top">
                            <td className="px-3 py-2.5 text-slate-700">
                              {doc.source_name ? normalizeLegacyBrandText(doc.source_name) : 'Unknown source'}
                            </td>
                            <td className="max-w-[280px] px-3 py-2.5">
                              <p className="break-all font-mono text-slate-600">{doc.path}</p>
                              <p className="mt-0.5 break-all font-mono text-[10px] text-slate-400">{doc.url}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <DocumentStatusBadge status={doc.status} />
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-600">{doc.last_http_status ?? '—'}</td>
                            <td className="px-3 py-2.5 text-slate-500">{formatTimestamp(doc.last_fetched_at)}</td>
                            <td className="px-3 py-2.5 text-slate-500">{formatTimestamp(doc.updated_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
