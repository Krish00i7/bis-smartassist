import { normalizeLegacyBrandText } from './brand';
import type {
  AiBasis,
  CollectionBasis,
  KbSource,
  KbSourcePathRow,
  PathStatus,
  PublicAccessStatus,
  SourceStatus,
} from './kbAdmin';

/**
 * Shared labels, form values, and validation helpers for the Knowledge Base
 * admin interface. All records come from the kb-admin Edge Function. Nothing
 * here reads or writes localStorage.
 *
 * The storage key below is kept only so sign-out can remove old browser-local
 * draft records from earlier builds. It is never read or written as data.
 */

export const KNOWLEDGE_SOURCES_STORAGE_KEY = 'manakmitra:v1:kb-admin-sources';

export const SOURCE_STATUS_LABELS: Record<SourceStatus, string> = {
  draft: 'Draft',
  approved: 'Approved',
  paused: 'Paused',
};

export const PATH_STATUS_LABELS: Record<PathStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const PUBLIC_ACCESS_LABELS: Record<PublicAccessStatus, string> = {
  not_checked: 'Not checked',
  verified: 'Verified',
  blocked: 'Blocked',
};

export const COLLECTION_BASIS_LABELS: Record<CollectionBasis, string> = {
  not_established: 'Not established',
  written_permission: 'Written permission',
  terms_allow_collection: 'Terms allow collection',
  legal_advice: 'Legal advice',
};

export const AI_BASIS_LABELS: Record<AiBasis, string> = {
  not_established: 'Not established',
  written_permission: 'Written permission',
  terms_allow_ai_processing: 'Terms allow AI processing',
  legal_advice: 'Legal advice',
};

export const COLLECTION_BASIS_OPTIONS: { value: CollectionBasis; label: string }[] = (
  Object.keys(COLLECTION_BASIS_LABELS) as CollectionBasis[]
).map((value) => ({ value, label: COLLECTION_BASIS_LABELS[value] }));

export const AI_BASIS_OPTIONS: { value: AiBasis; label: string }[] = (
  Object.keys(AI_BASIS_LABELS) as AiBasis[]
).map((value) => ({ value, label: AI_BASIS_LABELS[value] }));

export const BIS_ORIGIN = 'https://www.bis.gov.in';

/* -------------------------------------------------------------------------- */
/* Date display helpers (never rewrite stored timestamps)                     */
/* -------------------------------------------------------------------------- */

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function dateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  return match ? match[1] : '';
}

export function dateInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/* -------------------------------------------------------------------------- */
/* Source details form                                                        */
/* -------------------------------------------------------------------------- */

export interface SourceDetailsValues {
  name: string;
  attributionName: string;
  attributionText: string;
  termsUrl: string;
  reviewNote: string;
}

export type SourceDetailsField = keyof SourceDetailsValues;
export type SourceDetailsErrors = Partial<Record<SourceDetailsField, string>>;

export function emptySourceDetails(): SourceDetailsValues {
  return {
    name: '',
    attributionName: '',
    attributionText: '',
    termsUrl: '',
    reviewNote: '',
  };
}

export function sourceDetailsFromSource(source: KbSource): SourceDetailsValues {
  return {
    name: normalizeLegacyBrandText(source.name),
    attributionName: normalizeLegacyBrandText(source.attribution_name),
    attributionText: normalizeLegacyBrandText(source.attribution_text),
    termsUrl: source.terms_url,
    reviewNote: normalizeLegacyBrandText(source.review_note),
  };
}

export function isValidHttpsUrl(value: string): boolean {
  if (!value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0 && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function validateSourceDetails(values: SourceDetailsValues): {
  errors: SourceDetailsErrors;
  value: SourceDetailsValues | null;
} {
  const errors: SourceDetailsErrors = {};

  const name = values.name.trim();
  if (name.length < 2) errors.name = 'Enter a source name with at least 2 characters.';
  else if (name.length > 80) errors.name = 'Use 80 characters or fewer.';

  const attributionName = values.attributionName.trim();
  if (attributionName.length > 120) errors.attributionName = 'Use 120 characters or fewer.';

  const attributionText = values.attributionText.trim();
  if (attributionText.length > 500) errors.attributionText = 'Use 500 characters or fewer.';

  const termsUrl = values.termsUrl.trim();
  if (termsUrl.length > 500) {
    errors.termsUrl = 'Use 500 characters or fewer.';
  } else if (termsUrl && !isValidHttpsUrl(termsUrl)) {
    errors.termsUrl = 'Enter a valid https URL for the terms or copyright page.';
  }

  const reviewNote = values.reviewNote.trim();
  if (reviewNote.length > 1000) errors.reviewNote = 'Use 1000 characters or fewer.';

  if (Object.keys(errors).length > 0) return { errors, value: null };
  return {
    errors: {},
    value: { name, attributionName, attributionText, termsUrl, reviewNote },
  };
}

/* -------------------------------------------------------------------------- */
/* Canonical path validation                                                  */
/* -------------------------------------------------------------------------- */

const SEGMENT_PATTERN = /^[A-Za-z0-9._~-]+$/;

/**
 * Client-side check for a canonical path on https://www.bis.gov.in. The server
 * repeats every check before storing a path.
 */
export function validateCanonicalPath(raw: string): { path: string | null; error: string | null } {
  const value = raw.trim();
  if (!value) return { path: null, error: 'Enter a path, for example /consumer-overview.' };
  if (value.length > 2500) return { path: null, error: 'Use 2500 characters or fewer.' };
  if (/\s/.test(value)) return { path: null, error: 'Remove spaces from the path.' };
  if (value.includes('\\')) return { path: null, error: 'Remove backslashes from the path.' };
  if (value.includes('?') || value.includes('#')) {
    return { path: null, error: 'Remove the query string or fragment. Use the plain path only.' };
  }
  if (value.includes('%')) {
    return { path: null, error: 'Use plain ASCII path characters. Do not use percent encoding.' };
  }

  let rawPath: string;
  if (value.startsWith('/')) {
    rawPath = value;
  } else if (value === BIS_ORIGIN) {
    rawPath = '/';
  } else if (value.startsWith(`${BIS_ORIGIN}/`)) {
    rawPath = value.slice(BIS_ORIGIN.length);
  } else if (/^https?:\/\//i.test(value)) {
    return { path: null, error: 'Only paths on https://www.bis.gov.in are allowed.' };
  } else {
    return { path: null, error: 'Start the path with /.' };
  }

  if (rawPath === '/') return { path: '/', error: null };
  if (rawPath.length > 2000) return { path: null, error: 'Use 2000 characters or fewer.' };

  // BIS URLs often end with a slash. Keep one trailing slash, but reject duplicate segments.
  const hasTrailingSlash = rawPath.endsWith('/');
  const segmentBody = hasTrailingSlash ? rawPath.slice(1, -1) : rawPath.slice(1);
  const segments = segmentBody.split('/');
  if (segments.some((segment) => segment.length === 0)) {
    return { path: null, error: 'Remove empty path segments (double slashes).' };
  }
  for (const segment of segments) {
    if (segment === '.' || segment === '..') {
      return { path: null, error: 'Dot segments (.) and (..) are not allowed.' };
    }
    if (!SEGMENT_PATTERN.test(segment)) {
      return { path: null, error: 'Use only letters, numbers, dots, dashes, underscores, and tildes.' };
    }
    if (segment.toLowerCase().endsWith('.pdf')) {
      return { path: null, error: 'PDF paths are not allowed.' };
    }
  }

  const canonical = `/${segments.join('/')}${hasTrailingSlash ? '/' : ''}`;
  if (canonical.length > 300) return { path: null, error: 'Use 300 characters or fewer.' };
  return { path: canonical, error: null };
}

/* -------------------------------------------------------------------------- */
/* Path approval checks                                                       */
/* -------------------------------------------------------------------------- */

export interface ApprovalIssue {
  code: string;
  label: string;
}

export function hasCollectionEvidence(path: KbSourcePathRow): boolean {
  return (
    path.collection_permission_basis !== 'not_established' &&
    path.collection_permission_reference.trim().length >= 10 &&
    path.collection_permission_recorded_at !== null
  );
}

export function hasAiEvidence(path: KbSourcePathRow): boolean {
  return (
    path.ai_processing_permission_basis !== 'not_established' &&
    path.ai_processing_permission_reference.trim().length >= 10 &&
    path.ai_processing_permission_recorded_at !== null
  );
}

export function isCollectionVerified(path: KbSourcePathRow): boolean {
  return Boolean(path.collection_evidence_verified_by && path.collection_evidence_verified_at);
}

export function isAiVerified(path: KbSourcePathRow): boolean {
  return Boolean(path.ai_evidence_verified_by && path.ai_evidence_verified_at);
}

export function isPublicAccessVerified(path: KbSourcePathRow): boolean {
  return (
    path.public_access_status === 'verified' &&
    path.public_access_checked_at !== null &&
    path.public_access_verified_by !== null
  );
}

/** Missing approval requirements, matching the server's approval checks. */
export function pathApprovalIssues(path: KbSourcePathRow): ApprovalIssue[] {
  const issues: ApprovalIssue[] = [];
  if (!isPublicAccessVerified(path)) {
    issues.push({
      code: 'PUBLIC_ACCESS_NOT_VERIFIED',
      label: 'Public access is not verified.',
    });
  }
  if (!hasCollectionEvidence(path)) {
    issues.push({
      code: 'COLLECTION_PERMISSION_EVIDENCE_INCOMPLETE',
      label:
        'Collection permission evidence is incomplete. Record a basis, a reference of at least 10 characters, and a recorded date.',
    });
  } else if (!isCollectionVerified(path)) {
    issues.push({
      code: 'COLLECTION_PERMISSION_NOT_VERIFIED',
      label: 'Collection permission evidence has not been verified by an admin.',
    });
  }
  if (!hasAiEvidence(path)) {
    issues.push({
      code: 'AI_PROCESSING_PERMISSION_EVIDENCE_INCOMPLETE',
      label:
        'AI-processing permission evidence is incomplete. Record a basis, a reference of at least 10 characters, and a recorded date.',
    });
  } else if (!isAiVerified(path)) {
    issues.push({
      code: 'AI_PROCESSING_PERMISSION_NOT_VERIFIED',
      label: 'AI-processing permission evidence has not been verified by an admin.',
    });
  }
  return issues;
}

export function bisPathUrl(path: string): string {
  return `${BIS_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
}
