import { Loader2, MessagesSquare, PanelLeftClose, Plus, Trash2 } from 'lucide-react';
import type { Conversation } from '../../types';
import { getLanguage } from '../../data/languages';
import { formatRelativeTime } from '../../lib/format';
import { cn } from '../../lib/cn';

interface HistoryPanelProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  loading?: boolean;
  onCollapse?: () => void;
}

export function HistoryPanel({
  conversations,
  activeId,
  onSelect,
  onNewChat,
  onDelete,
  loading = false,
  onCollapse,
}: HistoryPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 px-3.5 pb-2.5 pt-3.5">
        <div className="min-w-0">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
            History
          </p>
          <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">Your chats</p>
        </div>
        {onCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse chat history"
            title="Collapse chat history"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm font-semibold text-brand-700 shadow-sm shadow-brand-900/[0.03] transition hover:border-brand-300 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:border-brand-500/30 dark:bg-slate-900 dark:text-brand-300 dark:hover:border-brand-500/50 dark:hover:bg-brand-500/10"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> New chat
        </button>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-3">
        {loading && conversations.length === 0 ? (
          <div className="mx-1 flex items-center justify-center gap-2 rounded-xl px-3 py-5 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" aria-hidden="true" />
            Loading conversations…
          </div>
        ) : conversations.length === 0 ? (
          <div className="mx-1 rounded-xl px-3 py-6 text-center">
            <MessagesSquare className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              No conversations yet. Start a chat and it will be saved to your account.
            </p>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((conversation) => {
              const active = conversation.id === activeId;
              const language = getLanguage(conversation.language);
              return (
                <li key={conversation.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onSelect(conversation.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'w-full rounded-xl py-2.5 pl-3 pr-9 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                      active
                        ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700'
                        : 'text-slate-600 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/70',
                    )}
                  >
                    <span className="block truncate text-[13px] font-semibold">{conversation.title}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                      <span>{formatRelativeTime(conversation.updatedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{language.label}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(conversation.id)}
                    aria-label={`Delete conversation: ${conversation.title}`}
                    className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-300 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 group-hover:opacity-100 lg:opacity-60 dark:text-slate-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="border-t border-slate-200/60 px-4 py-3 text-[11px] leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
        Chats are saved to your account. Only you can read them.
      </p>
    </div>
  );
}
