import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  FolderTree,
  Info,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { normalizeLegacyBrandText } from '../../lib/brand';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { EmptyState } from '../ui/EmptyState';
import { Input, Select, Textarea } from '../ui/Field';
import {
  createPath,
  deletePath,
  isConflictFailure,
  kbErrorMessage,
  listSourcePaths,
  setPathStatus,
  updatePath,
  verifyPathEvidence,
  type AiBasis,
  type CollectionBasis,
  type EvidenceCheck,
  type EvidenceDecision,
  type KbAdminFailure,
  type KbSource,
  type KbSourcePathRow,
  type PathStatus,
  type PathUpdatePayload,
  type VerifyEvidencePayload,
} from '../../lib/kbAdmin';
import {
  AI_BASIS_LABELS,
  AI_BASIS_OPTIONS,
  COLLECTION_BASIS_LABELS,
  COLLECTION_BASIS_OPTIONS,
  PATH_STATUS_LABELS,
  PUBLIC_ACCESS_LABELS,
  bisPathUrl,
  dateInputToIso,
  dateInputValue,
  formatTimestamp,
  hasAiEvidence,
  hasCollectionEvidence,
  isAiVerified,
  isCollectionVerified,
  isValidHttpsUrl,
  pathApprovalIssues,
  validateCanonicalPath,
} from '../../lib/knowledge';

type Feedback = { tone: 'success' | 'danger'; message: string } | null;

type PathPatch = Partial<
  Pick<
    PathUpdatePayload,
    | 'path'
    | 'collection_permission_basis'
    | 'collection_permission_reference'
    | 'collection_permission_recorded_at'
    | 'ai_processing_permission_basis'
    | 'ai_processing_permission_reference'
    | 'ai_processing_permission_recorded_at'
  >
>;

interface KnowledgeSourcePathsViewProps {
  source: KbSource;
  onBack: () => void;
  onSourceChanged: () => Promise<void>;
}

const PATH_STATUS_TONES: Record<PathStatus, BadgeTone> = {
  pending: 'neutral',
  approved: 'brand',
  rejected: 'saffron',
};

function publicAccessTone(path: KbSourcePathRow): BadgeTone {
  if (path.public_access_status === 'verified') return 'success';
  if (path.public_access_status === 'blocked') return 'saffron';
  return 'outline';
}

function EvidenceBadge({ verified, label }: { verified: boolean; label: string }) {
  if (verified) {
    return (
      <Badge tone="success">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> {label}
      </Badge>
    );
  }
  return <Badge tone="outline">{label}</Badge>;
}

/* -------------------------------------------------------------------------- */
/* Path edit form                                                             */
/* -------------------------------------------------------------------------- */

interface PathEditValues {
  path: string;
  collectionBasis: CollectionBasis;
  collectionReference: string;
  collectionRecordedDate: string;
  aiBasis: AiBasis;
  aiReference: string;
  aiRecordedDate: string;
}

function editValuesFromPath(path: KbSourcePathRow): PathEditValues {
  return {
    path: path.path,
    collectionBasis: path.collection_permission_basis,
    collectionReference: path.collection_permission_reference,
    collectionRecordedDate: dateInputValue(path.collection_permission_recorded_at),
    aiBasis: path.ai_processing_permission_basis,
    aiReference: path.ai_processing_permission_reference,
    aiRecordedDate: dateInputValue(path.ai_processing_permission_recorded_at),
  };
}

function buildPathPatch(
  path: KbSourcePathRow,
  values: PathEditValues,
): { patch: PathPatch | null; error: string | null } {
  const canonical = validateCanonicalPath(values.path);
  if (canonical.error || !canonical.path) {
    return { patch: null, error: canonical.error ?? 'Enter a valid path.' };
  }

  const collectionToNone = values.collectionBasis === 'not_established';
  const collectionReference = collectionToNone ? '' : values.collectionReference.trim();
  const collectionDate = collectionToNone ? null : dateInputToIso(values.collectionRecordedDate);
  if (!collectionToNone) {
    if (collectionReference.length < 10) {
      return {
        patch: null,
        error: 'Collection permission evidence needs a reference of at least 10 characters.',
      };
    }
    if (!collectionDate) {
      return { patch: null, error: 'Collection permission evidence needs a recorded date.' };
    }
  }

  const aiToNone = values.aiBasis === 'not_established';
  const aiReference = aiToNone ? '' : values.aiReference.trim();
  const aiDate = aiToNone ? null : dateInputToIso(values.aiRecordedDate);
  if (!aiToNone) {
    if (aiReference.length < 10) {
      return {
        patch: null,
        error: 'AI-processing permission evidence needs a reference of at least 10 characters.',
      };
    }
    if (!aiDate) {
      return { patch: null, error: 'AI-processing permission evidence needs a recorded date.' };
    }
  }

  const patch: PathPatch = {};
  if (canonical.path !== path.path) patch.path = canonical.path;

  if (values.collectionBasis !== path.collection_permission_basis) {
    patch.collection_permission_basis = values.collectionBasis;
  }
  if (collectionReference !== path.collection_permission_reference) {
    patch.collection_permission_reference = collectionReference;
  }
  if (values.collectionRecordedDate !== dateInputValue(path.collection_permission_recorded_at)) {
    patch.collection_permission_recorded_at = collectionDate;
  }

  if (values.aiBasis !== path.ai_processing_permission_basis) {
    patch.ai_processing_permission_basis = values.aiBasis;
  }
  if (aiReference !== path.ai_processing_permission_reference) {
    patch.ai_processing_permission_reference = aiReference;
  }
  if (values.aiRecordedDate !== dateInputValue(path.ai_processing_permission_recorded_at)) {
    patch.ai_processing_permission_recorded_at = aiDate;
  }

  if (Object.keys(patch).length === 0) {
    return { patch: null, error: 'No changes to save.' };
  }
  return { patch, error: null };
}

function PathEditForm({
  path,
  busy,
  onSave,
  onCancel,
}: {
  path: KbSourcePathRow;
  busy: boolean;
  onSave: (patch: PathPatch) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<PathEditValues>(() => editValuesFromPath(path));
  const [formError, setFormError] = useState<string | null>(null);

  function setField<K extends keyof PathEditValues>(key: K, value: PathEditValues[K]) {
    setValues((previous) => {
      const next = { ...previous, [key]: value };
      if (key === 'collectionBasis' && value === 'not_established') {
        next.collectionReference = '';
        next.collectionRecordedDate = '';
      }
      if (key === 'aiBasis' && value === 'not_established') {
        next.aiReference = '';
        next.aiRecordedDate = '';
      }
      return next;
    });
    setFormError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const { patch, error } = buildPathPatch(path, values);
    if (error || !patch) {
      setFormError(error ?? 'No changes to save.');
      return;
    }
    setFormError(null);
    onSave(patch);
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
    >
      <div>
        <h4 className="font-display text-sm font-bold text-slate-900">Edit path and permission evidence</h4>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
          Changing the path resets all checks and sets the path back to pending. Changing evidence clears that
          evidence verification and moves an approved path to pending.
        </p>
      </div>

      {formError ? (
        <Notice tone="danger" title="This path was not saved">
          {formError}
        </Notice>
      ) : null}

      <Input
        id={`kb-path-edit-path-${path.id}`}
        label="Canonical path"
        value={values.path}
        onChange={(event) => setField('path', event.target.value)}
        placeholder="/consumer-overview"
        hint="Start with /. Use plain ASCII characters on www.bis.gov.in only."
        autoComplete="off"
        spellCheck={false}
        disabled={busy}
      />

      <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <legend className="px-1 text-[13px] font-semibold text-slate-700">Collection permission evidence</legend>
        <Select
          id={`kb-path-edit-collection-basis-${path.id}`}
          label="Permission basis"
          value={values.collectionBasis}
          onChange={(event) => setField('collectionBasis', event.target.value as CollectionBasis)}
          hint="Choose Not established to clear the recorded evidence."
          disabled={busy}
        >
          {COLLECTION_BASIS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Textarea
          id={`kb-path-edit-collection-reference-${path.id}`}
          label="Permission reference"
          value={values.collectionReference}
          onChange={(event) => setField('collectionReference', event.target.value)}
          placeholder="Who gave permission and the document or record reference…"
          hint="At least 10 characters. The source review note cannot be used here."
          rows={2}
          disabled={busy || values.collectionBasis === 'not_established'}
        />
        <Input
          id={`kb-path-edit-collection-date-${path.id}`}
          label="Recorded date"
          type="date"
          value={values.collectionRecordedDate}
          onChange={(event) => setField('collectionRecordedDate', event.target.value)}
          hint="The date the evidence was recorded."
          disabled={busy || values.collectionBasis === 'not_established'}
        />
      </fieldset>

      <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <legend className="px-1 text-[13px] font-semibold text-slate-700">AI-processing permission evidence</legend>
        <Select
          id={`kb-path-edit-ai-basis-${path.id}`}
          label="Permission basis"
          value={values.aiBasis}
          onChange={(event) => setField('aiBasis', event.target.value as AiBasis)}
          hint="Choose Not established to clear the recorded evidence."
          disabled={busy}
        >
          {AI_BASIS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Textarea
          id={`kb-path-edit-ai-reference-${path.id}`}
          label="Permission reference"
          value={values.aiReference}
          onChange={(event) => setField('aiReference', event.target.value)}
          placeholder="Who gave permission for AI storage and processing, and the record reference…"
          hint="At least 10 characters. The source review note cannot be used here."
          rows={2}
          disabled={busy || values.aiBasis === 'not_established'}
        />
        <Input
          id={`kb-path-edit-ai-date-${path.id}`}
          label="Recorded date"
          type="date"
          value={values.aiRecordedDate}
          onChange={(event) => setField('aiRecordedDate', event.target.value)}
          hint="The date the evidence was recorded."
          disabled={busy || values.aiBasis === 'not_established'}
        />
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={busy}>
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {busy ? 'Saving…' : 'Save path and evidence'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          <X className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
        </Button>
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Path card                                                                  */
/* -------------------------------------------------------------------------- */

interface PathCardProps {
  path: KbSourcePathRow;
  busy: boolean;
  editing: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (patch: PathPatch) => void;
  onVerify: (check: EvidenceCheck, decision: EvidenceDecision, evidenceUrl?: string) => void;
  onSetStatus: (status: PathStatus) => void;
  onDelete: () => void;
}

function PathCard({
  path,
  busy,
  editing,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onVerify,
  onSetStatus,
  onDelete,
}: PathCardProps) {
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const issues = pathApprovalIssues(path);
  const collectionReady = hasCollectionEvidence(path);
  const aiReady = hasAiEvidence(path);
  const collectionVerified = isCollectionVerified(path);
  const aiVerified = isAiVerified(path);

  function submitVerify(check: EvidenceCheck, decision: EvidenceDecision) {
    if (busy) return;
    let url: string | undefined;
    if (check === 'public_access' && decision !== 'unverified' && evidenceUrl.trim()) {
      const trimmed = evidenceUrl.trim();
      if (trimmed.length > 500 || !isValidHttpsUrl(trimmed)) {
        setUrlError('Enter a valid https:// evidence URL, or leave the field blank.');
        return;
      }
      url = trimmed;
    }
    setUrlError(null);
    onVerify(check, decision, url);
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <a
            href={bisPathUrl(path.path)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-start gap-1.5 break-all rounded font-mono text-sm font-semibold text-brand-700 hover:text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
          >
            <span className="min-w-0 break-all">{path.path}</span>
            <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
          <p className="mt-1 text-[11px] text-slate-400">
            Created {formatTimestamp(path.created_at)} · Updated {formatTimestamp(path.updated_at)}
          </p>
        </div>
        <Badge tone={PATH_STATUS_TONES[path.status]}>{PATH_STATUS_LABELS[path.status]}</Badge>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {/* Public access */}
        <section aria-label="Public access verification" className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-800">Public access</h4>
            <Badge tone={publicAccessTone(path)}>{PUBLIC_ACCESS_LABELS[path.public_access_status]}</Badge>
          </div>
          <dl className="mt-2 space-y-1 text-xs leading-relaxed text-slate-500">
            <div>
              <dt className="inline font-semibold text-slate-600">Checked: </dt>
              <dd className="inline">{formatTimestamp(path.public_access_checked_at)}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-slate-600">Evidence URL: </dt>
              <dd className="inline break-all">
                {path.public_access_evidence_url ? (
                  isValidHttpsUrl(path.public_access_evidence_url) ? (
                    <a
                      href={path.public_access_evidence_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      {path.public_access_evidence_url}
                    </a>
                  ) : (
                    path.public_access_evidence_url
                  )
                ) : (
                  'None recorded'
                )}
              </dd>
            </div>
          </dl>
          <div className="mt-3">
            <Input
              id={`kb-path-public-url-${path.id}`}
              label="New evidence URL (optional)"
              type="url"
              inputMode="url"
              value={evidenceUrl}
              onChange={(event) => {
                setEvidenceUrl(event.target.value);
                setUrlError(null);
              }}
              placeholder="https://www.bis.gov.in/…"
              hint="Leave blank to keep the saved URL. Only https URLs are accepted."
              error={urlError ?? undefined}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => submitVerify('public_access', 'verified')}
              disabled={busy}
            >
              Mark verified
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => submitVerify('public_access', 'blocked')}
              disabled={busy}
            >
              Mark blocked
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => submitVerify('public_access', 'unverified')}
              disabled={busy}
            >
              Mark unverified
            </Button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Mark verified only after you check that the page loads without a login or paywall. No page is fetched by
            this action.
          </p>
        </section>

        {/* Collection permission */}
        <section aria-label="Collection permission evidence" className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-800">Collection permission</h4>
            <EvidenceBadge verified={collectionVerified} label={collectionVerified ? 'Verified' : 'Not verified'} />
          </div>
          <dl className="mt-2 space-y-1 text-xs leading-relaxed text-slate-500">
            <div>
              <dt className="inline font-semibold text-slate-600">Basis: </dt>
              <dd className="inline">{COLLECTION_BASIS_LABELS[path.collection_permission_basis]}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-slate-600">Reference: </dt>
              <dd className="inline whitespace-pre-line break-words">
                {path.collection_permission_reference || 'Not recorded'}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold text-slate-600">Recorded: </dt>
              <dd className="inline">{formatTimestamp(path.collection_permission_recorded_at)}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-slate-600">Verified: </dt>
              <dd className="inline">{formatTimestamp(path.collection_evidence_verified_at)}</dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => submitVerify('collection', 'verified')}
              disabled={busy || !collectionReady}
            >
              Verify evidence
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => submitVerify('collection', 'unverified')}
              disabled={busy || !collectionVerified}
            >
              Clear verification
            </Button>
          </div>
          {!collectionReady ? (
            <p className="mt-2 text-[11px] leading-relaxed text-saffron-800">
              Record a permission basis, a reference of at least 10 characters, and a recorded date before
              verification.
            </p>
          ) : (
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Verify only after you review the actual permission evidence.
            </p>
          )}
        </section>

        {/* AI processing permission */}
        <section aria-label="AI-processing permission evidence" className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-800">AI-processing permission</h4>
            <EvidenceBadge verified={aiVerified} label={aiVerified ? 'Verified' : 'Not verified'} />
          </div>
          <dl className="mt-2 space-y-1 text-xs leading-relaxed text-slate-500">
            <div>
              <dt className="inline font-semibold text-slate-600">Basis: </dt>
              <dd className="inline">{AI_BASIS_LABELS[path.ai_processing_permission_basis]}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-slate-600">Reference: </dt>
              <dd className="inline whitespace-pre-line break-words">
                {path.ai_processing_permission_reference || 'Not recorded'}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold text-slate-600">Recorded: </dt>
              <dd className="inline">{formatTimestamp(path.ai_processing_permission_recorded_at)}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-slate-600">Verified: </dt>
              <dd className="inline">{formatTimestamp(path.ai_evidence_verified_at)}</dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => submitVerify('ai_processing', 'verified')}
              disabled={busy || !aiReady}
            >
              Verify evidence
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => submitVerify('ai_processing', 'unverified')}
              disabled={busy || !aiVerified}
            >
              Clear verification
            </Button>
          </div>
          {!aiReady ? (
            <p className="mt-2 text-[11px] leading-relaxed text-saffron-800">
              Record a permission basis, a reference of at least 10 characters, and a recorded date before
              verification.
            </p>
          ) : (
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Verify only after you review the actual permission evidence.
            </p>
          )}
        </section>
      </div>

      {/* Approval requirements */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        {issues.length === 0 ? (
          <p className="flex items-start gap-2 text-xs leading-relaxed text-emerald-700">
            <ShieldCheckIcon />
            <span>All three checks are verified. This path meets the approval requirements.</span>
          </p>
        ) : (
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <TriangleAlert className="h-3.5 w-3.5 text-saffron-500" aria-hidden="true" />
              Approval requirements still missing
            </p>
            <ul className="mt-1.5 space-y-1">
              {issues.map((issue) => (
                <li key={issue.code} className="flex items-start gap-2 text-xs leading-relaxed text-slate-600">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-400" aria-hidden="true" />
                  <span>{issue.label}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {path.status !== 'approved' ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onSetStatus('approved')}
            disabled={busy || issues.length > 0}
            title={
              issues.length > 0
                ? 'Approve becomes available when all three checks are verified.'
                : undefined
            }
          >
            Approve path
          </Button>
        ) : null}
        {path.status !== 'rejected' ? (
          <Button variant="secondary" size="sm" onClick={() => onSetStatus('rejected')} disabled={busy}>
            Reject path
          </Button>
        ) : null}
        {path.status !== 'pending' ? (
          <Button variant="secondary" size="sm" onClick={() => onSetStatus('pending')} disabled={busy}>
            Reopen as pending
          </Button>
        ) : null}
        <Button variant="secondary" size="sm" onClick={onStartEdit} disabled={busy || editing}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit path and evidence
        </Button>
        <Button
          variant="danger"
          size="sm"
          onClick={() => setConfirmDelete(true)}
          disabled={busy}
          aria-label={`Delete path ${path.path}`}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete path
        </Button>
      </div>

      {editing ? (
        <PathEditForm path={path} busy={busy} onSave={onSaveEdit} onCancel={onCancelEdit} />
      ) : null}

      {confirmDelete ? (
        <div
          role="group"
          aria-label={`Confirm delete of path ${path.path}`}
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5"
        >
          <p className="text-xs font-semibold leading-relaxed text-rose-800">
            Delete this path from Supabase? Delete is blocked when documents exist or when this is the last approved
            path of an approved source.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
              disabled={busy}
            >
              Delete path
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function ShieldCheckIcon() {
  return <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />;
}

/* -------------------------------------------------------------------------- */
/* Main source details view                                                   */
/* -------------------------------------------------------------------------- */

export function KnowledgeSourcePathsView({
  source,
  onBack,
  onSourceChanged,
}: KnowledgeSourcePathsViewProps) {
  const [paths, setPaths] = useState<KbSourcePathRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [newPath, setNewPath] = useState('');
  const [newPathError, setNewPathError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const busy = busyKey !== null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setFeedback(null);
    setEditingId(null);
    void (async () => {
      const res = await listSourcePaths(source.id);
      if (cancelled) return;
      if (!res.ok) {
        setPaths([]);
        setLoadError(kbErrorMessage(res));
      } else {
        setPaths(res.data.paths);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [source.id]);

  async function refreshPaths(): Promise<void> {
    const res = await listSourcePaths(source.id);
    if (!res.ok) {
      setLoadError(kbErrorMessage(res));
      return;
    }
    setLoadError(null);
    setPaths(res.data.paths);
  }

  async function handleFailure(res: KbAdminFailure, extra?: string): Promise<void> {
    if (isConflictFailure(res)) {
      setEditingId(null);
      setFeedback({
        tone: 'danger',
        message: `${kbErrorMessage(res)}${extra ? ` ${extra}` : ''} The path list and source counts were reloaded.`,
      });
      await refreshPaths();
      await onSourceChanged();
      return;
    }
    setFeedback({ tone: 'danger', message: kbErrorMessage(res) });
  }

  async function handleRefresh() {
    if (busy) return;
    setBusyKey('refresh');
    setFeedback(null);
    try {
      await refreshPaths();
      await onSourceChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddPath(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const result = validateCanonicalPath(newPath);
    if (result.error || !result.path) {
      setNewPathError(result.error ?? 'Enter a valid path.');
      return;
    }
    setNewPathError(null);
    setFeedback(null);
    setBusyKey('create');
    try {
      const res = await createPath(source.id, result.path);
      if (!res.ok) {
        await handleFailure(res);
        return;
      }
      setNewPath('');
      setFeedback({
        tone: 'success',
        message: `Path ${res.data.path.path} was added as pending. It needs all three checks before approval.`,
      });
      await refreshPaths();
      await onSourceChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveEdit(path: KbSourcePathRow, patch: PathPatch) {
    if (busy) return;
    setFeedback(null);
    setBusyKey(`update:${path.id}`);
    try {
      const res = await updatePath({
        path_id: path.id,
        expected_updated_at: path.updated_at,
        ...patch,
      });
      if (!res.ok) {
        await handleFailure(res, isConflictFailure(res) ? 'Reopen the path to edit it.' : undefined);
        return;
      }
      setEditingId(null);
      setFeedback({
        tone: 'success',
        message:
          patch.path !== undefined
            ? 'Path updated. The path is pending again because the path value changed, so all evidence checks were reset.'
            : 'Permission evidence saved. Changed evidence needs a new verification.',
      });
      await refreshPaths();
      await onSourceChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleVerify(
    path: KbSourcePathRow,
    check: EvidenceCheck,
    decision: EvidenceDecision,
    evidenceUrl?: string,
  ) {
    if (busy) return;
    setFeedback(null);
    setBusyKey(`verify:${path.id}:${check}:${decision}`);
    try {
      const payload: VerifyEvidencePayload = {
        path_id: path.id,
        expected_updated_at: path.updated_at,
        check,
        decision,
      };
      if (check === 'public_access' && decision !== 'unverified' && evidenceUrl) {
        payload.evidence_url = evidenceUrl;
      }
      const res = await verifyPathEvidence(payload);
      if (!res.ok) {
        await handleFailure(res);
        return;
      }
      const checkLabel =
        check === 'public_access'
          ? 'Public access'
          : check === 'collection'
            ? 'Collection permission'
            : 'AI-processing permission';
      const decisionLabel =
        decision === 'verified' ? 'marked as verified' : decision === 'blocked' ? 'marked as blocked' : 'marked as unverified';
      const demoted = path.status === 'approved' && res.data.path.status !== 'approved';
      setFeedback({
        tone: 'success',
        message: `${checkLabel} was ${decisionLabel}.${demoted ? ' The path moved to pending because its checks changed.' : ''}`,
      });
      await refreshPaths();
      await onSourceChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSetPathStatus(path: KbSourcePathRow, status: PathStatus) {
    if (busy) return;
    setFeedback(null);
    setBusyKey(`status:${path.id}:${status}`);
    try {
      const res = await setPathStatus(path.id, path.updated_at, status);
      if (!res.ok) {
        await handleFailure(res);
        return;
      }
      setFeedback({
        tone: 'success',
        message:
          status === 'approved'
            ? `Path ${path.path} approved.`
            : status === 'rejected'
              ? `Path ${path.path} rejected.`
              : `Path ${path.path} reopened as pending.`,
      });
      await refreshPaths();
      await onSourceChanged();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeletePath(path: KbSourcePathRow) {
    if (busy) return;
    setFeedback(null);
    setBusyKey(`delete:${path.id}`);
    try {
      const res = await deletePath(path.id, path.updated_at);
      if (!res.ok) {
        await handleFailure(res);
        return;
      }
      if (editingId === path.id) setEditingId(null);
      setFeedback({ tone: 'success', message: `Path ${path.path} was deleted from Supabase.` });
      await refreshPaths();
      await onSourceChanged();
    } finally {
      setBusyKey(null);
    }
  }

  const counts = {
    total: paths.length,
    approved: paths.filter((item) => item.status === 'approved').length,
    pending: paths.filter((item) => item.status === 'pending').length,
    rejected: paths.filter((item) => item.status === 'rejected').length,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Button variant="ghost" size="sm" onClick={onBack} disabled={busy} className="-ml-2">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to sources
          </Button>
          <h2 className="mt-1 flex flex-wrap items-center gap-2 font-display text-lg font-extrabold tracking-tight text-slate-900">
            <FolderTree className="h-5 w-5 text-brand-600" aria-hidden="true" />
            <span className="break-words">{normalizeLegacyBrandText(source.name)}</span>
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            Canonical public paths on www.bis.gov.in. Each path needs three separate checks before approval.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="outline">
            {counts.total} path{counts.total === 1 ? '' : 's'}
          </Badge>
          <Badge tone="outline">Approved: {counts.approved}</Badge>
          <Badge tone="outline">Pending: {counts.pending}</Badge>
          <Badge tone="outline">Rejected: {counts.rejected}</Badge>
          <Button variant="secondary" size="sm" onClick={() => void handleRefresh()} disabled={busy || loading}>
            {busyKey === 'refresh' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Refresh
          </Button>
        </div>
      </div>

      <Notice tone="info" icon={Info} title="Approval is a human decision">
        No action on this page checks a URL, fetches a page, or marks evidence as verified for you. Record the actual
        permission evidence first. Then verify each check separately. An approved source also needs at least one
        approved path with all three checks verified. Manual ingestion fetches only approved paths after the source is approved and a manual run is started.
      </Notice>

      {feedback ? (
        <Notice
          tone={feedback.tone === 'danger' ? 'danger' : 'neutral'}
          icon={feedback.tone === 'danger' ? TriangleAlert : CheckCircle2}
          title={feedback.tone === 'danger' ? 'Action not completed' : 'Saved to Supabase'}
        >
          {feedback.message}
        </Notice>
      ) : null}

      <Card className="p-5">
        <form onSubmit={handleAddPath} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <Input
              id="kb-new-path"
              label="Add a canonical path"
              value={newPath}
              onChange={(event) => {
                setNewPath(event.target.value);
                setNewPathError(null);
              }}
              placeholder="/consumer-overview"
              hint="New paths start as pending. Use a plain path starting with / on www.bis.gov.in. No query string, fragment, or PDF path."
              error={newPathError ?? undefined}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
            />
          </div>
          <Button type="submit" variant="primary" size="md" disabled={busy} className="sm:mt-[26px]">
            {busyKey === 'create' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            {busyKey === 'create' ? 'Adding…' : 'Add path'}
          </Button>
        </form>
      </Card>

      {loading ? (
        <div className="flex min-h-[160px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
            Loading paths…
          </p>
        </div>
      ) : loadError ? (
        <Notice
          tone="danger"
          title="Could not load paths"
          action={
            <Button variant="secondary" size="sm" onClick={() => void handleRefresh()} disabled={busy}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
            </Button>
          }
        >
          {loadError}
        </Notice>
      ) : paths.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No paths for this source yet"
          description="Add the first canonical path above. It starts as pending and needs public access, collection permission, and AI-processing permission checks before approval."
          className="bg-white py-12"
        />
      ) : (
        <div className="space-y-4">
          {paths.map((path) => (
            <PathCard
              key={path.id}
              path={path}
              busy={busy}
              editing={editingId === path.id}
              onStartEdit={() => {
                setFeedback(null);
                setEditingId(path.id);
              }}
              onCancelEdit={() => setEditingId(null)}
              onSaveEdit={(patch) => void handleSaveEdit(path, patch)}
              onVerify={(check, decision, url) => void handleVerify(path, check, decision, url)}
              onSetStatus={(status) => void handleSetPathStatus(path, status)}
              onDelete={() => void handleDeletePath(path)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
