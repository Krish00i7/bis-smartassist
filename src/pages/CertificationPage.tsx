import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { GuidanceResultWorkspace } from '../components/certification/GuidanceResultWorkspace';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { useAuth } from '../context/AuthContext';
import { usePublishedStandards } from '../hooks/usePublishedStandards';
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
  analyzeProductBuiltIn,
  attributeDefinition,
  type AttributeKey,
  type ProductProfile,
} from '../lib/icge/productProfile.ts';
import {
  attributeOptions,
  generateClarificationQuestions,
  setProfileAttribute,
  type ClarificationQuestion,
} from '../lib/icge/clarifications.ts';
import { roadmapWithProgress } from '../lib/icge/roadmap.ts';
import { analyzeProductWithAi } from '../lib/guidanceAi';
import {
  buildGuidanceAssistantEnvelope,
  storeGuidanceAssistantEnvelope,
} from '../lib/guidanceBridge';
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
  'h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink shadow-sm shadow-black/[0.02] transition placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10';

const WIZARD_STEPS: { number: 1 | 2 | 3; title: string; helper: string }[] = [
  { number: 1, title: 'Product', helper: 'Describe, classify and confirm' },
  { number: 2, title: 'Role & market', helper: 'Who you are and where you sell' },
  { number: 3, title: 'Status & needs', helper: 'What you already have and need' },
];

const CONFIDENCE_LABELS: Record<ProductProfile['confidence'], string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

type GuidanceResultTab = 'overview' | 'routes' | 'standards' | 'roadmap' | 'references';

function formatSessionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function profileAttributeKeys(profile: ProductProfile, questions: ClarificationQuestion[]): AttributeKey[] {
  const keys: AttributeKey[] = [];
  for (const key of Object.keys(profile.attributes) as AttributeKey[]) {
    if (!keys.includes(key)) keys.push(key);
  }
  for (const key of profile.missingInformation) {
    if (!keys.includes(key)) keys.push(key);
  }
  for (const question of questions) {
    if (!keys.includes(question.attributeKey)) keys.push(question.attributeKey);
  }
  return keys;
}

export function CertificationPage() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const navigate = useNavigate();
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

  const [profile, setProfile] = useState<ProductProfile | null>(null);
  const questions = useMemo<ClarificationQuestion[]>(
    () => (profile ? generateClarificationQuestions(profile) : []),
    [profile],
  );
  const [categoryConfirmed, setCategoryConfirmed] = useState(Boolean(preselectedCategory));
  const [activeTab, setActiveTab] = useState<GuidanceResultTab>('overview');
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisNotice, setAnalysisNotice] = useState<{ tone: 'info' | 'sample'; text: string } | null>(null);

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

  useEffect(() => {
    setForm((previous) => ({ ...previous, productProfile: profile }));
  }, [profile]);

  function updateField<K extends keyof GuidanceInput>(key: K, value: GuidanceInput[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
    setStepError(null);
    setSaveMessage(null);
  }

  function resetAnalysis() {
    setProfile(null);
    setAnalysisNotice(null);
    setForm((previous) => ({ ...previous, productProfile: null }));
  }

  function handleProductNameChange(value: string) {
    updateField('productName', value);
    if (profile || questions.length > 0 || analysisNotice) resetAnalysis();
  }

  function handleCategorySelect(value: ProductCategoryId) {
    updateField('productCategory', value);
    setCategoryConfirmed(true);
  }

  function handleUseSuggestedCategory(suggested: ProductCategoryId) {
    updateField('productCategory', suggested);
    setCategoryConfirmed(true);
    setProfile((previous) => (previous ? { ...previous, suggestedCategory: suggested } : previous));
  }

  function applyProfile(next: ProductProfile | null) {
    setProfile(next);
    setForm((previous) => ({ ...previous, productProfile: next }));
  }

  async function handleAnalyzeProduct() {
    if (analysisLoading) return;
    const description = form.productName.trim();
    if (description.length < 2) {
      setStepError('Enter a product name or a short product description with at least 2 characters.');
      return;
    }
    setStepError(null);
    setSaveMessage(null);
    const builtIn = analyzeProductBuiltIn(description, { selectedCategory: form.productCategory });
    applyProfile(builtIn);
    setAnalysisLoading(true);
    setAnalysisNotice({ tone: 'info', text: 'Analysing the product description. Built-in product understanding is shown first…' });
    const ai = await analyzeProductWithAi(description, form.productCategory);
    setAnalysisLoading(false);
    if (ai.ok) {
      const preservedAttributes: Partial<Record<AttributeKey, string>> = {};
      const preservedSources: Partial<Record<AttributeKey, 'user-confirmed'>> = {};
      if (profile) {
        for (const key of Object.keys(profile.attributes) as AttributeKey[]) {
          if (profile.attributeSources[key] === 'user-confirmed' && profile.attributes[key]) {
            preservedAttributes[key] = profile.attributes[key];
            preservedSources[key] = 'user-confirmed';
          }
        }
      }
      const merged: ProductProfile = {
        ...ai.profile,
        description,
        attributes: { ...ai.profile.attributes, ...preservedAttributes },
        attributeSources: { ...ai.profile.attributeSources, ...preservedSources },
      };
      setProfile(merged);
      setForm((previous) => ({ ...previous, productProfile: merged }));
      setAnalysisNotice({
        tone: 'info',
        text: 'AI product understanding applied. Check the suggested category, inferred attributes and questions before you continue.',
      });
    } else {
      setAnalysisNotice({
        tone: 'sample',
        text: `${ai.message} Built-in product understanding is shown. The manual wizard is fully available.`,
      });
    }
  }

  function handleAttributeChange(key: AttributeKey, value: string) {
    if (!profile) return;
    const next = setProfileAttribute(profile, key, value === '' ? null : value);
    setProfile(next);
    setForm((previous) => ({ ...previous, productProfile: next }));
    setStepError(null);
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
    if (step === 1 && !profile) {
      const builtIn = analyzeProductBuiltIn(form.productName, { selectedCategory: form.productCategory });
      applyProfile(builtIn);
    }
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
    const finalProfile =
      profile ?? analyzeProductBuiltIn(form.productName, { selectedCategory: form.productCategory });
    const generated = generateGuidance({ ...form, productProfile: finalProfile }, standards);
    setResult(generated);
    setActiveTab('overview');
    setChecklistProgress({});
    setActiveSessionId(null);
    setSaveError(null);
    setSaveMessage(null);
    setProgressError(null);
  }

  function handleEditProduct() {
    setStep(1);
    setSaveMessage(null);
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
    setProfile(null);
    setCategoryConfirmed(false);
    setActiveTab('overview');
    setAnalysisNotice(null);
    setAnalysisLoading(false);
  }

  function handleOpenSession(session: GuidanceSessionRow) {
    const savedProfile =
      session.result.productProfile ??
      analyzeProductBuiltIn(session.product_name, { selectedCategory: session.product_category });
    setForm({
      productName: session.product_name,
      productCategory: session.product_category,
      entityRole: session.entity_role,
      intendedMarket: session.intended_market,
      certificationStatus: session.certification_status,
      guidanceNeeds:
        session.guidance_needs.length > 0 ? session.guidance_needs : [...ALL_GUIDANCE_NEEDS],
      productProfile: savedProfile,
    });
    setProfile(savedProfile);
    setCategoryConfirmed(true);
    setAnalysisNotice(null);
    setResult(session.result);
    setActiveTab('overview');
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  function handleAskAi(question: string, selectedStandardId?: string | null) {
    if (!result) return;
    const envelope = buildGuidanceAssistantEnvelope({
      form,
      result,
      sessionId: activeSessionId,
      categoryConfirmed,
      selectedStandardId: selectedStandardId ?? null,
    });
    const nonce = storeGuidanceAssistantEnvelope(envelope);
    const params = new URLSearchParams({ guidance: nonce, q: question });
    if (selectedStandardId) params.set('standardId', selectedStandardId);
    navigate(`/app/assistant?${params.toString()}`, { state: { guidanceContext: envelope } });
  }

  const showSchemes = wantsGuidanceNeed(form.guidanceNeeds, 'schemes');
  const showStandards = wantsGuidanceNeed(form.guidanceNeeds, 'standards');
  const showSteps = wantsGuidanceNeed(form.guidanceNeeds, 'steps');
  const showDocuments = wantsGuidanceNeed(form.guidanceNeeds, 'documents');
  const showLinks = wantsGuidanceNeed(form.guidanceNeeds, 'links');
  const checkedCount = result ? checklistProgressCount(result.checklist, checklistProgress) : 0;
  const resultProfile = result ? (result.productProfile ?? profile) : profile;
  const roadmap = result?.roadmap ? roadmapWithProgress(result.roadmap, checklistProgress) : null;
  const suggestedCategory = profile?.suggestedCategory ?? null;
  const categoryDiffers =
    Boolean(profile) &&
    suggestedCategory !== null &&
    suggestedCategory !== 'other-unsure' &&
    suggestedCategory !== form.productCategory;
  const attributeKeys = profile ? profileAttributeKeys(profile, questions) : [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Guidance"
        title="Certification Guidance"
        description="Describe your product. BIS SmartAssist understands the product, asks only useful questions, finds relevant catalogue records and builds a preparation roadmap."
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
        compliance, mandatory status or legal sufficiency. Confirm current BIS rules for your exact product.
      </Notice>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <div className="border-b border-line-subtle bg-gradient-to-br from-surface via-surface to-brand-soft/40 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
                    Guidance wizard
                  </p>
                  <h2 className="mt-1 font-display text-lg font-extrabold tracking-tight text-ink sm:text-xl">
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
                          ? 'border-brand-soft-line bg-surface shadow-sm shadow-brand-950/[0.03]'
                          : 'border-line/70 bg-surface/60',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                          complete
                            ? 'bg-emerald-500 text-white'
                            : active
                              ? 'bg-brand-600 text-white'
                              : 'bg-surface-inset text-ink-muted',
                        )}
                      >
                        {complete ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : item.number}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-ink">{item.title}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-ink-subtle">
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
                    <label htmlFor="guidance-product-name" className="text-sm font-semibold text-ink">
                      Product name or short description <span className="text-rose-500">*</span>
                    </label>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      For example: Portable rechargeable lithium battery pack, stainless steel electric kettle, or
                      gold jewellery manufacturing. Do not include personal or confidential details.
                    </p>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input
                        id="guidance-product-name"
                        type="text"
                        value={form.productName}
                        onChange={(event) => handleProductNameChange(event.target.value)}
                        maxLength={200}
                        placeholder="For example: Lithium battery pack"
                        className={cn(INPUT_CLASS, 'flex-1')}
                      />
                      <Button
                        variant="secondary"
                        onClick={() => void handleAnalyzeProduct()}
                        disabled={analysisLoading || form.productName.trim().length < 2}
                        className="shrink-0"
                      >
                        {analysisLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                        )}
                        {profile ? 'Analyse again' : 'Analyse product'}
                      </Button>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink-subtle">
                      Analysis runs only when you select the button. It uses built-in rules first and AI when
                      available. No request is sent while you type.
                    </p>
                  </div>

                  {analysisNotice ? (
                    <Notice tone={analysisNotice.tone} title="Product analysis">
                      {analysisNotice.text}
                    </Notice>
                  ) : null}

                  {profile ? (
                    <div className="space-y-4 rounded-xl border border-line bg-surface-muted/40 p-4" aria-live="polite">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-accent">
                            Product classification suggestion
                          </p>
                          <p className="mt-1 font-display text-sm font-bold text-ink">
                            {profile.normalizedName || form.productName}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {profile.productType || 'Product type not classified'}
                            {profile.subtype ? ` · ${profile.subtype}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="neutral">
                            Confidence: {CONFIDENCE_LABELS[profile.confidence]}
                          </Badge>
                          <Badge tone={profile.source === 'ai' ? 'brand' : 'outline'}>
                            {profile.source === 'ai' ? 'AI-assisted understanding' : 'Built-in understanding'}
                          </Badge>
                        </div>
                      </div>

                      <p className="text-xs leading-relaxed text-ink-soft">{profile.explanation}</p>

                      <div className="rounded-xl border border-line bg-surface p-3.5">
                        <p className="text-xs font-semibold text-ink">
                          Suggested category:{' '}
                          <span className="text-accent">{labelForProductCategory(profile.suggestedCategory)}</span>
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                          Classification confidence is qualitative and does not show regulatory certainty or
                          mandatory applicability.
                        </p>
                        {categoryDiffers || form.productCategory === 'other-unsure' ? (
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <span className="text-[11px] text-ink-muted">
                              Your current selection is {labelForProductCategory(form.productCategory)}.
                            </span>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleUseSuggestedCategory(profile.suggestedCategory)}
                            >
                              Use suggested category
                            </Button>
                          </div>
                        ) : (
                          <p className="mt-2 text-[11px] text-ink-subtle">
                            Your selected category matches the suggestion. You can still change it below.
                          </p>
                        )}
                      </div>

                      {profile.ambiguity ? (
                        <Notice tone="sample" title="More detail will improve the guidance">
                          The description is too general to confirm a classification. Add the product type, material
                          or intended use, or continue and select the category manually.
                        </Notice>
                      ) : null}

                      <div className="rounded-xl border border-line bg-surface p-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink">Product details and clarification</p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                              One field per product attribute. Inferred values come from the description;
                              confirmed values are your own answers. Unknown values stay unknown until you
                              answer. Confirming a value updates this section immediately.
                            </p>
                          </div>
                          <Badge tone={questions.length > 0 ? 'saffron' : 'success'}>
                            {questions.length > 0
                              ? `${questions.length} open question${questions.length === 1 ? '' : 's'} (max 4)`
                              : 'No open questions'}
                          </Badge>
                        </div>
                        {attributeKeys.length > 0 ? (
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {attributeKeys.map((key) => {
                              const value = profile.attributes[key] ?? '';
                              const source = profile.attributeSources[key];
                              const question = questions.find((item) => item.attributeKey === key) ?? null;
                              const confirmed = source === 'user-confirmed' && value !== '';
                              const unresolvedQuestion = question !== null || !value || value === 'not-sure';
                              const options = question ? question.options : attributeOptions(key);
                              const fieldLabel = question?.question ?? attributeDefinition(key)?.label ?? key;
                              const fieldHelper =
                                question?.helper ??
                                'Review this inferred value. Confirm it, edit it or clear it if it is wrong.';
                              const selectId = `guidance-attribute-${key}`;
                              return (
                                <div key={key} className="rounded-xl border border-line/80 bg-surface-muted/40 p-3">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <label htmlFor={selectId} className="text-[11px] font-bold text-ink">
                                      {fieldLabel}
                                    </label>
                                    <span
                                      className={cn(
                                        'text-[10px] font-semibold',
                                        confirmed
                                          ? 'text-success'
                                          : unresolvedQuestion
                                            ? 'text-warn-strong'
                                            : 'text-ink-subtle',
                                      )}
                                    >
                                      {confirmed
                                        ? 'Confirmed by you'
                                        : unresolvedQuestion
                                          ? value === 'not-sure'
                                            ? 'Not sure — needs confirmation'
                                            : 'Unknown — needs your answer'
                                          : 'Inferred — confirm or edit'}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{fieldHelper}</p>
                                  <select
                                    id={selectId}
                                    value={value}
                                    onChange={(event) => handleAttributeChange(key, event.target.value)}
                                    className={cn(INPUT_CLASS, 'mt-2 h-10 text-xs')}
                                  >
                                    <option value="">Unknown / clear</option>
                                    {options.map((option) => (
                                      <option key={option.value} value={option.value}>
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                  {value ? (
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                      {!confirmed ? (
                                        <button
                                          type="button"
                                          onClick={() => handleAttributeChange(key, value)}
                                          className="rounded-lg border border-success-line bg-success-soft/60 px-2.5 py-1 text-[11px] font-semibold text-success transition hover:bg-success-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                                        >
                                          Confirm value
                                        </button>
                                      ) : null}
                                      <button
                                        type="button"
                                        onClick={() => handleAttributeChange(key, '')}
                                        className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-soft transition hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                                      >
                                        Clear
                                      </button>
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-ink-muted">
                            No product attributes are inferred yet. Add the product type or choose a value when a
                            question appears.
                          </p>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <div>
                    <label htmlFor="guidance-product-category" className="text-sm font-semibold text-ink">
                      Broad product category <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="guidance-product-category"
                      value={form.productCategory}
                      onChange={(event) => handleCategorySelect(event.target.value as ProductCategoryId)}
                      className={cn(INPUT_CLASS, 'mt-2')}
                    >
                      {PRODUCT_CATEGORY_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {selectedCategory ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                        {selectedCategory.helper}
                      </p>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-dashed border-line bg-surface-muted/70 p-3.5 text-xs leading-relaxed text-ink-muted">
                    <span className="font-semibold text-ink-soft">Your selection is always kept.</span> A suggested
                    category is only an option to confirm or override. The category helps find guidance and
                    catalogue records, while product terms and confirmed attributes drive retrieval relevance.
                  </div>
                </>
              ) : null}

              {step === 2 ? (
                <>
                  <div>
                    <label htmlFor="guidance-role" className="text-sm font-semibold text-ink">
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
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{selectedRole.helper}</p>
                    ) : null}
                  </div>

                  <div>
                    <label htmlFor="guidance-market" className="text-sm font-semibold text-ink">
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
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{selectedMarket.helper}</p>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-dashed border-line bg-surface-muted/70 p-3.5 text-xs leading-relaxed text-ink-muted">
                    <span className="font-semibold text-ink-soft">Limited role coverage.</span> The original
                    guides describe manufacturer routes, a limited overseas manufacturer route, and Hallmarking
                    information for jewellers and retailers. The wizard reports insufficient information instead
                    of guessing for other roles or markets.
                  </div>
                </>
              ) : null}

              {step === 3 ? (
                <>
                  <div>
                    <label htmlFor="guidance-status" className="text-sm font-semibold text-ink">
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
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{selectedStatus.helper}</p>
                    ) : null}
                  </div>

                  <fieldset>
                    <legend className="text-sm font-semibold text-ink">
                      What guidance do you need? <span className="text-rose-500">*</span>
                    </legend>
                    <p className="mt-0.5 text-xs text-ink-muted">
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
                                ? 'border-brand-soft-line bg-brand-soft/50'
                                : 'border-line bg-surface hover:border-line-strong',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleNeed(option.id)}
                              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong text-accent accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                            />
                            <span className="min-w-0">
                              <span className="block text-xs font-bold text-ink">{option.label}</span>
                              <span className="mt-0.5 block text-[11px] leading-snug text-ink-muted">
                                {option.helper}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {catalogueLoading ? (
                    <p className="flex items-center gap-2 text-xs text-ink-muted">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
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
                    <p className="text-xs text-ink-muted">
                      {standards.length} published catalogue records are available for product-aware retrieval.
                    </p>
                  )}
                </>
              ) : null}

              {stepError ? (
                <p role="alert" className="rounded-xl border border-danger-line bg-danger-soft/70 px-3.5 py-2.5 text-sm font-medium text-danger-strong">
                  {stepError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-4">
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
            <GuidanceResultWorkspace
              form={form}
              result={result}
              resultProfile={resultProfile}
              roadmap={roadmap}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              activeSessionId={activeSessionId}
              activeSessionUpdatedAt={activeSession ? formatSessionDate(activeSession.updated_at) : null}
              checklistProgress={checklistProgress}
              progressError={progressError}
              saveError={saveError}
              saveMessage={saveMessage}
              saving={saving}
              userId={userId}
              showSchemes={showSchemes}
              showStandards={showStandards}
              showSteps={showSteps}
              showDocuments={showDocuments}
              showLinks={showLinks}
              checkedCount={checkedCount}
              onSave={() => void handleSave()}
              onAskAi={handleAskAi}
              onEditProduct={handleEditProduct}
              onStartOver={handleStartOver}
              onToggleChecklist={handleToggleChecklist}
            />
          ) : null}
        </div>

        <aside className="space-y-6">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line-subtle px-5 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-ink">Saved guidance sessions</h2>
                <p className="mt-0.5 text-xs text-ink-muted">Private to your account. Reopen or delete them here.</p>
              </div>
              <Badge tone="neutral">{sessions.length}</Badge>
            </div>
            <div className="p-4">
              {sessionsLoading ? (
                <p className="flex items-center gap-2 px-1 py-3 text-xs text-ink-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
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
                <div className="rounded-xl border border-dashed border-line bg-surface-muted/70 p-4 text-xs leading-relaxed text-ink-muted">
                  No saved sessions yet. Generate guidance, then select{' '}
                  <span className="font-semibold text-ink-soft">Save guidance</span> to revisit it later and
                  track preparation progress.
                </div>
              ) : (
                <ul className="-my-1 divide-y divide-line-subtle">
                  {sessions.map((session) => {
                    const checklist = Array.isArray(session.result?.checklist)
                      ? session.result.checklist
                      : [];
                    const done = checklistProgressCount(checklist, session.checklist_progress);
                    const active = session.id === activeSessionId;
                    return (
                      <li key={session.id} className={cn('py-3', active && '-mx-2 rounded-xl bg-brand-soft/50 px-2')}>
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenSession(session)}
                            className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                            aria-label={`Open saved guidance for ${session.product_name}`}
                          >
                            <span className="block truncate text-sm font-semibold text-ink hover:text-accent">
                              {session.product_name}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-ink-subtle">
                              {labelForProductCategory(session.product_category)}
                            </span>
                            <span className="mt-1 block text-[11px] text-ink-muted">
                              Checklist {done}/{checklist.length} · {formatSessionDate(session.updated_at)}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSession(session.id)}
                            disabled={deletingId === session.id}
                            aria-label={`Delete saved guidance for ${session.product_name}`}
                            className="rounded-lg p-1.5 text-ink-subtle transition hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:opacity-50"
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
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-accent ring-1 ring-brand-soft-line">
              <BadgeCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-base font-bold text-ink">How this guidance works</h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                Product understanding suggests a category and attributes. You confirm or override them.
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                Product-aware retrieval ranks verified catalogue records across all published categories and
                excludes unrelated records.
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                Catalogue coverage: Construction &amp; Materials, Consumer Products, Electrical Equipment,
                Electronics &amp; IT, Food Products, Industrial Equipment, Jewellery and Safety Products. All
                eight published categories are searched; Safety Products and Industrial Equipment records are
                mapped to the Consumer products guidance area.
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                Product Certification (ISI mark), CRS, Hallmarking and limited FMCS guidance come from the
                original educational guides.
              </li>
            </ul>
            <a
              href="https://standards.bis.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              BIS Standards Portal <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </Card>
        </aside>
      </div>
    </div>
  );
}
