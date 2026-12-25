import { createClient } from 'npm:@supabase/supabase-js@2';
import { DEFAULT_EMBEDDING_MODEL, createGeminiClient } from '../_shared/gemini.ts';
import { createKbEmbedHandler } from './handler.ts';
import { createSupabaseKbEmbedStore } from './store-supabase.ts';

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

function readIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Deno.env.get(name);
  if (!raw || raw.trim().length === 0) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

const supabaseUrl = requireEnv('SUPABASE_URL');
const serviceRoleKey = readKeyEnv(
  ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'],
  ['SUPABASE_SECRET_KEYS'],
  'service role or secret key',
);
const workerSecret = requireEnv('KB_WORKER_SECRET');

const authOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

const serviceClient = createClient(supabaseUrl, serviceRoleKey, authOptions);
const store = createSupabaseKbEmbedStore(serviceClient);

const gemini = createGeminiClient({
  apiKey: (Deno.env.get('GEMINI_API_KEY') ?? '').trim(),
  embeddingModel: (Deno.env.get('GEMINI_EMBEDDING_MODEL') ?? DEFAULT_EMBEDDING_MODEL).trim(),
});

const handler = createKbEmbedHandler({
  store,
  gemini,
  workerSecret,
  config: {
    maxChunks: readIntEnv('KB_EMBED_MAX_CHUNKS', 64, 1, 200),
    batchSize: readIntEnv('KB_EMBED_BATCH_SIZE', 16, 1, 50),
    now: () => new Date(),
  },
  logError: (event) => {
    // Safe structured logs only. Never log tokens, headers, chunk text, or secrets.
    console.error(JSON.stringify(event));
  },
});

Deno.serve(handler);
