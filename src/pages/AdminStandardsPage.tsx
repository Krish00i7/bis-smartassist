import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookMarked,
  CheckCircle2,
  Info,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Select, Textarea } from '../components/ui/Field';
import { useAuth } from '../context/AuthContext';
import { isAdminRole } from '../lib/auth';
import {
  LIMITED_CATALOGUE_TEXT,
  LIMITED_CATALOGUE_TITLE,
  REVIEW_STATUS_LABELS,
  STANDARD_CATEGORIES,
  STANDARD_STATUS_LABELS,
  createStandardRecord,
  deleteStandardRecord,
  formatVerifiedDate,
  listAllStandardsForAdmin,
  setStandardReviewStatus,
  todayIsoDate,
  updateStandardRecord,
  verifyStandardRecord,
  type CatalogueInput,
  type ReviewStatus,
  type StandardCategory,
  type StandardRecord,
  type StandardStatus,
} from '../lib/standardsCatalogue';

interface FormValues {
  isNumber: string;
  title: string;
  publicationYear: string;
  category: StandardCategory;
  standardStatus: StandardStatus;
  description: string;
  officialReferenceUrl: string;
  lastVerifiedAt: string;
  reviewStatus: ReviewStatus;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;
type Feedback = { tone: 'success' | 'danger'; message: string } | null;

function emptyForm(): FormValues {
  return {
    isNumber: '',
    title: '',
    publicationYear: '',
    category: 'Electronics & IT',
    standardStatus: 'published',
    description: '',
    officialReferenceUrl: '',
    lastVerifiedAt: todayIsoDate(),
    reviewStatus: 'draft',
  };
}

function formFromRecord(record: StandardRecord): FormValues {
  return {
    isNumber: record.is_number,
    title: record.title,
    publicationYear: String(record.publication_year),
    category: record.category,
    standardStatus: record.standard_status,
    description: record.description,
    officialReferenceUrl: record.official_reference_url,
    lastVerifiedAt: record.last_verified_at ?? '',
    reviewStatus: record.review_status,
  };
}

function validateForm(values: FormValues): { errors: FormErrors; input: CatalogueInput | null } {
  const errors: FormErrors = {};
  const isNumber = values.isNumber.trim();
  const title = values.title.trim();
  const description = values.description.trim();
  const url = values.officialReferenceUrl.trim();
  const year = Number(values.publicationYear);

  if (isNumber.length < 2 || isNumber.length > 80) {
    errors.isNumber = 'Enter the IS number (2 to 80 characters), for example IS 456:2000.';
  }
  if (title.length < 3 || title.length > 300) {
    errors.title = 'Enter the standard title (3 to 300 characters).';
  }
  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    errors.publicationYear = 'Enter a publication year between 1900 and 2100.';
  }
  if (description.length < 30 || description.length > 2000) {
    errors.description = 'Write an independent summary (30 to 2000 characters). Do not copy BIS text.';
  }
  if (!/^https:\/\/([a-z0-9-]+\.)*bis\.gov\.in(\/[^\s<>"]*)?$/i.test(url) || url.length > 2000) {
    errors.officialReferenceUrl = 'Enter an official BIS URL on a bis.gov.in host.';
  }
  if (values.lastVerifiedAt && !/^\d{4}-\d{2}-\d{2}$/.test(values.lastVerifiedAt)) {
    errors.lastVerifiedAt = 'Enter the verified date as YYYY-MM-DD.';
  }
  if (values.reviewStatus === 'published' && !values.lastVerifiedAt) {
    errors.lastVerifiedAt = 'A published record needs a last verified date.';
  }

  if (Object.keys(errors).length > 0) return { errors, input: null };

  return {
    errors,
    input: {
      is_number: isNumber,
      title,
      publication_year: year,
      category: values.category,
      description,
      standard_status: values.standardStatus,
      official_reference_url: url,
      last_verified_at: values.lastVerifiedAt || null,
      review_status: values.reviewStatus,
    },
  };
}

function AdminAccessDenied({ role, profileUnavailable }: { role: string | null; profileUnavailable: boolean }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Admin access required"
        description="The Standards Catalogue admin page is limited to accounts whose profiles.role is admin."
      />
      <Card className="p-6 text-center sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 ring-1 ring-slate-200">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 className="mt-4 font-display text-xl font-extrabold tracking-tight text-slate-900">
          This account is not an administrator
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-500">
          Your role comes from your row in the profiles table in Supabase. Database Row Level Security also
          rejects catalogue changes from non-admin accounts.
        </p>
        <div className="mt-4 flex justify-center">
          <Badge tone="outline">Current role: {role ?? 'Not loaded'}</Badge>
        </div>
        {profileUnavailable ? (
          <div className="mt-5 text-left">
            <Notice tone="danger" title="Profile role could not be loaded">
              Check your connection and refresh. No role was changed here.
            </Notice>
          </div>
        ) : null}
        <div className="mt-6 flex justify-center">
          <Link to="/app" className={buttonClasses('secondary', 'md')}>
            Back to dashboard
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function AdminStandardsPage() {
  const { user, profile, profileLoading, profileError } = useAuth();
  const [records, setRecords] = useState<StandardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StandardRecord | null>(null);
  const [values, setValues] = useState<FormValues>(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const isAdmin = isAdminRole(profile?.role);
  const profileUnavailable = Boolean(profileError) || profile?.source === 'fallback';
  const checkingAccess =
    profileLoading || (Boolean(user) && !profileError && (!profile || profile.source === 'fallback'));

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void (async () => {
      const res = await listAllStandardsForAdmin();
      if (cancelled) return;
      if (res.ok) {
        setRecords(res.data);
      } else {
        setRecords([]);
        setLoadError(res.error);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, tick]);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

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

  if (!isAdmin || !user) {
    return <AdminAccessDenied role={profile?.role ?? null} profileUnavailable={profileUnavailable} />;
  }

  const adminUser = user;

  function openAddForm() {
    setEditing(null);
    setValues(emptyForm());
    setErrors({});
    setFeedback(null);
    setFormOpen(true);
  }

  function openEditForm(record: StandardRecord) {
    setEditing(record);
    setValues(formFromRecord(record));
    setErrors({});
    setFeedback(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setErrors({});
  }

  function updateField<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const result = validateForm(values);
    setErrors(result.errors);
    if (!result.input) return;

    setBusy('save');
    setFeedback(null);
    try {
      if (editing) {
        const res = await updateStandardRecord(editing.id, result.input, adminUser.id);
        if (!res.ok) {
          setFeedback({ tone: 'danger', message: res.error });
          return;
        }
        setFeedback({ tone: 'success', message: `${res.data.is_number} updated in the catalogue.` });
      } else {
        const res = await createStandardRecord(result.input, adminUser.id);
        if (!res.ok) {
          setFeedback({ tone: 'danger', message: res.error });
          return;
        }
        setFeedback({ tone: 'success', message: `${res.data.is_number} added to the catalogue.` });
      }
      closeForm();
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleVerify(record: StandardRecord) {
    if (busy) return;
    setBusy(`verify:${record.id}`);
    setFeedback(null);
    try {
      const res = await verifyStandardRecord(record.id, adminUser.id);
      if (!res.ok) {
        setFeedback({ tone: 'danger', message: res.error });
        return;
      }
      setFeedback({
        tone: 'success',
        message: `${record.is_number} marked as verified on ${formatVerifiedDate(res.data.last_verified_at)}.`,
      });
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleReviewStatus(record: StandardRecord, reviewStatus: ReviewStatus) {
    if (busy) return;
    setBusy(`visibility:${record.id}`);
    setFeedback(null);
    try {
      const res = await setStandardReviewStatus(record, reviewStatus, adminUser.id);
      if (!res.ok) {
        setFeedback({ tone: 'danger', message: res.error });
        return;
      }
      setFeedback({
        tone: 'success',
        message:
          reviewStatus === 'published'
            ? `${record.is_number} is now visible in Standards Search.`
            : `${record.is_number} is now ${REVIEW_STATUS_LABELS[reviewStatus].toLowerCase()} and hidden from users.`,
      });
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(record: StandardRecord) {
    if (busy) return;
    if (!window.confirm(`Delete ${record.is_number} from the catalogue? This cannot be undone.`)) return;
    setBusy(`delete:${record.id}`);
    setFeedback(null);
    try {
      const res = await deleteStandardRecord(record.id);
      if (!res.ok) {
        setFeedback({ tone: 'danger', message: res.error });
        return;
      }
      if (editing?.id === record.id) closeForm();
      setFeedback({ tone: 'success', message: `${record.is_number} deleted from the catalogue.` });
      refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Standards Catalogue"
        description="Add, edit, verify and publish Indian Standards catalogue records. Published records are visible to signed-in users in Standards Search and Compare."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={refresh} disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
              Refresh
            </Button>
            <Button variant="primary" size="md" onClick={openAddForm}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add standard
            </Button>
          </>
        }
      />

      <Notice tone="info" icon={Info} title={LIMITED_CATALOGUE_TITLE}>
        {LIMITED_CATALOGUE_TEXT} Only add metadata you checked on an official BIS page. Write your own summary
        and do not paste BIS text.
      </Notice>

      {feedback ? (
        <Notice
          tone={feedback.tone === 'success' ? 'info' : 'danger'}
          icon={feedback.tone === 'success' ? CheckCircle2 : Info}
          title={feedback.tone === 'success' ? 'Catalogue updated' : 'Action not completed'}
        >
          {feedback.message}
        </Notice>
      ) : null}

      {formOpen ? (
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
              {editing ? `Edit ${editing.is_number}` : 'Add a catalogue record'}
            </h2>
            <Button variant="ghost" size="sm" onClick={closeForm}>
              Cancel
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 grid gap-4 md:grid-cols-2" noValidate>
            <Input
              id="standard-is-number"
              label="IS number"
              value={values.isNumber}
              onChange={(event) => updateField('isNumber', event.target.value)}
              placeholder="IS 456:2000"
              error={errors.isNumber}
            />
            <Input
              id="standard-title"
              label="Standard title"
              value={values.title}
              onChange={(event) => updateField('title', event.target.value)}
              placeholder="Title as shown on the BIS Standards Portal"
              error={errors.title}
            />
            <Input
              id="standard-year"
              label="Publication year"
              type="number"
              min={1900}
              max={2100}
              value={values.publicationYear}
              onChange={(event) => updateField('publicationYear', event.target.value)}
              error={errors.publicationYear}
            />
            <Select
              id="standard-category"
              label="Category"
              value={values.category}
              onChange={(event) => updateField('category', event.target.value as StandardCategory)}
            >
              {STANDARD_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </Select>
            <Select
              id="standard-status"
              label="Standard status (as shown on the BIS portal)"
              value={values.standardStatus}
              onChange={(event) => updateField('standardStatus', event.target.value as StandardStatus)}
            >
              {(Object.keys(STANDARD_STATUS_LABELS) as StandardStatus[]).map((status) => (
                <option key={status} value={status}>
                  {STANDARD_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
            <Select
              id="standard-review-status"
              label="Catalogue visibility"
              value={values.reviewStatus}
              onChange={(event) => updateField('reviewStatus', event.target.value as ReviewStatus)}
              hint="Only published records are visible in Standards Search and Compare."
            >
              {(Object.keys(REVIEW_STATUS_LABELS) as ReviewStatus[]).map((status) => (
                <option key={status} value={status}>
                  {REVIEW_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
            <Input
              id="standard-url"
              label="Official BIS reference URL"
              value={values.officialReferenceUrl}
              onChange={(event) => updateField('officialReferenceUrl', event.target.value)}
              placeholder="https://standards.bis.gov.in/website/standard-details?..."
              error={errors.officialReferenceUrl}
              containerClassName="md:col-span-2"
            />
            <Input
              id="standard-verified-at"
              label="Last verified date"
              type="date"
              value={values.lastVerifiedAt}
              onChange={(event) => updateField('lastVerifiedAt', event.target.value)}
              error={errors.lastVerifiedAt}
              hint="The date you checked the metadata on the official BIS page."
            />
            <Textarea
              id="standard-description"
              label="Independently written summary"
              value={values.description}
              onChange={(event) => updateField('description', event.target.value)}
              error={errors.description}
              hint="Write a short plain-language summary. Do not copy BIS text or list technical requirements."
              containerClassName="md:col-span-2"
            />
            <div className="flex flex-wrap gap-2 md:col-span-2">
              <Button type="submit" variant="primary" disabled={busy !== null}>
                {busy === 'save' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : editing ? (
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                {editing ? 'Save changes' : 'Create record'}
              </Button>
              <Button variant="ghost" onClick={closeForm} disabled={busy !== null}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {loading ? (
        <div className="flex min-h-[220px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
            Loading catalogue records…
          </p>
        </div>
      ) : loadError ? (
        <Notice
          tone="danger"
          title="Catalogue records could not be loaded"
          action={
            <Button variant="secondary" size="sm" onClick={refresh}>
              Try again
            </Button>
          }
        >
          {loadError}
        </Notice>
      ) : records.length === 0 ? (
        <EmptyState
          icon={BookMarked}
          title="No catalogue records yet"
          description="Add a verified standard record to start the catalogue."
          action={
            <Button variant="primary" size="sm" onClick={openAddForm}>
              Add standard
            </Button>
          }
          className="bg-white py-14"
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-sm">
              <thead>
                <tr className="bg-slate-50/80">
                  {['IS number and title', 'Year / Category', 'Status', 'Visibility', 'Last verified', 'Actions'].map(
                    (heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="border-b border-slate-200 px-4 py-3 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id} className="align-top">
                    <td className="border-b border-slate-100 px-4 py-4">
                      <span className="rounded-md bg-brand-50 px-2 py-1 font-mono text-[11px] font-bold text-brand-700">
                        {record.is_number}
                      </span>
                      <p className="mt-2 max-w-xs font-semibold leading-snug text-slate-800">{record.title}</p>
                      <a
                        href={record.official_reference_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
                      >
                        Official BIS page <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </td>
                    <td className="border-b border-slate-100 px-4 py-4 text-slate-600">
                      <p className="font-semibold">{record.publication_year}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{record.category}</p>
                    </td>
                    <td className="border-b border-slate-100 px-4 py-4">
                      <Badge tone={record.standard_status === 'published' ? 'success' : 'saffron'}>
                        {STANDARD_STATUS_LABELS[record.standard_status]}
                      </Badge>
                    </td>
                    <td className="border-b border-slate-100 px-4 py-4">
                      <Badge tone={record.review_status === 'published' ? 'success' : 'outline'}>
                        {REVIEW_STATUS_LABELS[record.review_status]}
                      </Badge>
                    </td>
                    <td className="border-b border-slate-100 px-4 py-4 text-slate-600">
                      {formatVerifiedDate(record.last_verified_at)}
                    </td>
                    <td className="border-b border-slate-100 px-4 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => openEditForm(record)} disabled={busy !== null}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleVerify(record)}
                          disabled={busy !== null}
                        >
                          {busy === `verify:${record.id}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Verify today
                        </Button>
                        {record.review_status === 'published' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleReviewStatus(record, 'archived')}
                            disabled={busy !== null}
                          >
                            Unpublish
                          </Button>
                        ) : (
                          <Button
                            variant="soft"
                            size="sm"
                            onClick={() => handleReviewStatus(record, 'published')}
                            disabled={busy !== null}
                          >
                            Publish
                          </Button>
                        )}
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => handleDelete(record)}
                          disabled={busy !== null}
                          aria-label={`Delete ${record.is_number}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
