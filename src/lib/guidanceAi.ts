import { getSupabaseClient, getSupabasePublicConfig, supabaseConfigError } from './supabase';
import {
  analyzeProductBuiltIn,
  cleanProductDescription,
  sanitizeStoredProfile,
  type ProductCategoryId,
  type ProductProfile,
} from './icge/productProfile.ts';

/**
 * Client for AI product understanding through the kb-guidance Edge Function.
 * The function name can be overridden for a preview deployment with
 * VITE_KB_GUIDANCE_FUNCTION. No AI credentials are present in this file.
 *
 * Requests happen only when the user clicks "Analyse product". Results are
 * cached in memory for the same description and category, with one retry on
 * a network or temporary server failure. Any failure returns ok:false so the
 * wizard keeps working with built-in product understanding.
 */

export type GuidanceAiResult =
  | { ok: true; profile: ProductProfile; cached: boolean }
  | { ok: false; code: string; message: string };

function functionName(): string {
  const configured = (import.meta.env.VITE_KB_GUIDANCE_FUNCTION ?? '').trim();
  return configured || 'kb-guidance';
}

const cache = new Map<string, ProductProfile>();
const MAX_CACHE_ENTRIES = 20;

function cacheKey(description: string, category: ProductCategoryId | null): string {
  return `${description.toLowerCase()}|${category ?? ''}`;
}

async function requestOnce(
  url: string,
  publishableKey: string,
  token: string,
  description: string,
  category: ProductCategoryId | null,
): Promise<{ status: number; body: unknown; networkError: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: publishableKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'analyze',
        product_description: description,
        selected_category: category,
      }),
      signal: controller.signal,
    });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, body, networkError: false };
  } catch {
    return { status: 0, body: null, networkError: true };
  } finally {
    clearTimeout(timer);
  }
}

export async function analyzeProductWithAi(
  rawDescription: string,
  selectedCategory: ProductCategoryId | null,
): Promise<GuidanceAiResult> {
  const description = cleanProductDescription(rawDescription);
  if (description.length < 2) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Enter a product description first.' };
  }
  const key = cacheKey(description, selectedCategory);
  const cached = cache.get(key);
  if (cached) return { ok: true, profile: cached, cached: true };

  const client = getSupabaseClient();
  const config = getSupabasePublicConfig();
  if (!client || !config) {
    return { ok: false, code: 'NOT_CONFIGURED', message: supabaseConfigError ?? 'Supabase is not configured.' };
  }
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  const token = sessionData.session?.access_token;
  if (sessionError || !token) {
    return { ok: false, code: 'NO_SESSION', message: 'Sign in for AI product understanding, or continue manually.' };
  }

  const url = `${config.url}/functions/v1/${functionName()}`;
  let result = await requestOnce(url, config.publishableKey, token, description, selectedCategory);
  if (result.networkError || result.status === 502 || result.status === 503 || result.status === 504) {
    // One retry for a temporary failure or timeout. The server also caches duplicates briefly.
    result = await requestOnce(url, config.publishableKey, token, description, selectedCategory);
  }
  if (result.networkError) {
    return { ok: false, code: 'NETWORK_ERROR', message: 'AI product understanding could not be reached. Continue manually.' };
  }
  const body = typeof result.body === 'object' && result.body !== null ? (result.body as Record<string, unknown>) : null;
  if (result.status !== 200 || !body || body.ok !== true) {
    const errorRecord =
      body && typeof body.error === 'object' && body.error !== null ? (body.error as Record<string, unknown>) : null;
    const code = typeof errorRecord?.code === 'string' ? errorRecord.code : 'AI_UNAVAILABLE';
    const message =
      typeof errorRecord?.message === 'string'
        ? errorRecord.message
        : 'AI product understanding is unavailable. Continue manually.';
    return { ok: false, code, message };
  }
  const data = body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : null;
  const rawProfile = data?.profile;
  // Validate again on the client so a malformed response can never enter state.
  const baseline = analyzeProductBuiltIn(description, { selectedCategory });
  const profile = rawProfile ? sanitizeStoredProfile(rawProfile) : null;
  if (!profile) {
    return { ok: false, code: 'INVALID_RESPONSE', message: 'AI product understanding returned an invalid profile. Continue manually.' };
  }
  const merged: ProductProfile = {
    ...baseline,
    ...profile,
    description,
    source: 'ai',
  };
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (typeof oldest === 'string') cache.delete(oldest);
  }
  cache.set(key, merged);
  return { ok: true, profile: merged, cached: Boolean(data?.cached) };
}
