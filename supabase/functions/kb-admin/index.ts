import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  createKbAdminHandler,
  parseAllowedOrigins,
  parseWriteEnabledFlag,
} from './handler.ts';
import { createSupabaseKbStore } from './store-supabase.ts';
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
function readKeyEnv(
  directNames: string[],
  jsonNames: string[],
  label: string,
): string {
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
const allowedOrigins = parseAllowedOrigins(Deno.env.get('KB_ALLOWED_ORIGINS') ?? '');
// Writes stay blocked unless the secret flag is explicitly set to true.
const writesEnabled = parseWriteEnabledFlag(Deno.env.get('KB_ADMIN_WRITE_ENABLED'));
const ingestEnabled = parseWriteEnabledFlag(Deno.env.get('KB_INGEST_ENABLED'));
const workerSecret = (Deno.env.get('KB_WORKER_SECRET') ?? '').trim();
const kbIngestUrl = supabaseUrl + '/functions/v1/kb-ingest';
const kbEmbedUrl = supabaseUrl + '/functions/v1/kb-embed';

async function dispatchIngest(runId: string): Promise<{ ok: boolean; code?: string }> {
  if (workerSecret.length === 0) return { ok: false, code: 'WORKER_NOT_CONFIGURED' };
  try {
    const response = await fetch(kbIngestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        'x-kb-worker-secret': workerSecret,
      },
      body: JSON.stringify({ run_id: runId }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 202) return { ok: true };
    if (response.status === 503) {
      try {
        const parsed: unknown = await response.json();
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const errorRecord = (parsed as Record<string, unknown>).error;
          if (
            errorRecord &&
            typeof errorRecord === 'object' &&
            !Array.isArray(errorRecord) &&
            (errorRecord as Record<string, unknown>).code === 'INGEST_DISABLED'
          ) {
            return { ok: false, code: 'INGEST_DISABLED' };
          }
        }
      } catch {
        // Fall through to the generic rejection code.
      }
    }
    return { ok: false, code: 'WORKER_REJECTED' };
  } catch {
    return { ok: false, code: 'WORKER_UNAVAILABLE' };
  }
}

async function dispatchEmbed(limit?: number): Promise<{
  ok: boolean;
  code?: string;
  data?: Record<string, unknown>;
}> {
  if (workerSecret.length === 0) return { ok: false, code: 'WORKER_NOT_CONFIGURED' };
  try {
    const response = await fetch(kbEmbedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        'x-kb-worker-secret': workerSecret,
      },
      body: JSON.stringify(limit === undefined ? {} : { limit }),
      signal: AbortSignal.timeout(90000),
    });
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    if (response.ok && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if (record.ok === true && record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
        return { ok: true, data: record.data as Record<string, unknown> };
      }
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const errorRecord = (parsed as Record<string, unknown>).error;
      if (errorRecord && typeof errorRecord === 'object' && !Array.isArray(errorRecord)) {
        const code = (errorRecord as Record<string, unknown>).code;
        if (code === 'AI_NOT_CONFIGURED') return { ok: false, code: 'AI_NOT_CONFIGURED' };
      }
    }
    if (response.status === 401 || response.status === 503) return { ok: false, code: 'WORKER_UNAVAILABLE' };
    return { ok: false, code: 'WORKER_REJECTED' };
  } catch {
    return { ok: false, code: 'WORKER_UNAVAILABLE' };
  }
}

const authOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

// User tokens are checked with Supabase Auth through the public client only.
const authClient = createClient(supabaseUrl, anonKey, authOptions);
// The service-role client is used only after the token and role checks pass.
const serviceClient = createClient(supabaseUrl, serviceRoleKey, authOptions);
const store = createSupabaseKbStore(serviceClient);

const handler = createKbAdminHandler({
  store,
  allowedOrigins,
  writesEnabled,
  ingestEnabled,
  dispatchIngest,
  dispatchEmbed,
  verifyAccessToken: async (token: string) => {
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user || !isValidUuid(data.user.id)) return null;
    if (data.user.is_anonymous === true) return null;
    return { userId: data.user.id };
  },
  now: () => new Date(),
  logError: (event) => {
    // Safe structured logs only. Never log tokens, headers, or request bodies.
    console.error(JSON.stringify(event));
  },
});

Deno.serve(handler);
