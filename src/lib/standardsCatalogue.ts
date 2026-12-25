import { getSupabaseClient, supabaseConfigError } from './supabase';

/**
 * Standards catalogue access through Supabase Row Level Security.
 * - Authenticated users can read rows with review_status = 'published'.
 * - Administrators (profiles.role = admin) can read and manage all rows.
 * No service-role key is used in the browser.
 */

export const STANDARD_CATEGORIES = [
  'Electronics & IT',
  'Construction & Materials',
  'Food Products',
  'Electrical Equipment',
  'Consumer Products',
  'Jewellery',
  'Industrial Equipment',
  'Safety Products',
] as const;

export type StandardCategory = (typeof STANDARD_CATEGORIES)[number];
export type StandardStatus = 'published' | 'withdrawn' | 'superseded';
export type ReviewStatus = 'draft' | 'published' | 'archived';

export interface StandardRecord {
  id: string;
  is_number: string;
  title: string;
  publication_year: number;
  category: StandardCategory;
  description: string;
  standard_status: StandardStatus;
  official_reference_url: string;
  last_verified_at: string | null;
  review_status: ReviewStatus;
  verified_by: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export const STANDARD_STATUS_LABELS: Record<StandardStatus, string> = {
  published: 'Published',
  withdrawn: 'Withdrawn',
  superseded: 'Superseded',
};

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  draft: 'Draft',
  published: 'Published',
  archived: 'Archived',
};

export const LIMITED_CATALOGUE_TITLE = 'Limited catalogue — not the complete BIS database';

export const LIMITED_CATALOGUE_TEXT =
  'This catalogue lists a small set of Indian Standards with metadata checked on the BIS Standards Portal. It is not the complete BIS database. Open the official BIS link on each record for the full text, amendments and current status.';

export interface CatalogueInput {
  is_number: string;
  title: string;
  publication_year: number;
  category: StandardCategory;
  description: string;
  standard_status: StandardStatus;
  official_reference_url: string;
  last_verified_at: string | null;
  review_status: ReviewStatus;
}

export type CatalogueResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function failure<T>(error: string): CatalogueResult<T> {
  return { ok: false, error };
}

function errorMessage(error: { message?: string } | null, fallback: string): string {
  const message = (error?.message ?? '').trim();
  if (!message) return fallback;
  if (/row-level security/i.test(message)) {
    return 'You do not have permission for this action. Administrator access is required.';
  }
  if (/duplicate key/i.test(message)) {
    return 'A catalogue record with this IS number already exists.';
  }
  return message.slice(0, 240);
}

export async function fetchPublishedStandards(): Promise<CatalogueResult<StandardRecord[]>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { data, error } = await client
      .from('standards_catalogue')
      .select('*')
      .eq('review_status', 'published')
      .order('category', { ascending: true })
      .order('is_number', { ascending: true });
    if (error) return failure(errorMessage(error, 'Could not load the standards catalogue.'));
    return { ok: true, data: (data as StandardRecord[] | null) ?? [] };
  } catch (error) {
    return failure(error instanceof Error ? error.message.slice(0, 240) : 'Could not load the standards catalogue.');
  }
}

export async function fetchPublishedStandard(id: string): Promise<CatalogueResult<StandardRecord | null>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { data, error } = await client
      .from('standards_catalogue')
      .select('*')
      .eq('id', id)
      .eq('review_status', 'published')
      .maybeSingle();
    if (error) return failure(errorMessage(error, 'Could not load this standard.'));
    return { ok: true, data: (data as StandardRecord | null) ?? null };
  } catch (error) {
    return failure(error instanceof Error ? error.message.slice(0, 240) : 'Could not load this standard.');
  }
}

/** Admin only. RLS returns all rows for an administrator and none extra for other users. */
export async function listAllStandardsForAdmin(): Promise<CatalogueResult<StandardRecord[]>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { data, error } = await client
      .from('standards_catalogue')
      .select('*')
      .order('category', { ascending: true })
      .order('is_number', { ascending: true });
    if (error) return failure(errorMessage(error, 'Could not load catalogue records.'));
    return { ok: true, data: (data as StandardRecord[] | null) ?? [] };
  } catch (error) {
    return failure(error instanceof Error ? error.message.slice(0, 240) : 'Could not load catalogue records.');
  }
}

export async function createStandardRecord(
  input: CatalogueInput,
  userId: string,
): Promise<CatalogueResult<StandardRecord>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const now = new Date().toISOString();
    const { data, error } = await client
      .from('standards_catalogue')
      .insert({
        ...input,
        verified_by: input.last_verified_at ? userId : null,
        created_by: userId,
        updated_by: userId,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();
    if (error) return failure(errorMessage(error, 'Could not create the catalogue record.'));
    return { ok: true, data: data as StandardRecord };
  } catch (error) {
    return failure(error instanceof Error ? error.message.slice(0, 240) : 'Could not create the catalogue record.');
  }
}

export async function updateStandardRecord(
  id: string,
  input: CatalogueInput,
  userId: string,
): Promise<CatalogueResult<StandardRecord>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { data, error } = await client
      .from('standards_catalogue')
      .update({
        ...input,
        verified_by: input.last_verified_at ? userId : null,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) return failure(errorMessage(error, 'Could not update the catalogue record.'));
    return { ok: true, data: data as StandardRecord };
  } catch (error) {
    return failure(error instanceof Error ? error.message.slice(0, 240) : 'Could not update the catalogue record.');
  }
}

export async function verifyStandardRecord(
  id: string,
  userId: string,
): Promise<CatalogueResult<StandardRecord>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { data, error } = await client
      .from('standards_catalogue')
      .update({
        last_verified_at: todayIsoDate(),
        verified_by: userId,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) return failure(errorMessage(error, 'Could not verify the catalogue record.'));
    return { ok: true, data: data as StandardRecord };
  } catch (error) {
    return failure(error instanceof Error ? error.message.slice(0, 240) : 'Could not verify the catalogue record.');
  }
}

export async function setStandardReviewStatus(
  record: StandardRecord,
  reviewStatus: ReviewStatus,
  userId: string,
): Promise<CatalogueResult<StandardRecord>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const publish = reviewStatus === 'published';
    const verifiedAt = publish
      ? record.last_verified_at ?? todayIsoDate()
      : record.last_verified_at;
    const { data, error } = await client
      .from('standards_catalogue')
      .update({
        review_status: reviewStatus,
        last_verified_at: verifiedAt,
        verified_by: publish ? record.verified_by ?? userId : record.verified_by,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', record.id)
      .select('*')
      .single();
    if (error) return failure(errorMessage(error, 'Could not change the catalogue visibility.'));
    return { ok: true, data: data as StandardRecord };
  } catch (error) {
    return failure(
      error instanceof Error ? error.message.slice(0, 240) : 'Could not change the catalogue visibility.',
    );
  }
}

export async function deleteStandardRecord(id: string): Promise<CatalogueResult<true>> {
  const client = getSupabaseClient();
  if (!client) return failure(supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { error } = await client.from('standards_catalogue').delete().eq('id', id);
    if (error) return failure(errorMessage(error, 'Could not delete the catalogue record.'));
    return { ok: true, data: true };
  } catch (error) {
    return failure(error instanceof Error ? error.message.slice(0, 240) : 'Could not delete the catalogue record.');
  }
}

export function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatVerifiedDate(value: string | null): string {
  if (!value) return 'Not verified';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function matchesStandardQuery(standard: StandardRecord, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    standard.is_number,
    standard.title,
    standard.category,
    standard.description,
    String(standard.publication_year),
    STANDARD_STATUS_LABELS[standard.standard_status],
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}
