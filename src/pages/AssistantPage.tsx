import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Globe2,
  History,
  Info,
  Loader2,
  Menu,
  PanelLeft,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react';
import { HistoryPanel } from '../components/assistant/HistoryPanel';
import { ChatMessageItem } from '../components/assistant/ChatMessageItem';
import { SourcesPanel } from '../components/assistant/SourcesPanel';
import { Notice } from '../components/ui/Notice';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { SUGGESTED_PROMPTS } from '../data/assistant';
import { LANGUAGES } from '../data/languages';
import { useAppState } from '../context/AppStateContext';
import { APP_NAME, INDEPENDENCE_DISCLAIMER } from '../lib/brand';
import {
  GUIDANCE_CONTEXT_PROMPTS,
  clearConversationGuidanceContext,
  readConversationGuidanceContext,
  readGuidanceAssistantEnvelope,
  storeConversationGuidanceContext,
  type GuidanceAssistantEnvelope,
} from '../lib/guidanceBridge';
import type { ChatMessage, Citation } from '../types';

export function AssistantPage() {
  const {
    conversations,
    conversationsLoading,
    conversationsError,
    activeConversationId,
    setActiveConversationId,
    sending,
    sendError,
    clearSendError,
    refreshConversations,
    sendMessage,
    updateConversationLanguage,
    deleteConversation,
    preferences,
    setLanguage,
  } = useAppState();

  const outletContext = useOutletContext<{ onOpenNav?: () => void; navOpen?: boolean } | null>();

  const [searchParams] = useSearchParams();
  const location = useLocation();
  const standardId = searchParams.get('standardId');
  const conversationParam = searchParams.get('conversation');
  const guidanceParam = searchParams.get('guidance');
  const [guidanceContext, setGuidanceContext] = useState<GuidanceAssistantEnvelope | null>(null);
  const [input, setInput] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [sourcesCitations, setSourcesCitations] = useState<Citation[] | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const prefilledRef = useRef(false);
  const conversationFromQueryRef = useRef(false);

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const languageCode = activeConversation?.language ?? preferences.language;
  const messageCount = activeConversation?.messages.length ?? 0;
  const hasMessages = Boolean(activeConversation && messageCount > 0);
  const hasContent = hasMessages || pendingQuestion !== null || sending;

  // Load the guidance context from router state or session storage. The server
  // validates the context and verifies saved-session ownership again.
  useEffect(() => {
    const stateRecord = location.state as { guidanceContext?: GuidanceAssistantEnvelope } | null;
    const fromState = stateRecord?.guidanceContext ?? null;
    const loaded = fromState ?? readGuidanceAssistantEnvelope(guidanceParam);
    if (loaded) setGuidanceContext(loaded);
  }, [guidanceParam, location.state]);

  // Pre-fill the composer when another page links here with a draft question.
  useEffect(() => {
    if (prefilledRef.current) return;
 const draft = searchParams.get('q');
    if (draft) {
      prefilledRef.current = true;
      setInput(draft);
    }
  }, [searchParams]);

  // Restore the saved guidance context when a conversation is reopened in this browser session.
  useEffect(() => {
    if (!activeConversationId || guidanceContext) return;
    const stored = readConversationGuidanceContext(activeConversationId);
    if (stored) setGuidanceContext(stored);
  }, [activeConversationId, guidanceContext]);

  // Open a saved conversation when the dashboard or another page links to it.
  useEffect(() => {
    if (conversationFromQueryRef.current || conversationsLoading || !conversationParam) return;
    if (!conversations.some((conversation) => conversation.id === conversationParam)) return;
    conversationFromQueryRef.current = true;
    setActiveConversationId(conversationParam);
    setHistoryDrawerOpen(false);
  }, [conversationParam, conversations, conversationsLoading, setActiveConversationId]);

  // Auto-grow the composer up to a fixed maximum height.
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const maxHeight = 200;
 textarea.style.height = 'auto';
 textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
 textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [input]);

  // Smoothly scroll to new messages.
  useEffect(() => {
    if (!hasContent) return;
    const frame = requestAnimationFrame(() => {
 bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeConversationId, hasContent, messageCount, pendingQuestion, sending]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
 if (event.key === 'Escape') {
        setSourcesCitations(null);
        setHistoryDrawerOpen(false);
      }
    }
 window.addEventListener('keydown', onKeyDown);
 return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleViewSources = useCallback((citations: Citation[]) => {
    setSourcesCitations(citations);
  }, []);

  async function submitCurrentInput() {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    setPendingQuestion(text);
    const activeGuidance = guidanceContext;
    let sent: { ok: boolean; conversationId: string | null } = { ok: false, conversationId: null };
    try {
      sent = await sendMessage(activeConversationId, text, standardId, activeGuidance?.request ?? null);
    } finally {
      setPendingQuestion(null);
    }
    if (!sent.ok) {
      setInput((current) => (current.trim() ? current : text));
    } else if (activeGuidance && sent.conversationId) {
      // Keep the same guidance context for follow-up messages in this conversation.
      storeConversationGuidanceContext(sent.conversationId, activeGuidance);
    }
    textareaRef.current?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCurrentInput();
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
 if (event.key === 'Enter' && !event.shiftKey) {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      void submitCurrentInput();
    }
  }

  function handleNewChat() {
    if (sending) return;
    setActiveConversationId(null);
    setGuidanceContext(null);
    setInput('');
    setHistoryDrawerOpen(false);
    setSourcesCitations(null);
    clearSendError();
    textareaRef.current?.focus();
  }

  function handleClearGuidanceContext() {
    if (activeConversationId) clearConversationGuidanceContext(activeConversationId);
    setGuidanceContext(null);
  }

  function handleSelectConversation(id: string) {
    setActiveConversationId(id);
    setGuidanceContext(readConversationGuidanceContext(id));
    setHistoryDrawerOpen(false);
    setSourcesCitations(null);
    clearSendError();
  }

  function handleLanguageChange(code: string) {
    setLanguage(code);
    if (activeConversation) updateConversationLanguage(activeConversation.id, code);
  }

  function handleSuggestion(prompt: string) {
    setInput(prompt);
    textareaRef.current?.focus();
  }

  const pendingUserMessage: ChatMessage | null = pendingQuestion
    ? {
 id: 'pending-user',
 role: 'user',
        content: pendingQuestion,
        createdAt: new Date().toISOString(),
      }
    : null;

  return (
 <div className="flex h-full min-h-0 w-full bg-surface text-ink ">
      {!historyCollapsed ? (
 <aside className="hidden w-[272px] shrink-0 flex-col border-r border-line/70 bg-surface-muted/80 lg:flex ">
          <HistoryPanel
            conversations={conversations}
            activeId={activeConversationId}
            onSelect={handleSelectConversation}
            onNewChat={handleNewChat}
            onDelete={deleteConversation}
            loading={conversationsLoading}
            onCollapse={() => setHistoryCollapsed(true)}
          />
        </aside>
      ) : null}

 <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Chat">
 <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line-subtle bg-surface/90 px-2 backdrop-blur sm:gap-2 sm:px-4 ">
                    <button
            type="button"
            onClick={() => outletContext?.onOpenNav?.()}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-inset hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:hidden"
            aria-label="Open main navigation"
            aria-haspopup="dialog"
            aria-expanded={outletContext?.navOpen ?? false}
            aria-controls="app-mobile-navigation-drawer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          {historyCollapsed ? (
            <button
 type="button"
              onClick={() => setHistoryCollapsed(false)}
               className="hidden h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-inset hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:inline-flex"
 aria-label="Show chat history"
 title="Show chat history"
            >
 <PanelLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}

                    <button
            type="button"
            onClick={() => setHistoryDrawerOpen(true)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-inset hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:hidden"
            aria-label="Open conversation history"
            aria-haspopup="dialog"
            aria-expanded={historyDrawerOpen}
            aria-controls="assistant-history-drawer"
          >
            <History className="h-5 w-5" aria-hidden="true" />
          </button>

 <div className="min-w-0 flex-1">
 <p className="truncate text-sm font-semibold text-ink ">
 {activeConversation ? activeConversation.title : 'New chat'}
            </p>
 <p className="hidden truncate text-[11px] text-ink-subtle sm:block ">
              {hasMessages
 ? `${messageCount} messages · saved to your account`
                : conversationsLoading
 ? 'Loading conversations…'
 : 'Ask about Indian Standards'}
            </p>
          </div>

          <span
 title="RAG backend connected"
 className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-success-line bg-success-soft px-2 py-1 text-[11px] font-semibold text-success "
          >
 <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
 <span className="hidden xl:inline">Connected</span>
 <span className="sr-only xl:hidden">RAG backend connected</span>
          </span>

 <label htmlFor="chat-language" className="sr-only">
            Answer language
          </label>
 <div className="relative shrink-0">
            <Globe2
 className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
 aria-hidden="true"
            />
            <select
 id="chat-language"
              value={languageCode}
              onChange={(event) => handleLanguageChange(event.target.value)}
               className="h-11 max-w-[112px] appearance-none truncate rounded-xl border border-line bg-surface pl-8 pr-7 text-xs font-semibold text-ink-soft shadow-sm transition hover:border-line-strong focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10 sm:max-w-[140px]"
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code} title={language.label}>
                  {language.native}
                </option>
              ))}
            </select>
            <ChevronDown
 className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
 aria-hidden="true"
            />
          </div>

                    <ThemeToggle className="hidden sm:inline-flex" />

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-brand-600 px-2.5 text-xs font-semibold text-white shadow-sm shadow-brand-600/20 transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 sm:px-3"
 aria-label="Start a new chat"
 title="New chat"
          >
 <SquarePen className="h-4 w-4" aria-hidden="true" />
 <span className="hidden sm:inline">New chat</span>
          </button>
        </header>

 <div className="scrollbar-thin relative flex-1 overflow-y-auto bg-surface ">
 <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6 sm:px-6 sm:py-8">
            {conversationsError ? (
              <Notice
 tone="danger"
 className="mb-4"
 title="Chat history not loaded"
                action={
                  <button
 type="button"
                    onClick={refreshConversations}
 className="rounded-lg border border-danger-line bg-surface px-2.5 py-1 text-xs font-semibold text-danger-strong transition hover:bg-danger-soft"
                  >
                    Retry
                  </button>
                }
              >
                {conversationsError}
              </Notice>
            ) : null}

            {sendError ? (
              <Notice
 tone="danger"
 className="mb-4"
 title="Answer not generated"
                action={
                  <button
 type="button"
                    onClick={clearSendError}
 className="rounded-lg border border-danger-line bg-surface px-2.5 py-1 text-xs font-semibold text-danger-strong transition hover:bg-danger-soft"
                  >
                    Dismiss
                  </button>
                }
              >
                {sendError}
              </Notice>
            ) : null}

            {guidanceContext ? (
              <div
                role="status"
                aria-label="Guidance context"
                className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-brand-soft-line bg-brand-soft/40 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-accent">
                    Guidance context
                    <span className="rounded-full border border-brand-soft-line bg-surface px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-ink-muted">
                      {guidanceContext.display.savedSession ? 'Saved guidance session' : 'Unsaved guidance result'}
                    </span>
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold text-ink">
                    {guidanceContext.display.productName}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                    {guidanceContext.display.categoryLabel}
                    {guidanceContext.display.roleLabel ? ` · ${guidanceContext.display.roleLabel}` : ''}
                    {guidanceContext.display.marketLabel ? ` · ${guidanceContext.display.marketLabel}` : ''}
                    {` · ${guidanceContext.display.routeCount} potential route${guidanceContext.display.routeCount === 1 ? '' : 's'} · ${guidanceContext.display.standardCount} catalogue record${guidanceContext.display.standardCount === 1 ? '' : 's'}`}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-subtle">
                    Answers use this product context and verified sources only. It is not a legal or BIS decision.
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearGuidanceContext}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink-soft transition hover:border-line-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    Clear context
                  </button>
                  <button
                    type="button"
                    onClick={handleNewChat}
                    className="rounded-lg bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-accent shadow-sm transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  >
                    Start independent chat
                  </button>
                </div>
              </div>
            ) : null}

            {!hasContent ? (
 <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
 <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/25">
 <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
 <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-[28px] ">
                  How can I help with Indian Standards?
                </h2>
 <p className="mt-2 max-w-lg text-sm leading-relaxed text-ink-muted sm:text-[15px] ">
 Answers come from {APP_NAME}'s original educational guides, indexed knowledge base documents,
                  and verified catalogue records when you ask from a standard, with source citations. If the
                  sources do not cover a question, the assistant says so.
                </p>
 <p className="mt-2.5 max-w-lg text-xs leading-relaxed text-ink-subtle ">
                  {INDEPENDENCE_DISCLAIMER}
                </p>
 <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-ink-subtle ">
                  Original guides are educational summaries, not official BIS text. Always check the linked
                  official BIS page for current requirements.
                </p>

 <div className="mt-7 w-full max-w-2xl">
 <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-subtle ">
                    {guidanceContext ? 'Ask about this guidance' : 'Suggested prompts'}
                  </p>
 <div className="mt-2.5 flex flex-col gap-2">
                    {(guidanceContext ? GUIDANCE_CONTEXT_PROMPTS : SUGGESTED_PROMPTS).map((prompt) => (
                      <button
                        key={prompt}
 type="button"
                        onClick={() => handleSuggestion(prompt)}
 className="group flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left text-sm font-medium text-ink-soft shadow-sm shadow-black/[0.02] transition hover:border-brand-soft-line hover:bg-brand-soft/40 hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 "
                      >
                        <span>{prompt}</span>
                        <ArrowUpRight
 className="h-4 w-4 shrink-0 text-ink-faint transition group-hover:text-accent"
 aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
 <p className="mt-2.5 text-[11px] text-ink-subtle ">
                    Suggestions fill the message box. They are not sent automatically.
                  </p>
                </div>
              </div>
            ) : (
 <div className="flex-1 space-y-7 pb-4">
                {activeConversation?.messages.map((message) => (
                  <ChatMessageItem
                    key={message.id}
                    message={message}
                    onViewSources={handleViewSources}
                  />
                ))}
                {pendingUserMessage ? (
                  <ChatMessageItem message={pendingUserMessage} onViewSources={handleViewSources} />
                ) : null}
                {sending ? (
 <div className="animate-fade-in flex items-start gap-3.5 sm:gap-4">
 <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm shadow-brand-600/20">
 <Sparkles className="h-4 w-4" aria-hidden="true" />
                    </span>
 <div className="flex min-w-0 flex-1 flex-col">
 <span className="text-[13px] font-bold text-ink ">
                        {APP_NAME}
                      </span>
 <p className="mt-1.5 flex items-center gap-2 text-sm text-ink-muted ">
 <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                        Searching the knowledge base and drafting an answer…
                      </p>
                    </div>
                  </div>
                ) : null}
                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

 <div className="shrink-0 border-t border-line-subtle bg-surface px-3 pb-3 pt-3 sm:px-6 sm:pb-4 ">
 <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
 <div className="flex items-end gap-2 rounded-[26px] border border-line bg-surface p-2 shadow-[0_2px_16px_-6px_rgba(15,23,42,0.15)] transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-500/10 ">
 <label htmlFor="chat-input" className="sr-only">
                Message the assistant
              </label>
              <textarea
 id="chat-input"
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
 placeholder="Ask about Indian Standards…"
                disabled={sending}
 className="max-h-[200px] min-h-[40px] flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-6 text-ink placeholder:text-ink-subtle focus:outline-none disabled:opacity-60 "
              />
              <button
 type="submit"
                disabled={!input.trim() || sending}
 aria-label={sending ? 'Waiting for answer' : 'Send message'}
                 className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm shadow-brand-600/25 transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30 disabled:pointer-events-none disabled:opacity-40"
              >
                {sending ? (
 <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
 <ArrowUp className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
 <p className="mt-2 flex items-center justify-center gap-1.5 px-2 text-center text-[11px] leading-relaxed text-ink-subtle ">
 <Info className="h-3.5 w-3.5 shrink-0 text-saffron-500" aria-hidden="true" />
              {APP_NAME} answers use original guides, indexed knowledge base sources, and verified catalogue
              records. Enter sends · Shift+Enter adds a new line.
            </p>
          </form>
        </div>
      </section>

      {historyDrawerOpen ? (
 <div className="fixed inset-0 z-50 lg:hidden">
          <div
 className="absolute inset-0 bg-scrim/40 backdrop-blur-sm"
            onClick={() => setHistoryDrawerOpen(false)}
 aria-hidden="true"
          />
                    <aside
            id="assistant-history-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Conversation history"
 className="absolute inset-y-0 left-0 flex w-[300px] max-w-[86vw] flex-col overflow-hidden border-r border-line bg-surface-muted shadow-2xl "
          >
 <div className="flex items-center justify-between border-b border-line-subtle px-4 py-3 ">
 <h2 className="font-display text-sm font-bold text-ink ">Chat history</h2>
              <button
 type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                 aria-label="Close chat history"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-subtle transition hover:bg-surface-inset hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
              >
 <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
 <div className="min-h-0 flex-1">
              <HistoryPanel
                conversations={conversations}
                activeId={activeConversationId}
                onSelect={handleSelectConversation}
                onNewChat={handleNewChat}
                onDelete={deleteConversation}
                loading={conversationsLoading}
              />
            </div>
          </aside>
        </div>
      ) : null}

      {sourcesCitations ? (
 <div className="fixed inset-0 z-50">
          <div
 className="absolute inset-0 bg-scrim/35 backdrop-blur-[2px]"
            onClick={() => setSourcesCitations(null)}
 aria-hidden="true"
          />
          <aside
 role="dialog"
 aria-modal="true"
 aria-label="Sources"
 className="animate-fade-in absolute inset-y-0 right-0 flex w-[380px] max-w-[92vw] flex-col border-l border-line bg-surface shadow-2xl "
          >
            <SourcesPanel
              citations={sourcesCitations}
              onClose={() => setSourcesCitations(null)}
            />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
