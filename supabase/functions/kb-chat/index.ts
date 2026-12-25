import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_EMBEDDING_MODEL,
  createGeminiClient,
} from '../_shared/gemini.ts';
import { createKbChatHandler } from './handler.ts';
import { createSupabaseKbChatStore } from './store-supabase.ts';
import { isValidUuid } from './validation.ts';

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value || value.trim().length === 0) {
    throw new Error('Missing required Edge Function secret: ' + name);
  }
  return value.trim();
}

// Supabase Edge Functions provide either legacy key names or the new JSON key
// dictionaries, depending on project settings. Read names only; never log values.
function readKeyEnv(directNames: string[], jsonNames: string[], label: string): string {
  for (const name of directNames) {
    const value = Deno.env.get(name);
    if (value && value.trim().length > 0) return value.trim();
  }
  for (const name of jsonNames) {
    const raw = Deno.env.get(name);
    if (!raw || raw.trim().length === 0) continue;
    const trimmed = raw.trim();
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        const preferred =
          typeof record.default === 'string' && record.default.trim().length > 0
            ? record.default.trim()
            : undefined;
        if (preferred) return preferred;
        for (const value of Object.values(record)) {
          if (typeof value === 'string' && value.trim().length > 0) return value.trim();
        }
      }
    } catch {
      // Not JSON. Fall back to a plain key value below.
    }
    if (!trimmed.startsWith('{')) return trimmed;
  }
  throw new Error('Missing required Edge Function credential: ' + label);
}

function parseBooleanFlag(value: string | undefined, fallback: boolean): boolean {
  if (typeof value !== 'string' || value.trim().length === 0) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return fallback;
}

function readNumberEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Deno.env.get(name);
  if (!raw || raw.trim().length === 0) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseAllowedOrigins(value: string): string[] {
  const out: string[] = [];
  for (const part of value.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const url = new URL(trimmed);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
      if (url.username || url.password || url.search || url.hash) continue;
      if (!out.includes(url.origin)) out.push(url.origin);
    } catch {
      // Ignore malformed origins.
    }
  }
  return out;
}

const supabaseUrl = requireEnv('SUPABASE_URL');
const anonKey = readKeyEnv(
  ['SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY'],
  ['SUPABASE_PUBLISHABLE_KEYS'],
  'anonymous or publishable key',
);
const serviceRoleKey = readKeyEnv(
  ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'],
  ['SUPABASE_SECRET_KEYS'],
  'service role or secret key',
);

const authOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

const authClient = createClient(supabaseUrl, anonKey, authOptions);
const serviceClient = createClient(supabaseUrl, serviceRoleKey, authOptions);
const store = createSupabaseKbChatStore(serviceClient);

const gemini = createGeminiClient({
  apiKey: (Deno.env.get('GEMINI_API_KEY') ?? '').trim(),
  embeddingModel: (Deno.env.get('GEMINI_EMBEDDING_MODEL') ?? DEFAULT_EMBEDDING_MODEL).trim(),
  chatModel: (Deno.env.get('GEMINI_CHAT_MODEL') ?? DEFAULT_CHAT_MODEL).trim(),
});

const handler = createKbChatHandler({
  store,
  gemini,
  allowedOrigins: parseAllowedOrigins(Deno.env.get('KB_ALLOWED_ORIGINS') ?? ''),
  config: {
    includeSynthetic: parseBooleanFlag(Deno.env.get('KB_CHAT_INCLUDE_SYNTHETIC'), false),
    topK: Math.round(readNumberEnv('KB_CHAT_TOP_K', 6, 1, 10)),
    minSimilarity: readNumberEnv('KB_CHAT_MIN_SIMILARITY', 0.40, 0, 1),
    maxHistoryMessages: Math.round(readNumberEnv('KB_CHAT_MAX_HISTORY', 6, 0, 12)),
    now: () => new Date(),
  },
  verifyAccessToken: async (token: string) => {
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user || !isValidUuid(data.user.id)) return null;
    if (data.user.is_anonymous === true) return null;
    return { userId: data.user.id };
  },
  logError: (event) => {
    // Safe structured logs only. Never log tokens, headers, or chat content.
    console.error(JSON.stringify(event));
  },
});

Deno.serve(handler);
