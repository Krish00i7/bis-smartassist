import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  BookMarked,
  CheckCircle2,
  Database,
  Info,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { EmptyState } from '../components/ui/EmptyState';
import { normalizeLegacyBrandText } from '../lib/brand';
import { Tabs } from '../components/ui/Tabs';
import { KnowledgeSourceForm } from '../components/knowledge/KnowledgeSourceForm';
import { KnowledgeSourceCard } from '../components/knowledge/KnowledgeSourceCard';
import { KnowledgeSourcePathsView } from '../components/knowledge/KnowledgeSourcePathsView';
import { DocumentsPanel, ErrorsPanel, RunsPanel } from '../components/knowledge/KnowledgeBackendPanels';
import { useAuth } from '../context/AuthContext';
import { isAdminRole } from '../lib/auth';
import {
  createSource,
  deleteSource,
  isConflictFailure,
  kbErrorMessage,
  listSources,
  setSourceStatus,
  updateSource,
  type KbAdminFailure,
  type KbSource,
  type SourceFieldsPayload,
  type SourceUpdatePayload,
} from '../lib/kbAdmin';
import {
  emptySourceDetails,
  sourceDetailsFromSource,
  validateSourceDetails,
  type SourceDetailsErrors,
  type SourceDetailsField,
  type SourceDetailsValues,
} from '../lib/knowledge';

const TABS = [
  { id: 'sources', label: 'Sources', icon: Database },
  { id: 'runs', label: 'Ingestion runs', icon: RefreshCw },
  { id: 'documents', label: 'Documents', icon: BookMarked },
  { id: 'errors', label: 'Errors', icon: TriangleAlert },
] as const;

type TabId = (typeof TABS)[number]['id'];

type Feedback = { tone: 'success' | 'danger'; message: string } | null;

function AdminAccessDenied({ role, profileUnavailable }: { role: string | null; profileUnavailable: boolean }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Admin access required"
        description="The Knowledge Base setup page is limited to accounts whose profiles.role is admin."
      />

      <Card className="p-6 text-center sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 ring-1 ring-slate-200">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 className="mt-4 font-display text-xl font-extrabold tracking-tight text-slate-900">
          This account is not an administrator
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-500">
          Your role comes from your row in the profiles table in Supabase. This page cannot change it or promote
          any account.
        </p>
        <div className="mt-4 flex justify-center">
          <Badge tone="outline">Current role: {role ?? 'Not loaded'}</Badge>
        </div>

        {profileUnavailable ? (
          <div className="mt-5 text-left">
            <Notice tone="danger" title="Profile role could not be loaded">
              Check your connection and refresh. If your profiles row is missing, ask a project administrator to
              inspect it. No role was changed here.
            </Notice>
          </div>
        ) : null}

        <div className="mt-6 flex justify-center">
          <Link to="/app" className={buttonClasses('secondary', 'md')}>
            Back to dashboard
          </Link>
        </div>
      </Card>

      <Notice tone="neutral" icon={Info} title="How admin access is granted">
        An existing project administrator must set the role in Supabase. No account was promoted by this interface.
        The kb-admin function also re-checks the role on the server before any action, because the page guard alone
        is not a security control.
      </Notice>
    </div>
  );
}

export function AdminKnowledgePage() {
  const { user, profile, profileLoading, profileError } = useAuth();

  const [tab, setTab] = useState<TabId>('sources');
  const [sources, setSources] = useState<KbSource[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [sourcesError, setSourcesError] = useState<string | null>(null);
  const [sourcesTick, setSourcesTick] = useState(0);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<KbSource | null>(null);
  const [formValues, setFormValues] = useState<SourceDetailsValues>(emptySourceDetails);
  const [errors, setErrors] = useState<SourceDetailsErrors>({});
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const isAdmin = isAdminRole(profile?.role);
  const profileUnavailable = Boolean(profileError) || profile?.source === 'fallback';
  const checkingAccess =
    profileLoading || (Boolean(user) && !profileError && (!profile || profile.source === 'fallback'));

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    setSourcesLoading(true);
    setSourcesError(null);
    void (async () => {
      const res = await listSources();
      if (cancelled) return;
      if (!res.ok) {
        setSources([]);
        setSourcesError(kbErrorMessage(res));
      } else {
        setSources(res.data.sources);
      }
      setSourcesLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, sourcesTick]);

  const refreshSources = useCallback(async () => {
    const res = await listSources();
    if (!res.ok) {
      setSourcesError(kbErrorMessage(res));
      return;
    }
    setSourcesError(null);
    setSources(res.data.sources);
  }, []);

  if (checkingAccess) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
          Checking admin access…
        </p>
      </div>
    );
  }

  if (!isAdmin) {
    return <AdminAccessDenied role={profile?.role ?? null} profileUnavailable={profileUnavailable} />;
  }

  const selectedSource = selectedSourceId
    ? sources.find((source) => source.id === selectedSourceId) ?? null
    : null;
  const sourceBusy = busy !== null;

  function scrollToForm() {
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  function openAddForm() {
    setEditingSource(null);
    setFormValues(emptySourceDetails());
    setErrors({});
    setFeedback(null);
    setFormOpen(true);
    scrollToForm();
  }

  function openEditForm(source: KbSource) {
    setEditingSource(source);
    setFormValues(sourceDetailsFromSource(source));
    setErrors({});
    setFeedback(null);
    setFormOpen(true);
    scrollToForm();
  }

  function closeForm() {
    setFormOpen(false);
    setEditingSource(null);
    setErrors({});
  }

  function handleTabChange(nextTab: TabId) {
    setTab(nextTab);
    setFeedback(null);
    setSelectedSourceId(null);
    setFormOpen(false);
    setEditingSource(null);
    setErrors({});
  }

  function handleFormChange(next: SourceDetailsValues) {
    setErrors((previous) => {
      const previousFields = Object.keys(previous) as SourceDetailsField[];
      if (!previousFields.some((field) => next[field] !== formValues[field])) return previous;
      const updated = { ...previous };
      for (const field of previousFields) {
        if (next[field] !== formValues[field]) delete updated[field];
      }
      return updated;
    });
    setFormValues(next);
  }

  async function handleSourceFailure(res: KbAdminFailure, extra?: string) {
    if (isConflictFailure(res)) {
      setFormOpen(false);
      setEditingSource(null);
      setFeedback({
        tone: 'danger',
        message: `${kbErrorMessage(res)}${extra ? ` ${extra}` : ''} The source list was reloaded.`,
      });
      await refreshSources();
      return;
    }
    setFeedback({ tone: 'danger', message: kbErrorMessage(res) });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sourceBusy) return;

    const result = validateSourceDetails(formValues);
    setErrors(result.errors);
    const value = result.value;
    if (!value) {
      setFeedback(null);
      return;
    }

    const fields: SourceFieldsPayload = {
      name: value.name,
      attribution_name: value.attributionName,
      attribution_text: value.attributionText,
      terms_url: value.termsUrl,
      review_note: value.reviewNote,
    };

    setBusy('save-source');
    setFeedback(null);
    try {
      if (editingSource) {
        const patch: SourceUpdatePayload = {
          source_id: editingSource.id,
          expected_updated_at: editingSource.updated_at,
        };
        let changed = false;
        if (fields.name !== editingSource.name) {
          patch.name = fields.name;
          changed = true;
        }
        if (fields.attribution_name !== editingSource.attribution_name) {
          patch.attribution_name = fields.attribution_name;
          changed = true;
        }
        if (fields.attribution_text !== editingSource.attribution_text) {
          patch.attribution_text = fields.attribution_text;
          changed = true;
        }
        if (fields.terms_url !== editingSource.terms_url) {
          patch.terms_url = fields.terms_url;
          changed = true;
        }
        if (fields.review_note !== editingSource.review_note) {
          patch.review_note = fields.review_note;
          changed = true;
        }
        if (!changed) {
          setFeedback({ tone: 'danger', message: 'No changes to save.' });
          return;
        }

        const res = await updateSource(patch);
        if (!res.ok) {
          await handleSourceFailure(
            res,
            isConflictFailure(res) ? 'Reopen the source to edit it.' : undefined,
          );
          return;
        }
        setFormOpen(false);
        setEditingSource(null);
        setErrors({});
        setFeedback({ tone: 'success', message: 'Source details updated in Supabase.' });
        await refreshSources();
      } else {
        const res = await createSource(fields);
        if (!res.ok) {
          await handleSourceFailure(res);
          return;
        }
        setFormOpen(false);
        setEditingSource(null);
        setErrors({});
        setFeedback({ tone: 'success', message: 'Draft source created in Supabase. No run starts automatically.' });
        await refreshSources();
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleSetStatus(source: KbSource, status: 'approved' | 'paused') {
    if (sourceBusy) return;
    setBusy(`status:${source.id}:${status}`);
    setFeedback(null);
    try {
      const res = await setSourceStatus(source.id, source.updated_at, status);
      if (!res.ok) {
        await handleSourceFailure(res);
        return;
      }
      setFeedback({
        tone: 'success',
        message:
          status === 'approved'
            ? `Source ${normalizeLegacyBrandText(source.name)} approved. Start a manual run from the Ingestion runs tab to fetch its approved paths.`
            : `Source ${normalizeLegacyBrandText(source.name)} paused.`,
      });
      await refreshSources();
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(source: KbSource) {
    if (sourceBusy) return;
    setBusy(`delete:${source.id}`);
    setFeedback(null);
    try {
      const res = await deleteSource(source.id, source.updated_at);
      if (!res.ok) {
        await handleSourceFailure(res);
        return;
      }
      if (editingSource?.id === source.id) {
        setFormOpen(false);
        setEditingSource(null);
      }
      setFeedback({
        tone: 'success',
        message: `Source ${normalizeLegacyBrandText(source.name)} and its paths were deleted from Supabase.`,
      });
      await refreshSources();
    } finally {
      setBusy(null);
    }
  }

  function openSourcePaths(source: KbSource) {
    setFeedback(null);
    setFormOpen(false);
    setEditingSource(null);
    setErrors({});
    setSelectedSourceId(source.id);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Knowledge Base"
        description="Manage BIS source records, canonical paths, and permission evidence in Supabase through the kb-admin function. Approved sources can run manual HTML ingestion from the Ingestion runs tab."
        actions={
          <Badge tone="success">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Backend connected
          </Badge>
        }
      />

      <Notice tone="info" icon={Info} title="Backend connected · Manual ingestion pilot">
        Source records, paths, and ingestion results are stored in Supabase and loaded through the kb-admin function
        with your admin session. Write actions need KB_ADMIN_WRITE_ENABLED, and manual runs also need KB_INGEST_ENABLED, on
        the deployed functions. If a feature is disabled, this page reports it and changes nothing. Manual runs fetch up
        to 15 approved canonical HTML paths from www.bis.gov.in, one at a time, after checking robots.txt. This page
        never falls back to browser storage.
      </Notice>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs items={TABS} value={tab} onChange={handleTabChange} label="Knowledge Base sections" />
        <p className="text-xs text-slate-500">
          {sourcesLoading
            ? 'Loading sources…'
            : sourcesError
              ? 'Sources unavailable'
              : sources.length === 1
                ? '1 source'
                : `${sources.length} sources`}
        </p>
      </div>

      {tab === 'sources' ? (
        selectedSourceId ? (
          selectedSource ? (
            <KnowledgeSourcePathsView
              key={selectedSource.id}
              source={selectedSource}
              onBack={() => {
                setFeedback(null);
                setSelectedSourceId(null);
              }}
              onSourceChanged={refreshSources}
            />
          ) : sourcesLoading ? (
            <div className="flex min-h-[200px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
              <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
                Loading source…
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <Notice tone="danger" title="This source is no longer in the list">
                It may have been deleted or the list changed. Go back and refresh the source list.
              </Notice>
              <Button variant="secondary" size="sm" onClick={() => setSelectedSourceId(null)}>
                Back to sources
              </Button>
            </div>
          )
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">Sources</h2>
                <p className="mt-0.5 max-w-2xl text-sm text-slate-500">
                  Sources hold attribution and review details. Each source needs at least one approved path with all
                  three checks verified before it can be approved. Approval does not start a run automatically.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSourcesTick((value) => value + 1)}
                  disabled={sourcesLoading || sourceBusy}
                >
                  {sourcesLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Refresh
                </Button>
                <Button variant="primary" size="sm" onClick={openAddForm} disabled={sourceBusy}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add source
                </Button>
              </div>
            </div>

            {feedback ? (
              <Notice
                tone={feedback.tone === 'danger' ? 'danger' : 'neutral'}
                icon={feedback.tone === 'danger' ? TriangleAlert : CheckCircle2}
                title={feedback.tone === 'danger' ? 'Action not completed' : 'Saved to Supabase'}
              >
                {feedback.message}
              </Notice>
            ) : null}

            {formOpen ? (
              <div ref={formRef}>
                <KnowledgeSourceForm
                  values={formValues}
                  errors={errors}
                  mode={editingSource ? 'edit' : 'create'}
                  busy={busy === 'save-source'}
                  onChange={handleFormChange}
                  onSubmit={handleSubmit}
                  onCancel={closeForm}
                />
              </div>
            ) : null}

            {sourcesError && !sourcesLoading ? (
              <Notice
                tone="danger"
                title="Could not load sources"
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSourcesTick((value) => value + 1)}
                    disabled={sourcesLoading}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
                  </Button>
                }
              >
                {sourcesError}
              </Notice>
            ) : null}

            {sourcesLoading ? (
              <div className="flex min-h-[160px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
                <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
                  Loading sources from Supabase…
                </p>
              </div>
            ) : !sourcesError && sources.length === 0 && !formOpen ? (
              <EmptyState
                icon={Database}
                title="No sources yet"
                description="Create the first draft source. It is stored in Supabase. No page is fetched until an admin approves the source and starts a manual run."
                action={
                  <Button variant="primary" size="sm" onClick={openAddForm}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add source
                  </Button>
                }
                className="bg-white py-12"
              />
            ) : null}

            {sources.length > 0 ? (
              <div className="space-y-4">
                {sources.map((source) => (
                  <KnowledgeSourceCard
                    key={source.id}
                    source={source}
                    busy={sourceBusy}
                    onManagePaths={openSourcePaths}
                    onEdit={openEditForm}
                    onApprove={(item) => void handleSetStatus(item, 'approved')}
                    onPause={(item) => void handleSetStatus(item, 'paused')}
                    onDelete={(item) => void handleDelete(item)}
                  />
                ))}
              </div>
            ) : null}

            <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
              <span>
                Source records and paths live in Supabase, not in this browser. Delete is blocked when ingestion runs
                or documents exist. No local drafts are migrated or kept. The worker fetches only approved canonical
                HTML paths from www.bis.gov.in and never follows links found in a page.
              </span>
            </p>
          </div>
        )
      ) : null}

      {tab === 'runs' ? <RunsPanel sources={sources} /> : null}
      {tab === 'documents' ? <DocumentsPanel /> : null}
      {tab === 'errors' ? <ErrorsPanel /> : null}
    </div>
  );
}
