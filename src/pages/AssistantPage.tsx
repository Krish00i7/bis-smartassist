import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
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
import { SUGGESTED_PROMPTS } from '../data/assistant';
import { LANGUAGES } from '../data/languages';
import { useAppState } from '../context/AppStateContext';
import { APP_NAME, INDEPENDENCE_DISCLAIMER } from '../lib/brand';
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

  const outletContext = useOutletContext<{ onOpenNav?: () => void } | null>();

  const [searchParams] = useSearchParams();
  const standardId = searchParams.get('standardId');
  const conversationParam = searchParams.get('conversation');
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

  // Pre-fill the composer when another page links here with a draft question.
  useEffect(() => {
    if (prefilledRef.current) return;
    const draft = searchParams.get('q');
    if (draft) {
      prefilledRef.current = true;
      setInput(draft);
    }
  }, [searchParams]);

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
    let ok = false;
    try {
      ok = await sendMessage(activeConversationId, text, standardId);
    } finally {
      setPendingQuestion(null);
    }
    if (!ok) {
      setInput((current) => (current.trim() ? current : text));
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
    setInput('');
    setHistoryDrawerOpen(false);
    setSourcesCitations(null);
    clearSendError();
    textareaRef.current?.focus();
  }

  function handleSelectConversation(id: string) {
    setActiveConversationId(id);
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
    <div className="flex h-full min-h-0 w-full bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {!historyCollapsed ? (
        <aside className="hidden w-[272px] shrink-0 flex-col border-r border-slate-200/70 bg-slate-50/80 lg:flex dark:border-slate-800 dark:bg-slate-900/50">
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
        <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-slate-100 bg-white/90 px-2 backdrop-blur sm:gap-2 sm:px-4 dark:border-slate-800/80 dark:bg-slate-950/90">
          <button
            type="button"
            onClick={() => outletContext?.onOpenNav?.()}
            className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Open main navigation"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          {historyCollapsed ? (
            <button
              type="button"
              onClick={() => setHistoryCollapsed(false)}
              className="hidden rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Show chat history"
              title="Show chat history"
            >
              <PanelLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setHistoryDrawerOpen(true)}
            className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Open conversation history"
          >
            <History className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeConversation ? activeConversation.title : 'New chat'}
            </p>
            <p className="hidden truncate text-[11px] text-slate-400 sm:block dark:text-slate-500">
              {hasMessages
                ? `${messageCount} messages · saved to your account`
                : conversationsLoading
                  ? 'Loading conversations…'
                  : 'Ask about Indian Standards'}
            </p>
          </div>

          <span
            title="RAG backend connected"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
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
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <select
              id="chat-language"
              value={languageCode}
              onChange={(event) => handleLanguageChange(event.target.value)}
              className="h-9 max-w-[112px] appearance-none truncate rounded-xl border border-slate-200 bg-white pl-8 pr-7 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10 sm:max-w-[140px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600"
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code} title={language.label}>
                  {language.native}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-600 px-2.5 py-2 text-xs font-semibold text-white shadow-sm shadow-brand-600/20 transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 sm:px-3"
            aria-label="Start a new chat"
            title="New chat"
          >
            <SquarePen className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">New chat</span>
          </button>
        </header>

        <div className="scrollbar-thin relative flex-1 overflow-y-auto bg-white dark:bg-slate-950">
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
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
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
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                  >
                    Dismiss
                  </button>
                }
              >
                {sendError}
              </Notice>
            ) : null}

            {!hasContent ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/25">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px] dark:text-slate-100">
                  How can I help with Indian Standards?
                </h2>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-500 sm:text-[15px] dark:text-slate-400">
                  Answers come from {APP_NAME}'s original educational guides, indexed knowledge base documents,
                  and verified catalogue records when you ask from a standard, with source citations. If the
                  sources do not cover a question, the assistant says so.
                </p>
                <p className="mt-2.5 max-w-lg text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                  {INDEPENDENCE_DISCLAIMER}
                </p>
                <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                  Original guides are educational summaries, not official BIS text. Always check the linked
                  official BIS page for current requirements.
                </p>

                <div className="mt-7 w-full max-w-2xl">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                    Suggested prompts
                  </p>
                  <div className="mt-2.5 flex flex-col gap-2">
                    {SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSuggestion(prompt)}
                        className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium text-slate-600 shadow-sm shadow-slate-900/[0.02] transition hover:border-brand-200 hover:bg-brand-50/40 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/10 dark:hover:text-brand-200"
                      >
                        <span>{prompt}</span>
                        <ArrowUpRight
                          className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:text-brand-500"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                  <p className="mt-2.5 text-[11px] text-slate-400 dark:text-slate-500">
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
                      <span className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                        {APP_NAME}
                      </span>
                      <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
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

        <div className="shrink-0 border-t border-slate-100 bg-white px-3 pb-3 pt-3 sm:px-6 sm:pb-4 dark:border-slate-800/80 dark:bg-slate-950">
          <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
            <div className="flex items-end gap-2 rounded-[26px] border border-slate-200 bg-white p-2 shadow-[0_2px_16px_-6px_rgba(15,23,42,0.15)] transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-500/10 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-brand-500">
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
                className="max-h-[200px] min-h-[40px] flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-6 text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={!input.trim() || sending}
                aria-label={sending ? 'Waiting for answer' : 'Send message'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm shadow-brand-600/25 transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30 disabled:pointer-events-none disabled:opacity-40"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="mt-2 flex items-center justify-center gap-1.5 px-2 text-center text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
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
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm"
            onClick={() => setHistoryDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Conversation history"
            className="absolute inset-y-0 left-0 flex w-[300px] max-w-[86vw] flex-col overflow-hidden border-r border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">Chat history</h2>
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                aria-label="Close chat history"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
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
            className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px]"
            onClick={() => setSourcesCitations(null)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Sources"
            className="animate-fade-in absolute inset-y-0 right-0 flex w-[380px] max-w-[92vw] flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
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
