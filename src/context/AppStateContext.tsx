import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_LANGUAGE, isSupportedLanguage } from '../data/languages';
import { makeId } from '../lib/format';
import {
  chatErrorMessage,
  deleteConversationForUser,
  loadConversationsForUser,
  sendChatMessage as sendChatRequest,
  updateConversationLanguageForUser,
} from '../lib/chat';
import { KNOWLEDGE_SOURCES_STORAGE_KEY } from '../lib/knowledge';
import type { GuidanceChatContextInput } from '../lib/icge/guidanceContext.ts';
import { readStorage, removeStorage, writeStorage } from '../lib/storage';
import { useAuth } from './AuthContext';
import type { ActivityKind, Conversation, Preferences, RecentActivity } from '../types';

// Legacy key names are kept so existing browser data survives the rebrand.
const KEYS = {
  preferences: 'manakmitra:v1:preferences',
  saved: 'manakmitra:v2:saved-standards',
  compare: 'manakmitra:v2:compare-standards',
  recent: 'manakmitra:v1:recent-activity',
  legacyConversations: 'manakmitra:v1:conversations',
} as const;

const DEFAULT_PREFERENCES: Preferences = { language: DEFAULT_LANGUAGE };

function loadPreferences(): Preferences {
  const stored = readStorage<Partial<Preferences>>(KEYS.preferences, {});
  const language = stored && typeof stored === 'object' ? stored.language : undefined;
  return { language: isSupportedLanguage(language) ? language : DEFAULT_LANGUAGE };
}

function loadIdList(key: string, limit?: number): string[] {
  const stored = readStorage<unknown>(key, []);
  if (!Array.isArray(stored)) return [];
  const valid = stored.filter(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  const unique = Array.from(new Set(valid));
  return limit ? unique.slice(0, limit) : unique;
}

function loadRecent(): RecentActivity[] {
  const stored = readStorage<unknown>(KEYS.recent, []);
  if (!Array.isArray(stored)) return [];
  return stored
    .filter(
      (item): item is RecentActivity =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as RecentActivity).id === 'string' &&
        typeof (item as RecentActivity).title === 'string' &&
        typeof (item as RecentActivity).at === 'string',
    )
    .slice(0, 30);
}

interface AppStateValue {
  preferences: Preferences;
  setLanguage: (code: string) => void;

  savedIds: string[];
  toggleSaved: (id: string) => void;

  compareIds: string[];
  compareLimitReached: boolean;
  toggleCompare: (id: string) => void;
  removeFromCompare: (id: string) => void;
  clearCompare: () => void;

  recent: RecentActivity[];
  addActivity: (kind: ActivityKind, title: string, detail?: string) => void;
  clearRecent: () => void;

  conversations: Conversation[];
  conversationsLoading: boolean;
  conversationsError: string | null;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  sending: boolean;
  sendError: string | null;
  clearSendError: () => void;
  refreshConversations: () => void;
  sendMessage: (
    conversationId: string | null,
    text: string,
    standardId?: string | null,
    guidanceContext?: GuidanceChatContextInput | null,
  ) => Promise<{ ok: boolean; conversationId: string | null }>;
  updateConversationLanguage: (conversationId: string, language: string) => void;
  deleteConversation: (id: string) => void;

  resetLocalData: () => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [preferences, setPreferences] = useState<Preferences>(loadPreferences);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadIdList(KEYS.saved));
  const [compareIds, setCompareIds] = useState<string[]>(() => loadIdList(KEYS.compare, 3));
  const [recent, setRecent] = useState<RecentActivity[]>(loadRecent);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [conversationsTick, setConversationsTick] = useState(0);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    writeStorage(KEYS.preferences, preferences);
  }, [preferences]);

  useEffect(() => {
    writeStorage(KEYS.saved, savedIds);
  }, [savedIds]);

  useEffect(() => {
    writeStorage(KEYS.compare, compareIds);
  }, [compareIds]);

  useEffect(() => {
    writeStorage(KEYS.recent, recent);
  }, [recent]);

  // Conversations are stored in Supabase. Load only the signed-in user's chats.
  useEffect(() => {
    let cancelled = false;
    setActiveConversationId(null);
    setSendError(null);
    setConversationsError(null);
    if (!userId) {
      setConversations([]);
      setConversationsLoading(false);
      return;
    }
    setConversationsLoading(true);
    void (async () => {
      const res = await loadConversationsForUser(userId);
      if (cancelled) return;
      if (!res.ok) {
        setConversations([]);
        setConversationsError(chatErrorMessage(res));
      } else {
        setConversations(res.conversations);
        setConversationsError(null);
      }
      setConversationsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, conversationsTick]);

  const refreshConversations = useCallback(() => {
    setConversationsTick((value) => value + 1);
  }, []);

  const setLanguage = useCallback((code: string) => {
    if (!isSupportedLanguage(code)) return;
    setPreferences((prev) => ({ ...prev, language: code }));
  }, []);

  const addActivity = useCallback((kind: ActivityKind, title: string, detail?: string) => {
    setRecent((prev) => {
      const now = Date.now();
      const newest = prev[0];
      // React StrictMode can run effects twice in development. Skip a duplicate
      // entry when the same action was logged a moment ago.
      if (newest && newest.kind === kind && newest.title === title && newest.detail === detail) {
        const age = now - new Date(newest.at).getTime();
        if (age >= 0 && age < 2500) return prev;
      }
      return [{ id: makeId(), kind, title, detail, at: new Date(now).toISOString() }, ...prev].slice(0, 30);
    });
  }, []);

  const clearRecent = useCallback(() => setRecent([]), []);

  const toggleSaved = useCallback(
    (id: string) => {
      if (!id) return;
      const exists = savedIds.includes(id);
      setSavedIds((prev) =>
        exists ? prev.filter((value) => value !== id) : [id, ...prev.filter((value) => value !== id)],
      );
      addActivity('standard', exists ? 'Removed a standard from saved' : 'Saved a standard');
    },
    [savedIds, addActivity],
  );

  const toggleCompare = useCallback((id: string) => {
    if (!id) return;
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((value) => value !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  }, []);

  const removeFromCompare = useCallback((id: string) => {
    setCompareIds((prev) => prev.filter((value) => value !== id));
  }, []);

  const clearCompare = useCallback(() => setCompareIds([]), []);

  const sendMessage = useCallback(
    async (
      conversationId: string | null,
      text: string,
      standardId?: string | null,
      guidanceContext?: GuidanceChatContextInput | null,
    ): Promise<{ ok: boolean; conversationId: string | null }> => {
      const content = text.replace(/\s+/g, ' ').trim();
      if (!content) return { ok: false, conversationId: null };
      if (!userId) {
        setSendError('Sign in to send messages.');
        return { ok: false, conversationId: null };
      }
      if (sending) return { ok: false, conversationId: null };

      const existing = conversationId
        ? conversations.find((item) => item.id === conversationId)
        : undefined;
      const language = isSupportedLanguage(existing?.language)
        ? existing.language
        : preferences.language;

      setSending(true);
      setSendError(null);
      try {
        const res = await sendChatRequest({
          conversationId: existing?.id ?? null,
          standardId: standardId ?? null,
          message: content,
          language,
          guidanceContext: guidanceContext ?? null,
        });
        if (!res.ok) {
          setSendError(chatErrorMessage(res));
          return { ok: false, conversationId: null };
        }

        const updated: Conversation = {
          id: res.conversation.id,
          title: res.conversation.title,
          language: res.conversation.language,
          createdAt: res.conversation.createdAt,
          updatedAt: res.conversation.updatedAt,
          messages: [],
        };

        setConversations((prev) => {
          const match = prev.find((item) => item.id === updated.id);
          const nextConversation: Conversation = {
            ...updated,
            createdAt: match?.createdAt ?? updated.createdAt,
            messages: match
              ? [...match.messages, res.userMessage, res.assistantMessage]
              : [res.userMessage, res.assistantMessage],
          };
          const rest = prev.filter((item) => item.id !== nextConversation.id);
          return [nextConversation, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        });
        setActiveConversationId(updated.id);
        if (!existing) addActivity('assistant', 'Started a new chat', updated.title);
        return { ok: true, conversationId: updated.id };
      } finally {
        setSending(false);
      }
    },
    [userId, sending, conversations, preferences.language, addActivity],
  );

  const updateConversationLanguage = useCallback((conversationId: string, language: string) => {
    if (!isSupportedLanguage(language)) return;
    setConversations((prev) =>
      prev.map((item) =>
        item.id === conversationId ? { ...item, language, updatedAt: new Date().toISOString() } : item,
      ),
    );
    void (async () => {
      const res = await updateConversationLanguageForUser(conversationId, language);
      if (!res.ok) setConversationsError(chatErrorMessage(res));
    })();
  }, []);

  const deleteConversation = useCallback((id: string) => {
    void (async () => {
      const res = await deleteConversationForUser(id);
      if (!res.ok) {
        setConversationsError(chatErrorMessage(res));
        return;
      }
      setConversations((prev) => prev.filter((item) => item.id !== id));
      setActiveConversationId((prev) => (prev === id ? null : prev));
    })();
  }, []);

  const clearSendError = useCallback(() => setSendError(null), []);

  const resetLocalData = useCallback(() => {
    setPreferences({ ...DEFAULT_PREFERENCES });
    setSavedIds([]);
    setCompareIds([]);
    setRecent([]);
    setActiveConversationId(null);
    Object.values(KEYS).forEach((key) => removeStorage(key));
    // Remove the local-only profile from the preview stage, if it is still present.
    removeStorage('manakmitra:v1:profile');
    removeStorage('manakmitra:v1:saved-standards');
    removeStorage('manakmitra:v1:compare-standards');
    // Local Knowledge Base source drafts stay private to the signed-in admin.
    removeStorage(KNOWLEDGE_SOURCES_STORAGE_KEY);
  }, []);

  const value = useMemo<AppStateValue>(
    () => ({
      preferences,
      setLanguage,
      savedIds,
      toggleSaved,
      compareIds,
      compareLimitReached: compareIds.length >= 3,
      toggleCompare,
      removeFromCompare,
      clearCompare,
      recent,
      addActivity,
      clearRecent,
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
      resetLocalData,
    }),
    [
      preferences,
      setLanguage,
      savedIds,
      toggleSaved,
      compareIds,
      toggleCompare,
      removeFromCompare,
      clearCompare,
      recent,
      addActivity,
      clearRecent,
      conversations,
      conversationsLoading,
      conversationsError,
      activeConversationId,
      sending,
      sendError,
      clearSendError,
      refreshConversations,
      sendMessage,
      updateConversationLanguage,
      deleteConversation,
      resetLocalData,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const context = useContext(AppStateContext);
  if (!context) throw new Error('useAppState must be used inside AppStateProvider');
  return context;
}
