/**
 * Product branding for Milestone 8.
 *
 * Internal identifiers (Supabase project, Edge Functions, storage keys) keep
 * their earlier names so existing data and deployment settings stay intact.
 */
export const APP_NAME = 'BIS SmartAssist';
export const APP_TAGLINE = 'Standards. Certification. Intelligence.';
export const APP_DESCRIPTION =
  'Your intelligent assistant for Indian Standards, certification guidance and BIS services.';
export const INDEPENDENCE_DISCLAIMER =
  'BIS SmartAssist is an independent academic project. It is not affiliated with or endorsed by the Bureau of Indian Standards (BIS).';

const LEGACY_BRAND_PATTERN = /(?<![A-Za-z0-9_./-])Manak\s*Mitra(?![A-Za-z0-9_./])/gi;
const LEGACY_BRAND_UPPER_PATTERN = /(?<![A-Za-z0-9_./-])MANAK\s*MITRA(?![A-Za-z0-9_./])/g;

/**
 * Replaces the old product name in stored display text while leaving URLs and
 * internal identifiers unchanged.
 */
export function normalizeLegacyBrandText(input: string): string {
  if (!input) return input;
  return input.replace(LEGACY_BRAND_UPPER_PATTERN, 'BIS SMARTASSIST').replace(LEGACY_BRAND_PATTERN, APP_NAME);
}

/** True for both current and old original-guide citation notes. */
export function isOriginalGuideNote(note: string | undefined): boolean {
  return /(?:manak\s*mitra|bis\s+smartassist)\s+original\s+guide/i.test(note ?? '');
}
