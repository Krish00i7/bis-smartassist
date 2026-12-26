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
 <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-ink-subtle ">
            History
          </p>
 <p className="truncate text-sm font-semibold text-ink ">Your chats</p>
        </div>
        {onCollapse ? (
          <button
 type="button"
            onClick={onCollapse}
 aria-label="Collapse chat history"
 title="Collapse chat history"
             className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-subtle transition hover:bg-surface-inset hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
          >
 <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

 <div className="px-3 pb-3">
        <button
 type="button"
          onClick={onNewChat}
 className="flex w-full items-center justify-center gap-2 rounded-xl border border-brand-soft-line bg-surface px-3 py-2.5 text-sm font-semibold text-accent shadow-sm shadow-brand-900/[0.03] transition hover:border-brand-soft-line-strong hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 "
        >
 <Plus className="h-4 w-4" aria-hidden="true" /> New chat
        </button>
      </div>

 <div className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-3">
        {loading && conversations.length === 0 ? (
 <div className="mx-1 flex items-center justify-center gap-2 rounded-xl px-3 py-5 text-xs text-ink-muted ">
 <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
            Loading conversations…
          </div>
        ) : conversations.length === 0 ? (
 <div className="mx-1 rounded-xl px-3 py-6 text-center">
 <MessagesSquare className="mx-auto h-5 w-5 text-ink-faint " aria-hidden="true" />
 <p className="mt-2 text-xs leading-relaxed text-ink-muted ">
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
                      'min-h-11 w-full rounded-xl py-2.5 pl-3 pr-12 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                      active
                        ? 'bg-surface text-ink shadow-sm ring-1 ring-line/80'
                        : 'text-ink-soft hover:bg-line/50',
                    )}
                  >
 <span className="block truncate text-[13px] font-semibold">{conversation.title}</span>
 <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-subtle ">
                      <span>{formatRelativeTime(conversation.updatedAt)}</span>
 <span aria-hidden="true">·</span>
                      <span>{language.label}</span>
                    </span>
                  </button>
                  <button
 type="button"
                    onClick={() => onDelete(conversation.id)}
 aria-label={`Delete conversation: ${conversation.title}`}
                     className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-faint transition hover:bg-danger-soft hover:text-danger focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 lg:opacity-60 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
                  >
 <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

 <p className="border-t border-line/60 px-4 py-3 text-[11px] leading-relaxed text-ink-subtle ">
        Chats are saved to your account. Only you can read them.
      </p>
    </div>
  );
}
