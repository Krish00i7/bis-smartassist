import type { GuidanceInput, GuidanceResult, SchemeId } from './certificationGuidance.ts';
import {
  labelForCertificationStatus,
  labelForEntityRole,
  labelForIntendedMarket,
  labelForProductCategory,
} from './certificationGuidance.ts';
import type { GuidanceChatContextInput } from './icge/guidanceContext.ts';
import { GUIDANCE_ROUTE_IDS } from './icge/guidanceContext.ts';
import type { AttributeKey, ProductCategoryId } from './icge/productProfile.ts';

/**
 * Client-side bridge between a guidance result and the AI Assistant.
 * It builds only the structured context fields the server accepts: enums,
 * validated attributes, product facts and standard ids. The server verifies
 * saved-session ownership and reads standard metadata itself.
 */

export interface GuidanceAssistantDisplay {
  productName: string;
  categoryLabel: string;
  roleLabel?: string;
  marketLabel?: string;
  savedSession: boolean;
  standardCount: number;
  routeCount: number;
}

export interface GuidanceAssistantEnvelope {
  request: GuidanceChatContextInput;
  display: GuidanceAssistantDisplay;
}

const CONTEXT_PREFIX = 'bis:guidance-chat:';
const CONVERSATION_PREFIX = 'bis:conversation-guidance:';
const MAX_DISPLAY_AGE_MS = 24 * 60 * 60 * 1000;

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function makeNonce(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to a random id.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const GUIDANCE_EXPLAIN_QUESTION =
  'Why were these routes and standards recommended for my product, and what should I confirm with BIS?';

export const GUIDANCE_CONTEXT_PROMPTS: string[] = [
  'Why was this standard recommended?',
  'Why might CRS be relevant to my product?',
  'What should I prepare before approaching a laboratory?',
  'What changes if I import instead of manufacture?',
  'Which parts of this guidance still require official confirmation?',
];

export function buildGuidanceAssistantEnvelope(input: {
  form: GuidanceInput;
  result: GuidanceResult;
  sessionId: string | null;
  categoryConfirmed: boolean;
  selectedStandardId?: string | null;
}): GuidanceAssistantEnvelope {
  const { form, result, sessionId, categoryConfirmed, selectedStandardId } = input;
  const profile = result.productProfile ?? form.productProfile ?? null;
  const standardIds: string[] = [];
  if (selectedStandardId) standardIds.push(selectedStandardId);
  for (const item of result.standards) {
    if (item.standard.id && !standardIds.includes(item.standard.id)) standardIds.push(item.standard.id);
    if (standardIds.length >= 5) break;
  }
  const routes = result.schemes
    .map((item) => item.id)
    .filter((id): id is SchemeId => (GUIDANCE_ROUTE_IDS as readonly string[]).includes(id));
  const display: GuidanceAssistantDisplay = {
    productName: form.productName.trim() || 'Product',
    categoryLabel: labelForProductCategory(form.productCategory),
    roleLabel: labelForEntityRole(form.entityRole),
    marketLabel: labelForIntendedMarket(form.intendedMarket),
    savedSession: Boolean(sessionId),
    standardCount: standardIds.length,
    routeCount: routes.length,
  };
  if (sessionId) {
    // The server reads the saved session after it verifies ownership. Other
    // client fields are ignored for saved sessions.
    return {
      request: {
        sessionId,
        product: null,
        role: null,
        market: null,
        certificationStatus: null,
        routes: [],
        standardIds: [],
        limitations: [],
      },
      display,
    };
  }
  const attributes: Partial<Record<AttributeKey, string>> = profile?.attributes ? { ...profile.attributes } : {};
  const attributeSources = profile?.attributeSources ? { ...profile.attributeSources } : {};
  return {
    request: {
      sessionId: null,
      product: {
        name: form.productName.trim().slice(0, 200),
        description: (profile?.description || form.productName).trim().slice(0, 1000),
        category: form.productCategory as ProductCategoryId,
        categoryConfirmed,
        attributes,
        attributeSources,
      },
      role: form.entityRole,
      market: form.intendedMarket,
      certificationStatus: form.certificationStatus,
      routes,
      standardIds,
      limitations: (result.catalogueLimitations ?? []).slice(0, 6).map((item) => item.slice(0, 300)),
    },
    display,
  };
}

export function storeGuidanceAssistantEnvelope(envelope: GuidanceAssistantEnvelope): string {
  const nonce = makeNonce();
  try {
    safeStorage()?.setItem(
      `${CONTEXT_PREFIX}${nonce}`,
      JSON.stringify({ envelope, createdAt: Date.now() }),
    );
  } catch {
    // The router state also carries the envelope when storage is unavailable.
  }
  return nonce;
}

export function readGuidanceAssistantEnvelope(nonce: string | null): GuidanceAssistantEnvelope | null {
  if (!nonce) return null;
  try {
    const raw = safeStorage()?.getItem(`${CONTEXT_PREFIX}${nonce}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const createdAt = typeof record.createdAt === 'number' ? record.createdAt : 0;
    if (createdAt > 0 && Date.now() - createdAt > MAX_DISPLAY_AGE_MS) return null;
    const envelope = record.envelope;
    if (isEnvelope(envelope)) return envelope;
    return null;
  } catch {
    return null;
  }
}

function isEnvelope(value: unknown): value is GuidanceAssistantEnvelope {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const request = record.request;
  const display = record.display;
  if (typeof request !== 'object' || request === null || Array.isArray(request)) return false;
  if (typeof display !== 'object' || display === null || Array.isArray(display)) return false;
  const displayRecord = display as Record<string, unknown>;
  return typeof displayRecord.productName === 'string' && typeof displayRecord.categoryLabel === 'string';
}

export function storeConversationGuidanceContext(
  conversationId: string,
  envelope: GuidanceAssistantEnvelope,
): void {
  try {
    safeStorage()?.setItem(`${CONVERSATION_PREFIX}${conversationId}`, JSON.stringify(envelope));
  } catch {
    // Context stays in component state for this page view.
  }
}

export function readConversationGuidanceContext(conversationId: string): GuidanceAssistantEnvelope | null {
  try {
    const raw = safeStorage()?.getItem(`${CONVERSATION_PREFIX}${conversationId}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isEnvelope(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearConversationGuidanceContext(conversationId: string): void {
  try {
    safeStorage()?.removeItem(`${CONVERSATION_PREFIX}${conversationId}`);
  } catch {
    // Nothing to clear.
  }
}

export function guidanceStatusLabel(status: GuidanceInput['certificationStatus']): string {
  return labelForCertificationStatus(status);
}
