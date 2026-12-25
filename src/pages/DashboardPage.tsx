import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  BookOpen,
  Factory,
  GitCompareArrows,
  Landmark,
  LibraryBig,
  ListChecks,
  Loader2,
  MessagesSquare,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import originalGuides from '../../content/original-guides.json';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Button, buttonClasses } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { EmptyState } from '../components/ui/EmptyState';
import { Badge } from '../components/ui/Badge';
import { useAuth } from '../context/AuthContext';
import { useAppState } from '../context/AppStateContext';
import { usePublishedStandards } from '../hooks/usePublishedStandards';
import { formatVerifiedDate } from '../lib/standardsCatalogue';
import { formatRelativeTime } from '../lib/format';
import { cn } from '../lib/cn';
import { INDUSTRY_GUIDES } from '../lib/industryGuides';
import { checklistProgressCount, labelForProductCategory } from '../lib/certificationGuidance';
import { listGuidanceSessionsForUser, type GuidanceSessionRow } from '../lib/guidanceSessions';

interface QuickAction {
  to: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: 'brand' | 'saffron';
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    to: '/app/assistant',
    title: 'Ask the assistant',
    description: 'Ask from the original guides, indexed sources, and verified catalogue records.',
    icon: Sparkles,
    accent: 'brand',
  },
  {
    to: '/app/standards',
    title: 'Search standards',
    description: 'Search the limited verified catalogue by IS number, title, category, or keyword.',
    icon: Search,
    accent: 'brand',
  },
  {
    to: '/app/certification',
    title: 'Certification guidance',
    description: 'Generate potential routes, catalogue records, and a saved preparation checklist.',
    icon: BadgeCheck,
    accent: 'saffron',
  },
  {
    to: '/app/compare',
    title: 'Compare standards',
    description: 'View up to three catalogue records side by side using verified metadata.',
    icon: GitCompareArrows,
    accent: 'saffron',
  },
  {
    to: '/app/guides',
    title: 'Industry guides',
    description: `Explore ${INDUSTRY_GUIDES.length} industries with live catalogue records and potential routes.`,
    icon: Factory,
    accent: 'brand',
  },
  {
    to: '/app/services',
    title: 'BIS services',
    description: 'Open the official services directory with verified external links and BIS SmartAssist tools.',
    icon: Landmark,
    accent: 'saffron',
  },
];

const ACCENT_TILE = {
  brand: 'bg-brand-50 text-brand-600 ring-brand-100',
  saffron: 'bg-saffron-50 text-saffron-600 ring-saffron-200/70',
} as const;

function formatSessionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function DashboardPage() {
  const { user, profile } = useAuth();
  const {
    savedIds,
    conversations,
    conversationsLoading,
    conversationsError,
    refreshConversations,
    toggleSaved,
  } = useAppState();
  const { standards, loading: catalogueLoading, error: catalogueError } = usePublishedStandards();

  const [guidanceSessions, setGuidanceSessions] = useState<GuidanceSessionRow[]>([]);
  const [guidanceLoading, setGuidanceLoading] = useState(true);
  const [guidanceError, setGuidanceError] = useState<string | null>(null);
  const [guidanceTick, setGuidanceTick] = useState(0);

  const userId = user?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setGuidanceSessions([]);
      setGuidanceLoading(false);
      return;
    }
    setGuidanceLoading(true);
    setGuidanceError(null);
    void (async () => {
      const result = await listGuidanceSessionsForUser(userId);
      if (cancelled) return;
      if (result.ok) {
        setGuidanceSessions(result.data);
        setGuidanceError(null);
      } else {
        setGuidanceSessions([]);
        setGuidanceError(result.error);
      }
      setGuidanceLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, guidanceTick]);

  const savedStandards = savedIds
    .map((id) => standards.find((standard) => standard.id === id))
    .filter((standard): standard is NonNullable<typeof standard> => Boolean(standard));

  const checklistProgress = useMemo(
    () =>
      guidanceSessions.reduce(
        (total, session) => {
          const checklist = Array.isArray(session.result?.checklist) ? session.result.checklist : [];
          return {
            done: total.done + checklistProgressCount(checklist, session.checklist_progress),
            total: total.total + checklist.length,
          };
        },
        { done: 0, total: 0 },
      ),
    [guidanceSessions],
  );

  const originalGuideCount = Array.isArray(originalGuides.guides) ? originalGuides.guides.length : 0;
  const educationalGuideCount = originalGuideCount + INDUSTRY_GUIDES.length;
  const firstName = (profile?.fullName ?? '').trim().split(/\s+/)[0];

  const stats: { label: string; value: string | number; hint: string; icon: LucideIcon; accent: 'brand' | 'saffron' }[] = [
    {
      label: 'Published standards',
      value: catalogueLoading ? '…' : catalogueError ? '—' : standards.length,
      hint: catalogueError ? 'Catalogue could not load' : 'In the limited verified catalogue',
      icon: LibraryBig,
      accent: 'saffron',
    },
    {
      label: 'Educational guides',
      value: educationalGuideCount,
      hint: `${originalGuideCount} original guides + ${INDUSTRY_GUIDES.length} industry guides`,
      icon: BookOpen,
      accent: 'brand',
    },
    {
      label: 'Saved standards',
      value: savedStandards.length,
      hint: 'Saved in this browser',
      icon: Bookmark,
      accent: 'brand',
    },
    {
      label: 'AI conversations',
      value: conversationsLoading ? '…' : conversations.length,
      hint: conversationsError ? 'Chat history could not load' : 'Saved to your account',
      icon: MessagesSquare,
      accent: 'saffron',
    },
    {
      label: 'Saved guidance',
      value: guidanceLoading ? '…' : guidanceError ? '—' : guidanceSessions.length,
      hint: guidanceError ? 'Saved sessions could not load' : 'Private to your account',
      icon: ListChecks,
      accent: 'brand',
    },
    {
      label: 'Checklist progress',
      value: `${checklistProgress.done}/${checklistProgress.total}`,
      hint: 'Across saved guidance sessions',
      icon: BadgeCheck,
      accent: 'saffron',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description={
          firstName
            ? `Welcome back, ${firstName}. Your workspace for standards, certification guidance, and BIS services.`
            : 'Your workspace for standards, certification guidance, and BIS services.'
        }
        actions={
          <Link to="/app/assistant" className={buttonClasses('primary', 'md')}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask the assistant
          </Link>
        }
      />

      <Notice tone="info" title="Live data from your workspace">
        Counts on this dashboard come from the published standards catalogue, your account, and data saved in
        this browser. The standards catalogue is a limited verified subset, not the complete BIS database.
      </Notice>

      <section aria-label="Workspace overview">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {stats.map((stat) => (
            <Card key={stat.label} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-slate-500">{stat.label}</p>
                  <p className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900">
                    {stat.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{stat.hint}</p>
                </div>
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1',
                    ACCENT_TILE[stat.accent],
                  )}
                >
                  <stat.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="quick-actions-heading">
        <div className="mb-3">
          <h2 id="quick-actions-heading" className="font-display text-lg font-bold text-slate-900">
            Quick actions
          </h2>
          <p className="text-sm text-slate-500">Open a working module and pick up where you left off.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {QUICK_ACTIONS.map((action) => (
            <Link
              key={action.to}
              to={action.to}
              className="group flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-900/[0.03] transition duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20"
            >
              <span
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1',
                  ACCENT_TILE[action.accent],
                )}
              >
                <action.icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-slate-900 group-hover:text-brand-700">
                  {action.title}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{action.description}</span>
              </span>
              <ArrowRight
                className="mt-1 h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card className="flex flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                <MessagesSquare className="h-4 w-4 text-brand-600" aria-hidden="true" /> Recent AI conversations
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">Saved to your account. Only you can read them.</p>
            </div>
            <Link
              to="/app/assistant"
              className="shrink-0 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              Open assistant
            </Link>
          </div>
          <div className="flex-1 p-5">
            {conversationsLoading && conversations.length === 0 ? (
              <p className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
                Loading conversations…
              </p>
            ) : conversationsError && conversations.length === 0 ? (
              <Notice
                tone="danger"
                title="Chat history not loaded"
                action={
                  <Button variant="secondary" size="sm" onClick={refreshConversations}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
                  </Button>
                }
              >
                {conversationsError}
              </Notice>
            ) : conversations.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title="No AI conversations yet"
                description="Ask a question in the AI Assistant. Your saved conversations appear here."
                action={
                  <Link to="/app/assistant" className={buttonClasses('soft', 'sm')}>
                    Start a chat
                  </Link>
                }
                className="border-0 bg-slate-50/70"
              />
            ) : (
              <ul className="-my-1 divide-y divide-slate-100">
                {conversations.slice(0, 5).map((conversation) => (
                  <li key={conversation.id} className="flex items-start gap-3 py-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-slate-200/70">
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/app/assistant?conversation=${encodeURIComponent(conversation.id)}`}
                        className="block truncate rounded text-sm font-semibold text-slate-800 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                      >
                        {conversation.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {conversation.messages.length} message
                        {conversation.messages.length === 1 ? '' : 's'} · Updated{' '}
                        {formatRelativeTime(conversation.updatedAt)}
                      </p>
                    </div>
                    <Link
                      to={`/app/assistant?conversation=${encodeURIComponent(conversation.id)}`}
                      aria-label={`Open conversation: ${conversation.title}`}
                      className="mt-0.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="flex flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                <ListChecks className="h-4 w-4 text-brand-600" aria-hidden="true" /> Saved guidance sessions
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">Private to your account. Track checklist progress.</p>
            </div>
            <Link
              to="/app/certification"
              className="shrink-0 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              Open guidance
            </Link>
          </div>
          <div className="flex-1 p-5">
            {guidanceLoading ? (
              <p className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
                Loading saved guidance…
              </p>
            ) : guidanceError ? (
              <Notice
                tone="danger"
                title="Saved guidance not loaded"
                action={
                  <Button variant="secondary" size="sm" onClick={() => setGuidanceTick((value) => value + 1)}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
                  </Button>
                }
              >
                {guidanceError}
              </Notice>
            ) : guidanceSessions.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="No saved guidance yet"
                description="Generate guidance and select Save guidance to revisit it and track checklist progress."
                action={
                  <Link to="/app/certification" className={buttonClasses('soft', 'sm')}>
                    Open certification guidance
                  </Link>
                }
                className="border-0 bg-slate-50/70"
              />
            ) : (
              <>
                <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-slate-700">Checklist progress across saved sessions</span>
                    <span className="font-bold text-brand-700">
                      {checklistProgress.done}/{checklistProgress.total}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all"
                      style={{
                        width: `${
                          checklistProgress.total > 0
                            ? Math.round((checklistProgress.done / checklistProgress.total) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
                <ul className="-my-1 divide-y divide-slate-100">
                  {guidanceSessions.slice(0, 5).map((session) => {
                    const checklist = Array.isArray(session.result?.checklist) ? session.result.checklist : [];
                    const done = checklistProgressCount(checklist, session.checklist_progress);
                    return (
                      <li key={session.id} className="flex items-start gap-3 py-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-saffron-50 text-saffron-600 ring-1 ring-saffron-200/70">
                          <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/app/certification?session=${encodeURIComponent(session.id)}`}
                            className="block truncate rounded text-sm font-semibold text-slate-800 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          >
                            {session.product_name || 'Unnamed product'}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <Badge tone="neutral" className="font-medium">
                              {labelForProductCategory(session.product_category)}
                            </Badge>
                            <span className="text-xs text-slate-500">
                              Checklist {done}/{checklist.length}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Saved session · {formatSessionDate(session.updated_at)}
                          </p>
                        </div>
                        <Link
                          to={`/app/certification?session=${encodeURIComponent(session.id)}`}
                          aria-label={`Open saved guidance for ${session.product_name || 'product'}`}
                          className="mt-0.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                        >
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </Card>
      </div>

      <Card className="flex flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
              <Bookmark className="h-4 w-4 text-brand-600" aria-hidden="true" /> Saved standards
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">Catalogue records saved in this browser.</p>
          </div>
          <Link
            to="/app/standards"
            className="shrink-0 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
          >
            Browse all
          </Link>
        </div>
        <div className="flex-1 p-5">
          {catalogueLoading ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
              Loading saved standards…
            </p>
          ) : catalogueError ? (
            <Notice tone="danger" title="Saved standards could not be checked">
              {catalogueError}
            </Notice>
          ) : savedStandards.length === 0 ? (
            <EmptyState
              icon={Bookmark}
              title="Nothing saved yet"
              description="Tap Save on any catalogue record to keep it here for quick access in this browser."
              action={
                <Link to="/app/standards" className={buttonClasses('soft', 'sm')}>
                  Find standards
                </Link>
              }
              className="border-0 bg-slate-50/70"
            />
          ) : (
            <ul className="-my-1 divide-y divide-slate-100">
              {savedStandards.map((standard) => (
                <li key={standard.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-700">
                        {standard.is_number}
                      </span>
                      <Badge tone="neutral" className="font-medium">
                        {formatVerifiedDate(standard.last_verified_at)}
                      </Badge>
                    </div>
                    <Link
                      to={`/app/standards/${standard.id}`}
                      className="mt-1 block rounded text-sm font-semibold text-slate-800 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                    >
                      {standard.title}
                    </Link>
                    <p className="text-xs text-slate-400">
                      {standard.category} · {standard.publication_year}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleSaved(standard.id)}
                    aria-label={`Remove ${standard.is_number} from saved standards`}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
