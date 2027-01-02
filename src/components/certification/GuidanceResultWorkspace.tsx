import { Link } from 'react-router-dom';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { formatVerifiedDate, STANDARD_STATUS_LABELS } from '../../lib/standardsCatalogue';
import {
  labelForCertificationStatus,
  labelForEntityRole,
  labelForIntendedMarket,
  labelForProductCategory,
  type GuidanceInput,
  type GuidanceResult,
} from '../../lib/certificationGuidance';
import { attributeDefinition, attributeLabel, type AttributeKey, type ProductProfile } from '../../lib/icge/productProfile.ts';
import { roadmapWithProgress, stageCompletionLabel, type RoadmapWithProgress } from '../../lib/icge/roadmap.ts';
import { GUIDANCE_EXPLAIN_QUESTION } from '../../lib/guidanceBridge';
import { cn } from '../../lib/cn';

export type GuidanceResultTab = 'overview' | 'routes' | 'standards' | 'roadmap' | 'references';

const RESULT_TAB_LABELS: Record<GuidanceResultTab, string> = {
  overview: 'Overview',
  routes: 'Certification routes',
  standards: 'Relevant standards',
  roadmap: 'Preparation roadmap',
  references: 'Official references and limitations',
};

const CONFIDENCE_LABELS: Record<ProductProfile['confidence'], string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

function routeTone(evidenceClass: string | undefined): 'success' | 'saffron' | 'outline' {
  if (evidenceClass === 'evidence-supported') return 'success';
  if (evidenceClass === 'conditional') return 'saffron';
  return 'outline';
}

function completionTone(completion: string): 'success' | 'saffron' | 'neutral' {
  if (completion === 'complete') return 'success';
  if (completion === 'in-progress') return 'saffron';
  return 'neutral';
}

function relevanceTone(relevance: string | undefined): 'success' | 'saffron' | 'outline' {
  if (relevance === 'strong') return 'success';
  if (relevance === 'conditional') return 'saffron';
  return 'outline';
}

function ProfileAttributesView({ profile }: { profile: ProductProfile }) {
  const keys = Object.keys(profile.attributes) as AttributeKey[];
  if (keys.length === 0) {
    return <p className="text-xs text-ink-muted">No product attributes are known yet.</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {keys.map((key) => {
        const value = profile.attributes[key];
        if (!value) return null;
        const confirmed = profile.attributeSources[key] === 'user-confirmed';
        return (
          <li
            key={key}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px]',
              confirmed ? 'border-success-line bg-success-soft/50 text-success' : 'border-line bg-surface text-ink-soft',
            )}
          >
            <span className="font-semibold">{attributeDefinition(key)?.label ?? key}:</span>
            <span>{attributeLabel(key, value)}</span>
            <span className="text-[10px] text-ink-subtle">{confirmed ? 'Confirmed' : 'Inferred'}</span>
          </li>
        );
      })}
    </ul>
  );
}

export interface GuidanceResultWorkspaceProps {
  form: GuidanceInput;
  result: GuidanceResult;
  resultProfile: ProductProfile | null;
  roadmap: RoadmapWithProgress | null;
  activeTab: GuidanceResultTab;
  onTabChange: (tab: GuidanceResultTab) => void;
  activeSessionId: string | null;
  activeSessionUpdatedAt: string | null;
  checklistProgress: Record<string, boolean>;
  progressError: string | null;
  saveError: string | null;
  saveMessage: string | null;
  saving: boolean;
  userId: string | null;
  showSchemes: boolean;
  showStandards: boolean;
  showSteps: boolean;
  showDocuments: boolean;
  showLinks: boolean;
  checkedCount: number;
  onSave: () => void;
  onAskAi: (question: string, selectedStandardId?: string | null) => void;
  onEditProduct: () => void;
  onStartOver: () => void;
  onToggleChecklist: (itemId: string) => void;
}

export function GuidanceResultWorkspace({
  form,
  result,
  resultProfile,
  roadmap,
  activeTab,
  onTabChange,
  activeSessionId,
  activeSessionUpdatedAt,
  checklistProgress,
  progressError,
  saveError,
  saveMessage,
  saving,
  userId,
  showSchemes,
  showStandards,
  showSteps,
  showDocuments,
  showLinks,
  checkedCount,
  onSave,
  onAskAi,
  onEditProduct,
  onStartOver,
  onToggleChecklist,
}: GuidanceResultWorkspaceProps) {
  const tabs: GuidanceResultTab[] = [
    'overview',
    ...(showSchemes ? (['routes'] as const) : []),
    ...(showStandards ? (['standards'] as const) : []),
    ...(showDocuments || showSteps ? (['roadmap'] as const) : []),
    ...(showLinks ? (['references'] as const) : []),
  ];
  const currentTab: GuidanceResultTab = tabs.includes(activeTab) ? activeTab : 'overview';
  const localRoadmap = result.roadmap ? roadmapWithProgress(result.roadmap, checklistProgress) : null;
  const activeRoadmap = roadmap ?? localRoadmap;
  const routeCount = result.schemes.length;
  const specificRouteCount = result.schemes.filter(
    (item) => item.evidenceClass !== 'general-reference',
  ).length;
  const completedTasks = activeRoadmap?.completedTasks ?? 0;
  const totalTasks = activeRoadmap?.totalTasks ?? 0;
  const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const openProfileDetails = (resultProfile?.missingInformation ?? []).map(
    (key) => attributeDefinition(key)?.label ?? key,
  );
  const firstOpenTask =
    activeRoadmap?.stages.flatMap((stage) => stage.tasks).find((task) => !checklistProgress[task.id]) ?? null;
  const nextStandard = result.standards[0] ?? null;

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    const nextTab = tabs[nextIndex];
    onTabChange(nextTab);
    document.getElementById(`guidance-tab-${nextTab}`)?.focus();
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm shadow-black/[0.03]">
      <div className="border-b border-line-subtle bg-gradient-to-br from-surface via-surface to-brand-soft/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent">Guidance workspace</p>
            <h2 className="mt-1 font-display text-lg font-extrabold tracking-tight text-ink sm:text-xl">
              {form.productName.trim() || 'Product'}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{labelForProductCategory(form.productCategory)}</Badge>
              <Badge tone="neutral">{labelForEntityRole(form.entityRole)}</Badge>
              <Badge tone="neutral">{labelForIntendedMarket(form.intendedMarket)}</Badge>
              <Badge tone="neutral">{labelForCertificationStatus(form.certificationStatus)}</Badge>
              <Badge tone={result.sufficient ? 'success' : 'saffron'}>
                {result.sufficient ? 'Routes to verify' : routeCount === 0 ? 'No route established' : 'General references only'}
              </Badge>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeSessionId ? (
              <Badge tone="success" className="h-9 px-3 text-xs">
                <Check className="h-3.5 w-3.5" aria-hidden="true" /> Saved
                {activeSessionUpdatedAt ? ` · ${activeSessionUpdatedAt}` : ''}
              </Badge>
            ) : (
              <Button onClick={onSave} disabled={saving || !userId}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                Save guidance
              </Button>
            )}
            <Button variant="soft" onClick={() => onAskAi(GUIDANCE_EXPLAIN_QUESTION)}>
              <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask AI
            </Button>
            <Button variant="secondary" size="sm" onClick={onEditProduct}>
              Edit product details
            </Button>
            <Button variant="secondary" size="sm" onClick={onStartOver}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Start over
            </Button>
          </div>
        </div>

        <p className="mt-3 max-w-4xl text-sm leading-relaxed text-ink-soft">{result.summary}</p>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-subtle">Routes</p>
            <p className="mt-0.5 text-sm font-bold text-ink">
              {routeCount === 0
                ? 'None established'
                : `${specificRouteCount} to investigate · ${routeCount - specificRouteCount} general`}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-subtle">Matched standards</p>
            <p className="mt-0.5 text-sm font-bold text-ink">
              {result.standards.length === 0
                ? 'No catalogue record'
                : `${result.standards.length} record${result.standards.length === 1 ? '' : 's'} to review`}
            </p>
            {nextStandard ? (
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">{nextStandard.standard.is_number}</p>
            ) : null}
          </div>
          <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-subtle">Preparation progress</p>
            <p className="mt-0.5 text-sm font-bold text-ink">
              {totalTasks > 0 ? `${completedTasks} of ${totalTasks} tasks checked` : 'No roadmap yet'}
            </p>
            {totalTasks > 0 ? (
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-inset" aria-hidden="true">
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${progressPercent}%` }} />
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-warn-line/70 bg-warn-soft/40 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-warn-strong">
            Unresolved regulatory questions to confirm with BIS
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-soft">
            {result.confirmationItems.map((line) => (
              <li key={line}>{line}</li>
            ))}
            {openProfileDetails.length > 0 ? (
              <li>Unresolved product details: {openProfileDetails.join(', ')}.</li>
            ) : null}
          </ul>
        </div>

        {!result.sufficient ? (
          <Notice tone="sample" title="What is not established yet" className="mt-3">
            <ul className="list-disc space-y-1 pl-4">
              {result.insufficientReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
      </div>

      <div
        role="tablist"
        aria-label="Guidance result sections"
        className="scrollbar-thin flex gap-1 overflow-x-auto border-b border-line-subtle bg-surface px-2 pt-2 sm:px-4"
      >
        {tabs.map((tab, index) => {
          const selected = tab === currentTab;
          return (
            <button
              key={tab}
              id={`guidance-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`guidance-panel-${tab}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTabChange(tab)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={cn(
                'shrink-0 rounded-t-lg border-b-2 px-2 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                selected
                  ? 'border-brand-600 text-accent'
                  : 'border-transparent text-ink-muted hover:text-ink-soft',
              )}
            >
              {RESULT_TAB_LABELS[tab]}
            </button>
          );
        })}
      </div>

      <div className="p-4 sm:p-5">
        {currentTab === 'overview' ? (
          <div
            id="guidance-panel-overview"
            role="tabpanel"
            aria-labelledby="guidance-tab-overview"
            className="space-y-4"
          >
            {resultProfile ? (
              <section>
                <h3 className="font-display text-sm font-bold text-ink">Product summary</h3>
                <div className="mt-2 rounded-xl border border-line bg-surface p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {resultProfile.normalizedName || form.productName}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {resultProfile.productType || 'Product type not classified'}
                        {resultProfile.subtype ? ` · ${resultProfile.subtype}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">Confidence: {CONFIDENCE_LABELS[resultProfile.confidence]}</Badge>
                      <Badge tone={resultProfile.source === 'ai' ? 'brand' : 'outline'}>
                        {resultProfile.source === 'ai' ? 'AI-assisted' : 'Built-in'}
                      </Badge>
                    </div>
                  </div>
                  <div className="mt-2.5">
                    <ProfileAttributesView profile={resultProfile} />
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                    Suggested category: {labelForProductCategory(resultProfile.suggestedCategory)}. Selected
                    category: {labelForProductCategory(form.productCategory)}
                    {resultProfile.suggestedCategory !== form.productCategory
                      ? '. Your selection is kept; the suggestion is only an option to review.'
                      : '.'}
                  </p>
                </div>
              </section>
            ) : null}

            <div className="grid gap-3 md:grid-cols-2">
              <section className="rounded-xl border border-line bg-surface p-3.5">
                <div className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-ink">Certification routes</h3>
                </div>
                {result.schemes.length === 0 ? (
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    No route is established from the available verified evidence. Check the official BIS
                    website before you prepare an application.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {result.schemes.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-ink">{item.shortName}</span>
                        <Badge tone={routeTone(item.evidenceClass)}>
                          {item.evidenceLabel ?? 'Route to verify'}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
                {showSchemes ? (
                  <button
                    type="button"
                    onClick={() => onTabChange('routes')}
                    className="mt-3 inline-flex items-center gap-1 rounded text-xs font-semibold text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    Open routes <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </section>

              <section className="rounded-xl border border-line bg-surface p-3.5">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-ink">Relevant standards</h3>
                </div>
                {result.standards.length === 0 ? (
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    No published catalogue record matched this product with enough relevance. The limited
                    catalogue is not the complete BIS database.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {result.standards.slice(0, 3).map((item) => (
                      <li key={item.standard.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-[11px] font-bold text-accent">{item.standard.is_number}</span>
                        <Badge tone={relevanceTone(item.relevance)}>
                          {item.relevanceLabel ?? 'Record to review'}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
                {showStandards ? (
                  <button
                    type="button"
                    onClick={() => onTabChange('standards')}
                    className="mt-3 inline-flex items-center gap-1 rounded text-xs font-semibold text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    Open standards <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </section>
            </div>

            {activeRoadmap ? (
              <section className="rounded-xl border border-line bg-surface p-3.5">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-ink">Next preparation task</h3>
                </div>
                {firstOpenTask ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                    <span className="font-semibold text-ink">{firstOpenTask.label}.</span> {firstOpenTask.detail}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                    All preparation tasks are ticked. Completion shows your preparation progress, not official
                    certification approval.
                  </p>
                )}
                {showDocuments || showSteps ? (
                  <button
                    type="button"
                    onClick={() => onTabChange('roadmap')}
                    className="mt-2.5 inline-flex items-center gap-1 rounded text-xs font-semibold text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    Open preparation roadmap <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}

        {currentTab === 'routes' ? (
          <div
            id="guidance-panel-routes"
            role="tabpanel"
            aria-labelledby="guidance-tab-routes"
            className="space-y-3"
          >
            <p className="text-xs leading-relaxed text-ink-muted">
              Evidence-supported routes match your confirmed product details and approved guide evidence.
              Conditional routes need specific information confirmed. General references are shown for
              transparency only; their product-specific applicability is not established. None of these is a
              decision that a scheme applies or is mandatory.
            </p>
            {result.schemes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface-muted/70 p-4 text-sm text-ink-muted">
                No certification route is established from the available verified evidence for this product.
                Check the official BIS website or ask the AI Assistant for general information.
              </p>
            ) : (
              <ul className="space-y-3">
                {result.schemes.map((item) => (
                  <li key={item.id} className="rounded-xl border border-line bg-surface p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-ink">{item.name}</h4>
                      <Badge tone={routeTone(item.evidenceClass)}>
                        {item.evidenceLabel ?? 'Route to verify'}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{item.why}</p>
                    <p className="mt-2 text-xs text-ink-subtle">
                      Evidence: {item.guideTitle} (BIS SmartAssist original guide){' '}
                      <a
                        href={item.guideReferenceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-accent hover:text-accent-strong"
                      >
                        Official BIS reference <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </p>
                    {item.verificationActions && item.verificationActions.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-semibold">
                        {item.verificationActions.map((action) => (
                          <a
                            key={action.url}
                            href={action.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            {action.label} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {currentTab === 'standards' ? (
          <div
            id="guidance-panel-standards"
            role="tabpanel"
            aria-labelledby="guidance-tab-standards"
            className="space-y-3"
          >
            {(result.catalogueLimitations?.length ?? 0) > 0 ? (
              <div className="rounded-xl border border-warn-line/70 bg-warn-soft/40 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-warn-strong">
                  Catalogue notes for this product
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-soft">
                  {(result.catalogueLimitations ?? []).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {result.standards.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-surface-muted/70 p-4 text-sm text-ink-muted">
                <p>
                  No published catalogue record matched this product with enough relevance. The limited
                  catalogue is not the complete BIS database, so relevant standards may still exist outside
                  this catalogue.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-semibold">
                  <a
                    href="https://standards.bis.gov.in/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    BIS Standards Portal <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <Link
                    to="/app/standards"
                    className="inline-flex items-center gap-1.5 rounded text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    Search the limited catalogue <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-ink-muted">{result.standardsNotice}</p>
                <ul className="space-y-3">
                  {result.standards.map((item) => {
                    const { standard, reason } = item;
                    return (
                      <li key={standard.id} className="rounded-xl border border-line bg-surface p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-brand-600 px-2 py-1 font-mono text-[11px] font-bold text-white">
                            {standard.is_number}
                          </span>
                          <Badge tone="outline">{standard.publication_year}</Badge>
                          <Badge tone={standard.standard_status === 'published' ? 'success' : 'saffron'}>
                            {STANDARD_STATUS_LABELS[standard.standard_status]}
                          </Badge>
                          <Badge tone={relevanceTone(item.relevance)}>
                            {item.relevanceLabel ?? 'Record to review'}
                          </Badge>
                        </div>
                        <h4 className="mt-2 font-display text-sm font-bold text-ink">{standard.title}</h4>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{standard.description}</p>
                        <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-relaxed text-ink-muted">
                          {reason}
                        </p>
                        {item.matchingAttributes && item.matchingAttributes.length > 0 ? (
                          <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                            <span className="font-semibold text-ink-soft">Matching attributes:</span>{' '}
                            {item.matchingAttributes.join('; ')}
                          </p>
                        ) : null}
                        {item.limitations && item.limitations.length > 0 ? (
                          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-ink-muted">
                            {item.limitations.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        ) : null}
                        <p className="mt-2 text-[11px] text-ink-subtle">
                          Last verified: {formatVerifiedDate(standard.last_verified_at)}. Lifecycle status is the
                          status recorded on the BIS portal; catalogue visibility and relevance labels are
                          separate from mandatory applicability.
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold">
                          <Link
                            to={`/app/standards/${standard.id}`}
                            className="rounded text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            View details
                          </Link>
                          <a
                            href={standard.official_reference_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            Official BIS page <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              onAskAi(
                                `Explain ${standard.is_number} (${standard.title}) and why it was recommended for my product. Do not invent technical requirements.`,
                                standard.id,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            <Sparkles className="h-3 w-3" aria-hidden="true" /> Ask AI
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        ) : null}

        {currentTab === 'roadmap' ? (
          <div
            id="guidance-panel-roadmap"
            role="tabpanel"
            aria-labelledby="guidance-tab-roadmap"
            className="space-y-4"
          >
            {activeRoadmap ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink-soft">
                    {activeRoadmap.completedTasks} of {activeRoadmap.totalTasks} preparation tasks checked
                  </p>
                  <span className="text-[11px] text-ink-subtle">
                    {activeSessionId
                      ? 'Progress saves to your account.'
                      : 'Save the session to keep progress across visits.'}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-inset" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-brand-600 transition-[width]"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="space-y-4">
                  {activeRoadmap.stages.map((stage) => (
                    <div key={stage.id} className="rounded-xl border border-line bg-surface p-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-display text-sm font-bold text-ink">{stage.title}</h4>
                          <p className="mt-1 text-xs leading-relaxed text-ink-muted">{stage.explanation}</p>
                        </div>
                        <Badge tone={completionTone(stage.completion)}>
                          {stageCompletionLabel(stage.completion)}
                        </Badge>
                      </div>
                      <ul className="mt-3 space-y-2">
                        {stage.tasks.map((task) => {
                          const checked = Boolean(checklistProgress[task.id]);
                          return (
                            <li key={task.id}>
                              <label
                                className={cn(
                                  'flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition',
                                  checked
                                    ? 'border-success-line bg-success-soft/50'
                                    : 'border-line bg-surface hover:border-line-strong',
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => onToggleChecklist(task.id)}
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong text-accent accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                                />
                                <span className="min-w-0">
                                  <span
                                    className={cn(
                                      'block text-xs font-semibold',
                                      checked ? 'text-success' : 'text-ink',
                                    )}
                                  >
                                    {task.label}
                                  </span>
                                  <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-muted">
                                    {task.detail}
                                  </span>
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                      {stage.guidanceSteps && stage.guidanceSteps.length > 0 ? (
                        <div className="mt-3 rounded-lg bg-surface-muted px-3 py-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-subtle">
                            General guide steps for this stage
                          </p>
                          <ol className="mt-1.5 space-y-2">
                            {stage.guidanceSteps.map((step) => (
                              <li key={step.id} className="text-[11px] leading-relaxed text-ink-muted">
                                <span className="font-semibold text-ink-soft">
                                  {step.schemeName}: {step.title}.
                                </span>{' '}
                                {step.detail}{' '}
                                <span className="text-ink-subtle">Source: {step.sourceGuide}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
                {progressError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {progressError}
                  </p>
                ) : null}
                <p className="text-[11px] leading-relaxed text-ink-muted">{activeRoadmap.progressNote}</p>
              </>
            ) : result.checklist.length > 0 ? (
              <>
                <p className="text-xs text-ink-muted">
                  This saved session uses the earlier checklist format. {checkedCount} of{' '}
                  {result.checklist.length} items checked.
                </p>
                <ul className="space-y-2.5">
                  {result.checklist.map((item) => {
                    const checked = Boolean(checklistProgress[item.id]);
                    return (
                      <li key={item.id}>
                        <label
                          className={cn(
                            'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition',
                            checked
                              ? 'border-success-line bg-success-soft/50'
                              : 'border-line bg-surface hover:border-line-strong',
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleChecklist(item.id)}
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong text-accent accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          />
                          <span className="min-w-0">
                            <span className={cn('block text-sm font-semibold', checked ? 'text-success' : 'text-ink')}>
                              {item.label}
                            </span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                              {item.detail}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {progressError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {progressError}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="rounded-xl border border-dashed border-line bg-surface-muted/70 p-4 text-sm text-ink-muted">
                No preparation roadmap is available because no supported route was established for this
                product. Check the official BIS website before you prepare an application.
              </p>
            )}
          </div>
        ) : null}

        {currentTab === 'references' ? (
          <div
            id="guidance-panel-references"
            role="tabpanel"
            aria-labelledby="guidance-tab-references"
            className="space-y-4"
          >
            <section>
              <h3 className="font-display text-sm font-bold text-ink">Official BIS portals and links</h3>
              <p className="mt-1 text-xs text-ink-muted">
                Use these official pages to check current requirements, product lists, forms, fees and contact
                details.
              </p>
              <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                {result.links.map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-full items-start gap-2.5 rounded-xl border border-line bg-surface p-3 transition hover:border-brand-soft-line hover:bg-brand-soft/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                    >
                      <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-ink">{link.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-ink-muted">{link.note}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>

            {result.guideReferences.length > 0 ? (
              <section className="rounded-xl border border-dashed border-line bg-surface-muted/70 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-subtle">
                  BIS SmartAssist original guides used
                </p>
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                  {result.guideReferences.map((guide) => (
                    <li key={guide.slug}>
                      <a
                        href={guide.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded font-semibold text-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                      >
                        {guide.title} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="rounded-xl border border-warn-line/70 bg-warn-soft/50 p-3.5">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-warn-strong" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-warn-strong">
                  Important limitations
                </h3>
              </div>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-ink-soft">
                {result.limitations.map((line) => (
                  <li key={line} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-400" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : null}

        <div className="mt-4 space-y-2.5 border-t border-line-subtle pt-3.5">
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
          {!userId ? <p className="text-xs text-ink-muted">Sign in to save guidance sessions.</p> : null}
        </div>
      </div>
    </div>
  );
}
