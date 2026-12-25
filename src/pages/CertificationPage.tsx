import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { useAuth } from '../context/AuthContext';
import { usePublishedStandards } from '../hooks/usePublishedStandards';
import { formatVerifiedDate, STANDARD_STATUS_LABELS } from '../lib/standardsCatalogue';
import {
  ALL_GUIDANCE_NEEDS,
  CERTIFICATION_STATUS_OPTIONS,
  ENTITY_ROLE_OPTIONS,
  GUIDANCE_NEED_OPTIONS,
  INTENDED_MARKET_OPTIONS,
  PRODUCT_CATEGORY_OPTIONS,
  checklistProgressCount,
  emptyGuidanceInput,
  generateGuidance,
  labelForCertificationStatus,
  labelForEntityRole,
  labelForIntendedMarket,
  labelForProductCategory,
  validateGuidanceStep,
  wantsGuidanceNeed,
  type CertificationStatus,
  type EntityRole,
  type GuidanceInput,
  type GuidanceNeed,
  type GuidanceResult,
  type IntendedMarket,
  type ProductCategoryId,
} from '../lib/certificationGuidance';
import {
  deleteGuidanceSession,
  listGuidanceSessionsForUser,
  saveGuidanceSession,
  updateGuidanceSessionProgress,
  type GuidanceSessionRow,
} from '../lib/guidanceSessions';
import { OFFICIAL_BIS_URL } from '../data/notices';
import { cn } from '../lib/cn';

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 shadow-sm shadow-slate-900/[0.02] transition placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10';

const WIZARD_STEPS: { number: 1 | 2 | 3; title: string; helper: string }[] = [
  { number: 1, title: 'Product', helper: 'Name and broad area' },
  { number: 2, title: 'Role & market', helper: 'Who you are and where you sell' },
  { number: 3, title: 'Status & needs', helper: 'What you already have and need' },
];

function formatSessionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function assistantHrefForResult(form: GuidanceInput): string {
  const prompt = `Using BIS SmartAssist's original guides, explain the general BIS process for a product in this broad category: ${labelForProductCategory(
    form.productCategory,
  )}. My role is: ${labelForEntityRole(form.entityRole)}. Intended market: ${labelForIntendedMarket(
    form.intendedMarket,
  )}. Existing certification status: ${labelForCertificationStatus(
    form.certificationStatus,
  )}. Do not decide legal compliance. Tell me what I should confirm with BIS.`;
  return `/app/assistant?q=${encodeURIComponent(prompt)}`;
}

function assistantHrefForStandard(standard: {
  id: string;
  is_number: string;
  title: string;
}): string {
  const prompt = `Explain ${standard.is_number} (${standard.title}) using its verified catalogue record and the BIS SmartAssist guides. Do not invent technical requirements. Remind me to check the official BIS page.`;
  return `/app/assistant?q=${encodeURIComponent(prompt)}&standardId=${encodeURIComponent(standard.id)}`;
}

function Section({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof BadgeCheck;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-100">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-bold text-slate-900">{title}</h3>
          {description ? <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p> : null}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function CertificationPage() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { standards, loading: catalogueLoading, error: catalogueError, reload: reloadCatalogue } =
    usePublishedStandards();
  const [searchParams] = useSearchParams();
  const requestedCategory = searchParams.get('category');
  const requestedSessionId = searchParams.get('session');
  const preselectedCategory = PRODUCT_CATEGORY_OPTIONS.find(
    (item) => item.id === requestedCategory && item.catalogueCategory !== null,
  )?.id;

  const [form, setForm] = useState<GuidanceInput>(() => {
    const base = emptyGuidanceInput();
    return preselectedCategory ? { ...base, productCategory: preselectedCategory } : base;
  });
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [result, setResult] = useState<GuidanceResult | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [checklistProgress, setChecklistProgress] = useState<Record<string, boolean>>({});
  const [progressError, setProgressError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<GuidanceSessionRow[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsTick, setSessionsTick] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const autoOpenedSessionRef = useRef<string | null>(null);

  const selectedCategory = useMemo(
    () => PRODUCT_CATEGORY_OPTIONS.find((item) => item.id === form.productCategory),
    [form.productCategory],
  );
  const selectedRole = useMemo(
    () => ENTITY_ROLE_OPTIONS.find((item) => item.id === form.entityRole),
    [form.entityRole],
  );
  const selectedMarket = useMemo(
    () => INTENDED_MARKET_OPTIONS.find((item) => item.id === form.intendedMarket),
    [form.intendedMarket],
  );
  const selectedStatus = useMemo(
    () => CERTIFICATION_STATUS_OPTIONS.find((item) => item.id === form.certificationStatus),
    [form.certificationStatus],
  );

  const activeSession = useMemo(
    () => sessions.find((session) => session.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  const reloadSessions = useCallback(() => setSessionsTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setSessions([]);
      setSessionsLoading(false);
      return;
    }
    setSessionsLoading(true);
    setSessionsError(null);
    void (async () => {
      const res = await listGuidanceSessionsForUser(userId);
      if (cancelled) return;
      if (res.ok) {
        setSessions(res.data);
        setSessionsError(null);
      } else {
        setSessions([]);
        setSessionsError(res.error);
      }
      setSessionsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, sessionsTick]);

  function updateField<K extends keyof GuidanceInput>(key: K, value: GuidanceInput[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
    setStepError(null);
    setSaveMessage(null);
  }

  function toggleNeed(need: GuidanceNeed) {
    setForm((previous) => {
      const has = previous.guidanceNeeds.includes(need);
      return {
        ...previous,
        guidanceNeeds: has
          ? previous.guidanceNeeds.filter((item) => item !== need)
          : [...previous.guidanceNeeds, need],
      };
    });
    setStepError(null);
  }

  function goToNextStep() {
    const error = validateGuidanceStep(form, step);
    if (error) {
      setStepError(error);
      return;
    }
    setStepError(null);
    if (step < 3) setStep((step + 1) as 2 | 3);
  }

  function goToPreviousStep() {
    setStepError(null);
    if (step > 1) setStep((step - 1) as 1 | 2);
  }

  function handleGenerate() {
    const error = validateGuidanceStep(form, 3);
    if (error) {
      setStepError(error);
      return;
    }
    setStepError(null);
    const generated = generateGuidance(form, standards);
    setResult(generated);
    setChecklistProgress({});
    setActiveSessionId(null);
    setSaveError(null);
    setSaveMessage(null);
    setProgressError(null);
  }

  function handleStartOver() {
    setForm(emptyGuidanceInput());
    setStep(1);
    setStepError(null);
    setResult(null);
    setActiveSessionId(null);
    setChecklistProgress({});
    setSaveError(null);
    setSaveMessage(null);
    setProgressError(null);
  }

  function handleOpenSession(session: GuidanceSessionRow) {
    setForm({
      productName: session.product_name,
      productCategory: session.product_category,
      entityRole: session.entity_role,
      intendedMarket: session.intended_market,
      certificationStatus: session.certification_status,
      guidanceNeeds:
        session.guidance_needs.length > 0 ? session.guidance_needs : [...ALL_GUIDANCE_NEEDS],
    });
    setResult(session.result);
    setChecklistProgress(session.checklist_progress);
    setActiveSessionId(session.id);
    setStep(3);
    setStepError(null);
    setSaveError(null);
    setProgressError(null);
    setSaveMessage('Opened a saved guidance session from your account.');
  }

  useEffect(() => {
    if (!requestedSessionId || sessionsLoading) return;
    if (autoOpenedSessionRef.current === requestedSessionId) return;
    const match = sessions.find((session) => session.id === requestedSessionId);
    if (!match) return;
    autoOpenedSessionRef.current = requestedSessionId;
    handleOpenSession(match);
  }, [requestedSessionId, sessions, sessionsLoading]);

  async function handleSave() {
    if (!result || !userId || saving) return;
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    const res = await saveGuidanceSession({
      userId,
      form,
      result,
      checklistProgress,
    });
    setSaving(false);
    if (!res.ok) {
      setSaveError(res.error);
      return;
    }
    setActiveSessionId(res.data.id);
    setSessions((previous) => [res.data, ...previous.filter((item) => item.id !== res.data.id)]);
    setSaveMessage('Saved to your account. You can reopen it from Saved guidance sessions.');
  }

  function handleToggleChecklist(itemId: string) {
    const next = { ...checklistProgress, [itemId]: !checklistProgress[itemId] };
    setChecklistProgress(next);
    setProgressError(null);
    if (!activeSessionId) return;
    const sessionId = activeSessionId;
    void (async () => {
      const res = await updateGuidanceSessionProgress({
        sessionId,
        checklistProgress: next,
      });
      if (res.ok) {
        setSessions((previous) =>
          previous.map((item) => (item.id === sessionId ? res.data : item)),
        );
      } else {
        setProgressError(res.error);
      }
    })();
  }

  async function handleDeleteSession(sessionId: string) {
    if (!window.confirm('Delete this saved guidance session? This cannot be undone.')) return;
    setDeletingId(sessionId);
    setSessionsError(null);
    const res = await deleteGuidanceSession(sessionId);
    setDeletingId(null);
    if (!res.ok) {
      setSessionsError(res.error);
      return;
    }
    setSessions((previous) => previous.filter((item) => item.id !== sessionId));
    if (activeSessionId === sessionId) {
      setActiveSessionId(null);
      setProgressError(null);
      setSaveMessage('The saved session was deleted. The result is still on screen and can be saved again.');
    }
  }

  const showSchemes = wantsGuidanceNeed(form.guidanceNeeds, 'schemes');
  const showStandards = wantsGuidanceNeed(form.guidanceNeeds, 'standards');
  const showSteps = wantsGuidanceNeed(form.guidanceNeeds, 'steps');
  const showDocuments = wantsGuidanceNeed(form.guidanceNeeds, 'documents');
  const showLinks = wantsGuidanceNeed(form.guidanceNeeds, 'links');
  const checkedCount = result ? checklistProgressCount(result.checklist, checklistProgress) : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Guidance"
        title="Certification Guidance"
        description="Use a short guided wizard to see potential BIS routes, catalogue standards to review, general steps, and a preparation checklist."
        actions={
          <a
            href={OFFICIAL_BIS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses('secondary', 'md')}
          >
            Official BIS website <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        }
      />

      <Notice tone="info" title="General educational guidance — verify with BIS">
        Uses BIS SmartAssist original guides and the limited catalogue. It does not show fees or timelines or decide
        compliance. Confirm current BIS rules for your exact product.
      </Notice>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 bg-gradient-to-br from-white via-white to-brand-50/40 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">
                    Guidance wizard
                  </p>
                  <h2 className="mt-1 font-display text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                    Tell us about the product
                  </h2>
                </div>
                <Badge tone="brand">Step {step} of 3</Badge>
              </div>

              <ol className="mt-5 grid gap-2 sm:grid-cols-3" aria-label="Guidance wizard steps">
                {WIZARD_STEPS.map((item) => {
                  const complete = result !== null || step > item.number;
                  const active = step === item.number && result === null;
                  return (
                    <li
                      key={item.number}
                      aria-current={active ? 'step' : undefined}
                      className={cn(
                        'flex items-start gap-2.5 rounded-xl border px-3 py-2.5',
                        active
                          ? 'border-brand-200 bg-white shadow-sm shadow-brand-950/[0.03]'
                          : 'border-slate-200/70 bg-white/60',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                          complete
                            ? 'bg-emerald-500 text-white'
                            : active
                              ? 'bg-brand-600 text-white'
                              : 'bg-slate-100 text-slate-500',
                        )}
                      >
                        {complete ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : item.number}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-slate-800">{item.title}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">
                          {item.helper}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="space-y-5 p-5 sm:p-6">
              {step === 1 ? (
                <>
                  <div>
                    <label htmlFor="guidance-product-name" className="text-sm font-semibold text-slate-800">
                      Product name <span className="text-rose-500">*</span>
                    </label>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Use a short name. Do not include personal or confidential details.
                    </p>
                    <input
                      id="guidance-product-name"
                      type="text"
                      value={form.productName}
                      onChange={(event) => updateField('productName', event.target.value)}
                      maxLength={200}
                      placeholder="For example: Lithium battery pack"
                      className={cn(INPUT_CLASS, 'mt-2')}
                    />
                  </div>

                  <div>
                    <label htmlFor="guidance-product-category" className="text-sm font-semibold text-slate-800">
                      Broad product category <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="guidance-product-category"
                      value={form.productCategory}
                      onChange={(event) =>
                        updateField('productCategory', event.target.value as ProductCategoryId)
                      }
                      className={cn(INPUT_CLASS, 'mt-2')}
                    >
                      {PRODUCT_CATEGORY_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {selectedCategory ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                        {selectedCategory.helper}
                      </p>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-500">
                    <span className="font-semibold text-slate-700">No guessing from a broad category.</span> A
                    category only helps find general guidance and catalogue records to review. It does not decide
                    that a scheme or standard applies to your product.
                  </div>
                </>
              ) : null}

              {step === 2 ? (
                <>
                  <div>
                    <label htmlFor="guidance-role" className="text-sm font-semibold text-slate-800">
                      Your role <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="guidance-role"
                      value={form.entityRole}
                      onChange={(event) => updateField('entityRole', event.target.value as EntityRole)}
                      className={cn(INPUT_CLASS, 'mt-2')}
                    >
                      {ENTITY_ROLE_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {selectedRole ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{selectedRole.helper}</p>
                    ) : null}
                  </div>

                  <div>
                    <label htmlFor="guidance-market" className="text-sm font-semibold text-slate-800">
                      Intended market <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="guidance-market"
                      value={form.intendedMarket}
                      onChange={(event) =>
                        updateField('intendedMarket', event.target.value as IntendedMarket)
                      }
                      className={cn(INPUT_CLASS, 'mt-2')}
                    >
                      {INTENDED_MARKET_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {selectedMarket ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{selectedMarket.helper}</p>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-500">
                    <span className="font-semibold text-slate-700">Limited role coverage.</span> The original
                    guides describe manufacturer routes, a limited overseas manufacturer route, and Hallmarking
                    information for jewellers and retailers. The wizard reports insufficient information instead
                    of guessing for other roles or markets.
                  </div>
                </>
              ) : null}

              {step === 3 ? (
                <>
                  <div>
                    <label htmlFor="guidance-status" className="text-sm font-semibold text-slate-800">
                      Existing certification status <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="guidance-status"
                      value={form.certificationStatus}
                      onChange={(event) =>
                        updateField('certificationStatus', event.target.value as CertificationStatus)
                      }
                      className={cn(INPUT_CLASS, 'mt-2')}
                    >
                      {CERTIFICATION_STATUS_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {selectedStatus ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{selectedStatus.helper}</p>
                    ) : null}
                  </div>

                  <fieldset>
                    <legend className="text-sm font-semibold text-slate-800">
                      What guidance do you need? <span className="text-rose-500">*</span>
                    </legend>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Choose the sections you want to see first. Limitations and items to confirm with BIS always
                      stay visible.
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {GUIDANCE_NEED_OPTIONS.map((option) => {
                        const checked = form.guidanceNeeds.includes(option.id);
                        return (
                          <label
                            key={option.id}
                            className={cn(
                              'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-3 transition',
                              checked
                                ? 'border-brand-200 bg-brand-50/50'
                                : 'border-slate-200 bg-white hover:border-slate-300',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleNeed(option.id)}
                              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                            />
                            <span className="min-w-0">
                              <span className="block text-xs font-bold text-slate-800">{option.label}</span>
                              <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">
                                {option.helper}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {catalogueLoading ? (
                    <p className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" aria-hidden="true" />
                      Loading the limited verified catalogue…
                    </p>
                  ) : catalogueError ? (
                    <Notice
                      tone="sample"
                      title="Catalogue records are not loaded right now"
                      action={
                        <Button variant="secondary" size="sm" onClick={reloadCatalogue}>
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
                        </Button>
                      }
                    >
                      You can still generate general guide-based guidance. Catalogue standards will be missing
                      until the catalogue loads.
                    </Notice>
                  ) : (
                    <p className="text-xs text-slate-500">
                      {standards.length} published catalogue records are available for broad category matching.
                    </p>
                  )}
                </>
              ) : null}

              {stepError ? (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                  {stepError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <div>
                  {step > 1 ? (
                    <Button variant="secondary" onClick={goToPreviousStep}>
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
                    </Button>
                  ) : (
                    <Button variant="ghost" onClick={handleStartOver}>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {step === 3 ? (
                    <Button onClick={handleGenerate} disabled={catalogueLoading}>
                      {catalogueLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      )}
                      Generate guidance
                    </Button>
                  ) : (
                    <Button onClick={goToNextStep}>
                      Next <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {result ? (
            <Card className="overflow-hidden">
              <div className="border-b border-slate-100 bg-gradient-to-br from-white via-white to-brand-50/40 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">
                      Guidance result
                    </p>
                    <h2 className="mt-1 font-display text-xl font-extrabold tracking-tight text-slate-900">
                      {form.productName.trim() || 'Product'} — certification guidance
                    </h2>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">{labelForProductCategory(form.productCategory)}</Badge>
                      <Badge tone="neutral">{labelForEntityRole(form.entityRole)}</Badge>
                      <Badge tone="neutral">{labelForIntendedMarket(form.intendedMarket)}</Badge>
                      <Badge tone="neutral">{labelForCertificationStatus(form.certificationStatus)}</Badge>
                    </div>
                  </div>
                  <Badge tone={result.sufficient ? 'success' : 'saffron'}>
                    {result.sufficient
                      ? `${result.schemes.length} potential route${result.schemes.length === 1 ? '' : 's'}`
                      : 'Limited information'}
                  </Badge>
                </div>
                <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-600">{result.summary}</p>

                {!result.sufficient ? (
                  <Notice
                    tone="sample"
                    title="Not enough verified information for a route"
                    className="mt-4"
                  >
                    <ul className="list-disc space-y-1 pl-4">
                      {result.insufficientReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </Notice>
                ) : null}
              </div>

              <div className="space-y-8 p-5 sm:p-6">
                {showSchemes ? (
                  <Section
                    icon={BadgeCheck}
                    title="Potentially applicable certification schemes"
                    description="Routes supported by the verified guides for the information you gave."
                  >
                    {result.schemes.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-500">
                        No scheme is shown because the verified guides do not support a route for this
                        combination. Check the official BIS website or ask the AI Assistant for general
                        information.
                      </p>
                    ) : (
                      <ul className="space-y-3">
                        {result.schemes.map((item) => (
                          <li key={item.id} className="rounded-xl border border-slate-200 bg-white p-4">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <h4 className="font-display text-sm font-bold text-slate-900">{item.name}</h4>
                              <Badge tone="saffron">Potentially relevant</Badge>
                            </div>
                            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.why}</p>
                            <p className="mt-2 text-xs text-slate-400">Source guide: {item.guideTitle}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Section>
                ) : null}

                {showStandards ? (
                  <Section
                    icon={BookOpen}
                    title="Relevant catalogue standards to review"
                    description="Records from the limited verified catalogue. A category match is only a starting point for review."
                  >
                    {result.standards.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-500">
                        <p>
                          No published catalogue record matched this broad category, or catalogue data was not
                          available when guidance was generated.
                        </p>
                        <Link
                          to="/app/standards"
                          className="mt-2 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                        >
                          Search the limited catalogue <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    ) : (
                      <>
                        <p className="mb-3 text-xs leading-relaxed text-slate-500">{result.standardsNotice}</p>
                        <ul className="space-y-3">
                          {result.standards.map(({ standard, reason }) => (
                            <li key={standard.id} className="rounded-xl border border-slate-200 bg-white p-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md bg-brand-600 px-2 py-1 font-mono text-[11px] font-bold text-white">
                                  {standard.is_number}
                                </span>
                                <Badge tone="outline">{standard.publication_year}</Badge>
                                <Badge
                                  tone={standard.standard_status === 'published' ? 'success' : 'saffron'}
                                >
                                  {STANDARD_STATUS_LABELS[standard.standard_status]}
                                </Badge>
                              </div>
                              <h4 className="mt-2 font-display text-sm font-bold text-slate-900">
                                {standard.title}
                              </h4>
                              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                                {standard.description}
                              </p>
                              <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
                                {reason}
                              </p>
                              <p className="mt-2 text-[11px] text-slate-400">
                                Last verified: {formatVerifiedDate(standard.last_verified_at)}. Lifecycle status
                                recorded on the BIS portal; catalogue visibility is separate.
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
                  </Section>
                ) : null}

                {showSteps ? (
                  <Section
                    icon={FileText}
                    title="General application steps"
                    description="General steps from the original guides. Confirm the current order, forms, and requirements on the official BIS pages."
                  >
                    {result.steps.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-500">
                        No step list is shown because no supported route was identified.
                      </p>
                    ) : (
                      <div className="space-y-5">
                        {result.schemes.map((schemeItem) => {
                          const schemeSteps = result.steps.filter(
                            (item) => item.schemeId === schemeItem.id,
                          );
                          if (schemeSteps.length === 0) return null;
                          return (
                            <div key={schemeItem.id}>
                              <h4 className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">
                                {schemeItem.name}
                              </h4>
                              <ol className="mt-2.5 space-y-3">
                                {schemeSteps.map((item, index) => (
                                  <li key={item.id} className="flex items-start gap-3">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700 ring-1 ring-brand-100">
                                      {index + 1}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-slate-800">{item.title}</p>
                                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                                        {item.detail}
                                      </p>
                                      <p className="mt-1 text-[11px] text-slate-400">
                                        Source: {item.sourceGuide}
                                      </p>
                                    </div>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Section>
                ) : null}

                {showDocuments ? (
                  <Section
                    icon={CheckCircle2}
                    title="Document preparation checklist"
                    description="A personalised preparation checklist from the guides. It is not an official BIS document list. Confirm the current list on the official BIS pages."
                  >
                    {result.checklist.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-500">
                        No checklist is shown because no supported route was identified.
                      </p>
                    ) : (
                      <>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-600">
                            {checkedCount} of {result.checklist.length} items checked
                          </p>
                          {activeSessionId ? (
                            <span className="text-[11px] text-slate-400">
                              Progress saves to your account.
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Save the session to keep progress across visits.
                            </span>
                          )}
                        </div>
                        <ul className="space-y-2.5">
                          {result.checklist.map((item) => {
                            const checked = Boolean(checklistProgress[item.id]);
                            return (
                              <li key={item.id}>
                                <label
                                  className={cn(
                                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition',
                                    checked
                                      ? 'border-emerald-200 bg-emerald-50/50'
                                      : 'border-slate-200 bg-white hover:border-slate-300',
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleChecklist(item.id)}
                                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                                  />
                                  <span className="min-w-0">
                                    <span
                                      className={cn(
                                        'block text-sm font-semibold',
                                        checked ? 'text-emerald-900' : 'text-slate-800',
                                      )}
                                    >
                                      {item.label}
                                    </span>
                                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                                      {item.detail}
                                    </span>
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                        {progressError ? (
                          <p role="alert" className="mt-3 text-xs font-medium text-rose-600">
                            {progressError}
                          </p>
                        ) : null}
                      </>
                    )}
                  </Section>
                ) : null}

                {showLinks ? (
                  <Section
                    icon={ExternalLink}
                    title="Official BIS portals and reference links"
                    description="Use these official pages to check current requirements, product lists, forms, fees, and contact details."
                  >
                    <ul className="grid gap-2.5 sm:grid-cols-2">
                      {result.links.map((link) => (
                        <li key={link.url}>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex h-full items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-brand-200 hover:bg-brand-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            <ExternalLink
                              className="mt-0.5 h-4 w-4 shrink-0 text-brand-600"
                              aria-hidden="true"
                            />
                            <span className="min-w-0">
                              <span className="block text-xs font-bold text-slate-800">{link.label}</span>
                              <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">
                                {link.note}
                              </span>
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                    {result.guideReferences.length > 0 ? (
                      <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                          BIS SmartAssist original guides used
                        </p>
                        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                          {result.guideReferences.map((guide) => (
                            <li key={guide.slug}>
                              <a
                                href={guide.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                              >
                                {guide.title} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </Section>
                ) : null}

                <Section
                  icon={Info}
                  title="Important limitations and items to confirm"
                  description="These points always apply, even when optional sections are hidden."
                >
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-saffron-200/70 bg-saffron-50/50 p-4">
                      <h4 className="text-xs font-bold uppercase tracking-[0.12em] text-saffron-900">
                        Important limitations
                      </h4>
                      <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-600">
                        {result.limitations.map((line) => (
                          <li key={line} className="flex gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-400" aria-hidden="true" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <h4 className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                        Confirm with official BIS sources
                      </h4>
                      <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-600">
                        {result.confirmationItems.map((line) => (
                          <li key={line} className="flex gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" aria-hidden="true" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Section>

                <div className="space-y-3 border-t border-slate-100 pt-5">
                  {saveError ? (
                    <Notice tone="danger" title="Session not saved">
                      {saveError}
                    </Notice>
                  ) : null}
                  {saveMessage ? (
                    <Notice tone="info" title="Guidance session">
                      {saveMessage}
                    </Notice>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    {activeSessionId ? (
                      <Badge tone="success" className="h-9 px-3 text-xs">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" /> Saved to your account
                        {activeSession ? ` · ${formatSessionDate(activeSession.updated_at)}` : ''}
                      </Badge>
                    ) : (
                      <Button onClick={() => void handleSave()} disabled={saving || !userId}>
                        {saving ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="h-4 w-4" aria-hidden="true" />
                        )}
                        Save guidance
                      </Button>
                    )}
                    <Link to={assistantHrefForResult(form)} className={buttonClasses('soft', 'md')}>
                      <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask AI to explain
                    </Link>
                    <Button variant="secondary" onClick={handleStartOver}>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" /> Start over
                    </Button>
                  </div>
                  {!userId ? (
                    <p className="text-xs text-slate-500">Sign in to save guidance sessions.</p>
                  ) : null}
                </div>
              </div>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-6">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">Saved guidance sessions</h2>
                <p className="mt-0.5 text-xs text-slate-500">Private to your account. Reopen or delete them here.</p>
              </div>
              <Badge tone="neutral">{sessions.length}</Badge>
            </div>
            <div className="p-4">
              {sessionsLoading ? (
                <p className="flex items-center gap-2 px-1 py-3 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" aria-hidden="true" />
                  Loading saved sessions…
                </p>
              ) : sessionsError ? (
                <Notice
                  tone="danger"
                  title="Saved sessions not loaded"
                  action={
                    <Button variant="secondary" size="sm" onClick={reloadSessions}>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
                    </Button>
                  }
                >
                  {sessionsError}
                </Notice>
              ) : sessions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-500">
                  No saved sessions yet. Generate guidance, then select{' '}
                  <span className="font-semibold text-slate-700">Save guidance</span> to revisit it later and
                  track checklist progress.
                </div>
              ) : (
                <ul className="-my-1 divide-y divide-slate-100">
                  {sessions.map((session) => {
                    const checklist = Array.isArray(session.result?.checklist)
                      ? session.result.checklist
                      : [];
                    const done = checklistProgressCount(checklist, session.checklist_progress);
                    const active = session.id === activeSessionId;
                    return (
                      <li key={session.id} className={cn('py-3', active && '-mx-2 rounded-xl bg-brand-50/50 px-2')}>
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenSession(session)}
                            className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                            aria-label={`Open saved guidance for ${session.product_name}`}
                          >
                            <span className="block truncate text-sm font-semibold text-slate-800 hover:text-brand-700">
                              {session.product_name}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-slate-400">
                              {labelForProductCategory(session.product_category)}
                            </span>
                            <span className="mt-1 block text-[11px] text-slate-500">
                              Checklist {done}/{checklist.length} · {formatSessionDate(session.updated_at)}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSession(session.id)}
                            disabled={deletingId === session.id}
                            aria-label={`Delete saved guidance for ${session.product_name}`}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:opacity-50"
                          >
                            {deletingId === session.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>

          <Card className="p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
              <BadgeCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-base font-bold text-slate-900">What this wizard covers</h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600">
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                Product Certification (ISI mark licence), including the overseas FMCS route where the guide
                mentions it.
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                Compulsory Registration Scheme (CRS) for notified electronics and IT goods.
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                Hallmarking of gold and silver jewellery and artefacts.
              </li>
            </ul>
            <a
              href={OFFICIAL_BIS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              Official BIS website <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </Card>
        </aside>
      </div>
    </div>
  );
}
