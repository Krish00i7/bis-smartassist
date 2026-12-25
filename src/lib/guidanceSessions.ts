import { getSupabaseClient, supabaseConfigError } from './supabase';
import type { GuidanceInput, GuidanceResult } from './certificationGuidance';
import type { GuidanceNeed } from './certificationGuidance';

/**
 * Saved guidance sessions for the signed-in user.
 * All reads and writes use the browser Supabase client with Row Level Security.
 * The database policy allows a user to access only rows where user_id = auth.uid().
 */

export interface GuidanceSessionRow {
  id: string;
  user_id: string;
  product_name: string;
  product_category: GuidanceInput['productCategory'];
  entity_role: GuidanceInput['entityRole'];
  intended_market: GuidanceInput['intendedMarket'];
  certification_status: GuidanceInput['certificationStatus'];
  guidance_needs: GuidanceNeed[];
  result: GuidanceResult;
  checklist_progress: Record<string, boolean>;
  created_at: string;
  updated_at: string;
}

export type GuidanceSessionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function failure<T>(error: string): GuidanceSessionResult<T> {
  return { ok: false, error };
}

function errorMessage(error: { message?: string } | null, fallback: string): string {
  const message = (error?.message ?? '').trim();
  if (!message) return fallback;
  if (/row-level security/i.test(message)) {
    return 'You do not have permission to access this guidance session.';
  }
  return message.slice(0, 240);
}

function cleanProgress(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof key === 'string' && typeof entry === 'boolean') out[key] = entry;
  }
  return out;
}

function mapSessionRow(row: Record<string, unknown>): GuidanceSessionRow | null {
  if (typeof row.id !== 'string' || typeof row.user_id !== 'string') return null;
  const result =
    row.result && typeof row.result === 'object' && !Array.isArray(row.result)
      ? (row.result as GuidanceResult)
      : null;
  if (!result) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    product_name: typeof row.product_name === 'string' ? row.product_name : '',
    product_category: row.product_category as GuidanceInput['productCategory'],
    entity_role: row.entity_role as GuidanceInput['entityRole'],
    intended_market: row.intended_market as GuidanceInput['intendedMarket'],
    certification_status: row.certification_status as GuidanceInput['certificationStatus'],
    guidance_needs: Array.isArray(row.guidance_needs)
      ? (row.guidance_needs.filter((item): item is GuidanceNeed => typeof item === 'string') as GuidanceNeed[])
      : [],
    result,
    checklist_progress: cleanProgress(row.checklist_progress),
    created_at: typeof row.created_at === 'string' ? row.created_at : '',
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : '',
  };
}

export async function listGuidanceSessionsForUser(
  userId: string,
): Promise<GuidanceSessionResult<GuidanceSessionRow[]>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  if (!userId) return failure('Sign in to load saved guidance sessions.');
  try {
    const { data, error } = await client
      .from('guidance_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(30);
    if (error) return failure(errorMessage(error, 'Could not load saved guidance sessions.'));
    const rows = Array.isArray(data) ? data : [];
    const sessions = rows
      .map((row) => mapSessionRow(row as Record<string, unknown>))
      .filter((row): row is GuidanceSessionRow => row !== null);
    return { ok: true, data: sessions };
  } catch (error) {
    return failure(
      error instanceof Error ? error.message.slice(0, 240) : 'Could not load saved guidance sessions.',
    );
  }
}

export async function saveGuidanceSession(input: {
  userId: string;
  form: GuidanceInput;
  result: GuidanceResult;
  checklistProgress: Record<string, boolean>;
}): Promise<GuidanceSessionResult<GuidanceSessionRow>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  if (!input.userId) return failure('Sign in to save guidance sessions.');
  try {
    const now = new Date().toISOString();
    const { data, error } = await client
      .from('guidance_sessions')
      .insert({
        user_id: input.userId,
        product_name: input.form.productName.trim(),
        product_category: input.form.productCategory,
        entity_role: input.form.entityRole,
        intended_market: input.form.intendedMarket,
        certification_status: input.form.certificationStatus,
        guidance_needs: input.form.guidanceNeeds,
        result: input.result,
        checklist_progress: cleanProgress(input.checklistProgress),
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();
    if (error) return failure(errorMessage(error, 'Could not save this guidance session.'));
    const row = mapSessionRow(data as Record<string, unknown>);
    if (!row) return failure('The saved guidance session could not be read. Try again.');
    return { ok: true, data: row };
  } catch (error) {
    return failure(
      error instanceof Error ? error.message.slice(0, 240) : 'Could not save this guidance session.',
    );
  }
}

export async function updateGuidanceSessionProgress(input: {
  sessionId: string;
  checklistProgress: Record<string, boolean>;
}): Promise<GuidanceSessionResult<GuidanceSessionRow>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { data, error } = await client
      .from('guidance_sessions')
      .update({
        checklist_progress: cleanProgress(input.checklistProgress),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.sessionId)
      .select('*')
      .single();
    if (error) return failure(errorMessage(error, 'Could not update checklist progress.'));
    const row = mapSessionRow(data as Record<string, unknown>);
    if (!row) return failure('The saved guidance session could not be read. Try again.');
    return { ok: true, data: row };
  } catch (error) {
    return failure(
      error instanceof Error ? error.message.slice(0, 240) : 'Could not update checklist progress.',
    );
  }
}

export async function deleteGuidanceSession(
  sessionId: string,
): Promise<GuidanceSessionResult<true>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { error } = await client.from('guidance_sessions').delete().eq('id', sessionId);
    if (error) return failure(errorMessage(error, 'Could not delete this guidance session.'));
    return { ok: true, data: true };
  } catch (error) {
    return failure(
      error instanceof Error ? error.message.slice(0, 240) : 'Could not delete this guidance session.',
    );
  }
}
