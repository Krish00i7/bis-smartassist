/**
 * Shared, strict validation for the Ask AI guidance context (Milestone 10,
 * Phase 10.6). The client builds this context. The server validates every
 * field, verifies saved-session ownership, and reads standard metadata from
 * the database itself. Client-supplied standard metadata, source text or
 * regulatory claims are never accepted.
 */

import {
  PRODUCT_CATEGORY_IDS,
  isAttributeKey,
  isValidAttributeValue,
  isProductCategoryId,
  type AttributeKey,
  type ProductCategoryId,
} from './productProfile.ts';

export const GUIDANCE_CONTEXT_LIMITS = {
  maxDescription: 1000,
  maxStandardIds: 5,
  maxLimitations: 6,
  maxRoutes: 4,
  maxText: 300,
} as const;

export const GUIDANCE_ROUTE_IDS = ['product-certification', 'crs', 'hallmarking', 'fmcs'] as const;
export type GuidanceRouteId = (typeof GUIDANCE_ROUTE_IDS)[number];

export const GUIDANCE_ENTITY_ROLES = ['manufacturer', 'foreign-manufacturer', 'importer', 'retailer'] as const;
export const GUIDANCE_MARKETS = ['india', 'outside-india', 'unsure'] as const;
export const GUIDANCE_STATUSES = ['not-started', 'testing-done', 'licence-or-registration', 'unsure'] as const;

export type GuidanceChatRole = (typeof GUIDANCE_ENTITY_ROLES)[number];
export type GuidanceChatMarket = (typeof GUIDANCE_MARKETS)[number];
export type GuidanceChatStatus = (typeof GUIDANCE_STATUSES)[number];

export interface GuidanceChatProduct {
  name: string;
  description: string;
  category: ProductCategoryId;
  /** True when the user selected or confirmed the category, false when the wizard suggested it. */
  categoryConfirmed: boolean;
  attributes: Partial<Record<AttributeKey, string>>;
  attributeSources: Partial<Record<AttributeKey, 'inferred' | 'user-confirmed'>>;
}

/** Raw client context. Only identifiers and validated product facts are accepted. */
export interface GuidanceChatContextInput {
  /** Saved guidance session id. When present the server ignores other context fields. */
  sessionId: string | null;
  product: GuidanceChatProduct | null;
  role: GuidanceChatRole | null;
  market: GuidanceChatMarket | null;
  certificationStatus: GuidanceChatStatus | null;
  routes: GuidanceRouteId[];
  standardIds: string[];
  limitations: string[];
}

export type GuidanceContextParseResult =
  | { ok: true; value: GuidanceChatContextInput }
  | { ok: false; code: string; message: string };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function cleanText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\u0000-\u001f\u007f\u200B-\u200D\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length < min || text.length > max) return null;
  return text;
}

const CONTEXT_KEYS = new Set([
  'session_id',
  'product',
  'role',
  'market',
  'certification_status',
  'routes',
  'standard_ids',
  'limitations',
]);

const PRODUCT_KEYS = new Set(['name', 'description', 'category', 'category_confirmed', 'attributes', 'attribute_sources']);

/**
 * Validates the untrusted guidance_context request field. Unknown keys, wrong
 * types, unsupported categories or attributes, and oversized lists are
 * rejected. No standard numbers, titles, URLs, source text or legal claims
 * are accepted here.
 */
export function parseGuidanceContextInput(raw: unknown): GuidanceContextParseResult {
  if (!isPlainRecord(raw)) {
    return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context must be an object.' };
  }
  for (const key of Object.keys(raw)) {
    if (!CONTEXT_KEYS.has(key)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context contains an unsupported field.' };
    }
  }

  let sessionId: string | null = null;
  if (raw.session_id !== undefined && raw.session_id !== null) {
    if (!isUuid(raw.session_id)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.session_id must be a valid id.' };
    }
    sessionId = raw.session_id;
  }

  let product: GuidanceChatProduct | null = null;
  if (raw.product !== undefined && raw.product !== null) {
    if (!isPlainRecord(raw.product)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product must be an object.' };
    }
    for (const key of Object.keys(raw.product)) {
      if (!PRODUCT_KEYS.has(key)) {
        return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product contains an unsupported field.' };
      }
    }
    const name = cleanText(raw.product.name, 2, 200);
    const description = cleanText(raw.product.description, 0, GUIDANCE_CONTEXT_LIMITS.maxDescription);
    if (!name || description === null) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product details are invalid.' };
    }
    if (!isProductCategoryId(raw.product.category)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product category is not supported.' };
    }
    if (typeof raw.product.category_confirmed !== 'boolean') {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product.category_confirmed must be a boolean.' };
    }
    const attributes: Partial<Record<AttributeKey, string>> = {};
    const attributeSources: Partial<Record<AttributeKey, 'inferred' | 'user-confirmed'>> = {};
    if (raw.product.attributes !== undefined) {
      if (!isPlainRecord(raw.product.attributes)) {
        return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product.attributes must be an object.' };
      }
      for (const [key, value] of Object.entries(raw.product.attributes)) {
        if (!isAttributeKey(key) || !isValidAttributeValue(key, value)) {
          return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product.attributes contains an unsupported value.' };
        }
        attributes[key] = value;
      }
    }
    if (raw.product.attribute_sources !== undefined) {
      if (!isPlainRecord(raw.product.attribute_sources)) {
        return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product.attribute_sources must be an object.' };
      }
      for (const [key, value] of Object.entries(raw.product.attribute_sources)) {
        if (!isAttributeKey(key) || (value !== 'inferred' && value !== 'user-confirmed')) {
          return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.product.attribute_sources contains an unsupported value.' };
        }
        attributeSources[key] = value;
      }
    }
    product = {
      name,
      description,
      category: raw.product.category,
      categoryConfirmed: raw.product.category_confirmed,
      attributes,
      attributeSources,
    };
  }

  let role: GuidanceChatRole | null = null;
  if (raw.role !== undefined && raw.role !== null) {
    if (typeof raw.role !== 'string' || !(GUIDANCE_ENTITY_ROLES as readonly string[]).includes(raw.role)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.role is not supported.' };
    }
    role = raw.role as GuidanceChatRole;
  }
  let market: GuidanceChatMarket | null = null;
  if (raw.market !== undefined && raw.market !== null) {
    if (typeof raw.market !== 'string' || !(GUIDANCE_MARKETS as readonly string[]).includes(raw.market)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.market is not supported.' };
    }
    market = raw.market as GuidanceChatMarket;
  }
  let certificationStatus: GuidanceChatStatus | null = null;
  if (raw.certification_status !== undefined && raw.certification_status !== null) {
    if (
      typeof raw.certification_status !== 'string' ||
      !(GUIDANCE_STATUSES as readonly string[]).includes(raw.certification_status)
    ) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.certification_status is not supported.' };
    }
    certificationStatus = raw.certification_status as GuidanceChatStatus;
  }

  const routes: GuidanceRouteId[] = [];
  if (raw.routes !== undefined) {
    if (!Array.isArray(raw.routes) || raw.routes.length > GUIDANCE_CONTEXT_LIMITS.maxRoutes) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.routes is invalid.' };
    }
    for (const item of raw.routes) {
      if (typeof item !== 'string' || !(GUIDANCE_ROUTE_IDS as readonly string[]).includes(item)) {
        return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.routes contains an unsupported route.' };
      }
      if (!routes.includes(item as GuidanceRouteId)) routes.push(item as GuidanceRouteId);
    }
  }

  const standardIds: string[] = [];
  if (raw.standard_ids !== undefined) {
    if (!Array.isArray(raw.standard_ids) || raw.standard_ids.length > GUIDANCE_CONTEXT_LIMITS.maxStandardIds) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.standard_ids is invalid.' };
    }
    for (const item of raw.standard_ids) {
      if (!isUuid(item)) {
        return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.standard_ids must contain valid ids.' };
      }
      if (!standardIds.includes(item)) standardIds.push(item);
    }
  }

  const limitations: string[] = [];
  if (raw.limitations !== undefined) {
    if (!Array.isArray(raw.limitations) || raw.limitations.length > GUIDANCE_CONTEXT_LIMITS.maxLimitations) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.limitations is invalid.' };
    }
    for (const item of raw.limitations) {
      const text = cleanText(item, 0, GUIDANCE_CONTEXT_LIMITS.maxText);
      if (text === null) {
        return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context.limitations contains invalid text.' };
      }
      if (text.length > 0 && !limitations.includes(text)) limitations.push(text);
    }
  }

  if (!sessionId && !product) {
    return { ok: false, code: 'INVALID_PAYLOAD', message: 'guidance_context needs a saved session id or product details.' };
  }

  return {
    ok: true,
    value: { sessionId, product, role, market, certificationStatus, routes, standardIds, limitations },
  };
}

/**
 * Converts the validated internal context to the snake_case wire payload the
 * Edge Function parser accepts. Only these fields are ever sent; standard
 * metadata, source text and regulatory claims are never included.
 */
export function serializeGuidanceContextInput(input: GuidanceChatContextInput): Record<string, unknown> {
  return {
    session_id: input.sessionId,
    product: input.product
      ? {
          name: input.product.name,
          description: input.product.description,
          category: input.product.category,
          category_confirmed: input.product.categoryConfirmed,
          attributes: { ...input.product.attributes },
          attribute_sources: { ...input.product.attributeSources },
        }
      : null,
    role: input.role,
    market: input.market,
    certification_status: input.certificationStatus,
    routes: [...input.routes],
    standard_ids: [...input.standardIds],
    limitations: [...input.limitations],
  };
}

/** Categories accepted by the database guidance_sessions check constraint. */
export const SUPPORTED_GUIDANCE_CATEGORIES: readonly ProductCategoryId[] = PRODUCT_CATEGORY_IDS;
