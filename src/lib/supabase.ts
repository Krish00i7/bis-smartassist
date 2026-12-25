import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase client for the EXISTING project.
 *
 * Public configuration comes from Vite environment variables:
 *   VITE_SUPABASE_URL               – Supabase Project URL
 *   VITE_SUPABASE_ANON_KEY          – publishable / anon public key (preferred name)
 *   VITE_SUPABASE_PUBLISHABLE_KEY   – alternative name for the same public key
 *
 * Only a publishable (anon) key may be used in the browser. A secret key or
 * service-role key is rejected so it can never be sent from the frontend.
 */

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  ''
).trim();

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/** True when the supplied key looks like a secret / service-role key. */
function isPrivilegedKey(key: string): boolean {
  if (!key) return false;
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { role?: string };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

const urlValid = isValidHttpUrl(supabaseUrl);
const privilegedKey = isPrivilegedKey(supabaseKey);

export const isSupabaseConfigured = Boolean(urlValid && supabaseKey && !privilegedKey);

export const supabaseConfigError: string | null = privilegedKey
  ? 'A secret or service-role key was found in the frontend environment. Remove it and use the publishable (anon) public key only.'
  : !supabaseUrl || !supabaseKey
    ? 'Supabase is not configured. Add VITE_SUPABASE_URL and the publishable key as VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY), then restart the dev server.'
    : !urlValid
      ? 'VITE_SUPABASE_URL is not a valid URL. Check the Supabase Project URL.'
      : null;

/** Public project URL and publishable key for direct Edge Function calls. Never log or display these values. */
export function getSupabasePublicConfig(): { url: string; publishableKey: string } | null {
  if (!isSupabaseConfigured) return null;
  return { url: supabaseUrl.replace(/\/+$/, ''), publishableKey: supabaseKey };
}

let client: SupabaseClient | null = null;

/** Returns the shared client for the existing Supabase project, or null when not configured. */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}
