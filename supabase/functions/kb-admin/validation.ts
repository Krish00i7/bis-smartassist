import { ValidationError } from './errors.ts';
import type { ValidationIssue } from './errors.ts';
import type { AiBasis, CollectionBasis, SourceStatus } from './types.ts';

export function isValidUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isValidHttpsReferenceUrl(value: string, maxLength: number): boolean {
  if (value.length === 0 || value.length > maxLength) return false;
  if (!value.startsWith('https://')) return false;
  if (/[\u0000-\u0020\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0 && !url.username && !url.password;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Canonical path validator (plan section 4). Host is exactly https://www.bis.gov.in.
// ---------------------------------------------------------------------------
export type PathValidationResult = { ok: true; path: string } | { ok: false; code: string };

const SEGMENT_PATTERN = /^[A-Za-z0-9._~-]+$/;
const EXACT_ORIGIN = 'https://www.bis.gov.in';

function hexValue(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

function isRawPathChar(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 45 || // -
    code === 46 || // .
    code === 95 || // _
    code === 126 || // ~
    code === 47 || // /
    code === 37 // %
  );
}

function decodeSegment(raw: string): { ok: true; value: string } | { ok: false; code: string } {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 37) {
      if (i + 2 >= raw.length) return { ok: false, code: 'PATH_INVALID_ENCODING' };
      const hi = hexValue(raw.charCodeAt(i + 1));
      const lo = hexValue(raw.charCodeAt(i + 2));
      if (hi < 0 || lo < 0) return { ok: false, code: 'PATH_INVALID_ENCODING' };
      bytes.push(hi * 16 + lo);
      i += 2;
    } else if (code > 127) {
      return { ok: false, code: 'PATH_INVALID_CHARS' };
    } else {
      bytes.push(code);
    }
  }

  let decoded: string;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return { ok: false, code: 'PATH_INVALID_ENCODING' };
  }

  if (decoded.includes('%')) return { ok: false, code: 'PATH_DOUBLE_ENCODED' };
  for (let i = 0; i < decoded.length; i += 1) {
    const code = decoded.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return { ok: false, code: 'PATH_INVALID_SEGMENT' };
  }
  if (decoded === '.' || decoded === '..') return { ok: false, code: 'PATH_DOT_SEGMENT' };
  if (!SEGMENT_PATTERN.test(decoded)) return { ok: false, code: 'PATH_INVALID_SEGMENT' };
  return { ok: true, value: decoded };
}

export function validateCanonicalPathInput(input: string): PathValidationResult {
  if (typeof input !== 'string' || input.length === 0) return { ok: false, code: 'PATH_REQUIRED' };
  if (input.length > 2500) return { ok: false, code: 'PATH_TOO_LONG' };
  if (input !== input.trim()) return { ok: false, code: 'PATH_INVALID_CHARS' };

  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 32) {
      return { ok: false, code: 'PATH_INVALID_CHARS' };
    }
    if (code === 92) return { ok: false, code: 'PATH_INVALID_CHARS' };
  }
  if (input.includes('?') || input.includes('#')) {
    return { ok: false, code: 'URL_QUERY_OR_FRAGMENT' };
  }

  let rawPath: string;
  if (input.startsWith('/')) {
    rawPath = input;
  } else if (input === EXACT_ORIGIN) {
    rawPath = '/';
  } else if (input.startsWith(EXACT_ORIGIN + '/')) {
    rawPath = input.slice(EXACT_ORIGIN.length);
  } else if (input.startsWith('https://') || input.startsWith('http://')) {
    return { ok: false, code: 'URL_HOST_NOT_ALLOWED' };
  } else {
    return { ok: false, code: 'PATH_NOT_ABSOLUTE' };
  }

  if (rawPath === '/') return { ok: true, path: '/' };
  if (rawPath.length > 2000) return { ok: false, code: 'PATH_TOO_LONG' };

  for (let i = 0; i < rawPath.length; i += 1) {
    if (!isRawPathChar(rawPath.charCodeAt(i))) return { ok: false, code: 'PATH_INVALID_CHARS' };
  }
  // Real BIS URLs often end with a slash. Preserve one trailing slash in the
  // canonical form, but still reject duplicate and empty segments.
  const hasTrailingSlash = rawPath.endsWith('/');
  const segmentBody = hasTrailingSlash ? rawPath.slice(1, -1) : rawPath.slice(1);
  const rawSegments = segmentBody.split('/');
  if (rawSegments.some((segment) => segment.length === 0)) {
    return { ok: false, code: 'PATH_EMPTY_SEGMENT' };
  }

  const decodedSegments: string[] = [];
  for (const segment of rawSegments) {
    const result = decodeSegment(segment);
    if (!result.ok) return result;
    decodedSegments.push(result.value);
  }

  const canonical = '/' + decodedSegments.join('/') + (hasTrailingSlash ? '/' : '');
  if (canonical.length > 300) return { ok: false, code: 'PATH_TOO_LONG' };
  if (!/^\/[A-Za-z0-9._~/-]*$/.test(canonical)) {
    return { ok: false, code: 'PATH_INVALID_CHARACTERS' };
  }
  const lower = canonical.toLowerCase();
  if (decodedSegments.some((segment) => segment.toLowerCase().endsWith('.pdf'))) {
    return { ok: false, code: 'PDF_PATH_NOT_ALLOWED' };
  }
  if (lower.includes('//')) return { ok: false, code: 'PATH_EMPTY_SEGMENT' };
  return { ok: true, path: canonical };
}

// ---------------------------------------------------------------------------
// Payload schema helpers
// ---------------------------------------------------------------------------
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SAFE_FIELD_RE = /[^A-Za-z0-9_.-]/g;

function fieldName(key: string): string {
  return key.replace(SAFE_FIELD_RE, '_').slice(0, 64);
}

function isForbiddenClientField(key: string): boolean {
  return (
    key === 'id' ||
    key === 'status' ||
    key === 'created_by' ||
    key === 'updated_by' ||
    key === 'created_at' ||
    key === 'updated_at' ||
    key === 'verified_by' ||
    key === 'verified_at' ||
    key === 'checked_at' ||
    key === 'actor_user_id' ||
    key === 'actor_email' ||
    key.endsWith('_verified_by') ||
    key.endsWith('_verified_at')
  );
}

function checkKeys(
  obj: Record<string, unknown>,
  allowed: readonly string[],
  issues: ValidationIssue[],
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (allowedSet.has(key)) continue;
    issues.push({
      field: fieldName(key),
      code: isForbiddenClientField(key) ? 'FORBIDDEN_FIELD' : 'UNKNOWN_FIELD',
    });
  }
}

function readTrimmedString(
  obj: Record<string, unknown>,
  key: string,
  options: { min?: number; max: number; optional?: boolean; defaultValue?: string; allowNewlines?: boolean },
  issues: ValidationIssue[],
): string | undefined {
  const raw = obj[key];
  if (raw === undefined) {
    if (options.optional) return options.defaultValue !== undefined ? options.defaultValue : undefined;
    issues.push({ field: key, code: 'REQUIRED' });
    return undefined;
  }
  if (typeof raw !== 'string') {
    issues.push({ field: key, code: 'INVALID_TYPE' });
    return undefined;
  }
  if ((!options.allowNewlines && /[\r\n]/.test(raw)) || CONTROL_RE.test(raw)) {
    issues.push({ field: key, code: 'INVALID_CHARACTERS' });
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length < (options.min ?? 0)) {
    issues.push({ field: key, code: 'TOO_SHORT' });
    return undefined;
  }
  if (trimmed.length > options.max) {
    issues.push({ field: key, code: 'TOO_LONG' });
    return undefined;
  }
  return trimmed;
}

function readUuid(obj: Record<string, unknown>, key: string, issues: ValidationIssue[]): string | undefined {
  const raw = obj[key];
  if (raw === undefined) {
    issues.push({ field: key, code: 'REQUIRED' });
    return undefined;
  }
  if (!isValidUuid(raw)) {
    issues.push({ field: key, code: 'INVALID_UUID' });
    return undefined;
  }
  return raw;
}

function readEnum<T extends string>(
  obj: Record<string, unknown>,
  key: string,
  values: readonly T[],
  issues: ValidationIssue[],
): T | undefined {
  const raw = obj[key];
  if (raw === undefined) {
    issues.push({ field: key, code: 'REQUIRED' });
    return undefined;
  }
  if (typeof raw !== 'string' || !values.includes(raw as T)) {
    issues.push({ field: key, code: 'INVALID_VALUE' });
    return undefined;
  }
  return raw as T;
}

function readLimit(raw: unknown, issues: ValidationIssue[], fallback: number): number {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 100) {
    issues.push({ field: 'limit', code: 'OUT_OF_RANGE' });
    return fallback;
  }
  return raw;
}

function readOffset(raw: unknown, issues: ValidationIssue[]): number {
  if (raw === undefined) return 0;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 100000) {
    issues.push({ field: 'offset', code: 'OUT_OF_RANGE' });
    return 0;
  }
  return raw;
}

function throwIfIssues(issues: ValidationIssue[]): void {
  if (issues.length > 0) throw new ValidationError(issues);
}

export const COLLECTION_BASES: readonly CollectionBasis[] = [
  'not_established',
  'written_permission',
  'terms_allow_collection',
  'legal_advice',
];
export const AI_BASES: readonly AiBasis[] = [
  'not_established',
  'written_permission',
  'terms_allow_ai_processing',
  'legal_advice',
];
export const SOURCE_STATUSES: readonly SourceStatus[] = ['draft', 'approved', 'paused'];
export const TARGET_SOURCE_STATUSES: readonly ('approved' | 'paused')[] = ['approved', 'paused'];
export const PATH_STATUSES: readonly ('approved' | 'rejected' | 'pending')[] = [
  'approved',
  'rejected',
  'pending',
];
export const DOCUMENT_STATUSES = [
  'discovered',
  'fetched',
  'unchanged',
  'failed',
  'skipped',
  'blocked',
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

export function normalizeIsoTimestamp(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  if (ISO_DATE_RE.test(value) || ISO_DATETIME_RE.test(value)) {
    const date = new Date(ISO_DATE_RE.test(value) ? value + 'T00:00:00.000Z' : value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return undefined;
}

// expected_updated_at must be a full ISO timestamp with a timezone. Return the
// original string so database timestamp precision (up to microseconds) is kept.
const EXPECTED_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export function isValidExpectedTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !EXPECTED_TIMESTAMP_RE.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

function readExpectedTimestamp(obj: Record<string, unknown>, issues: ValidationIssue[]): string | undefined {
  const raw = obj.expected_updated_at;
  if (raw === undefined) {
    issues.push({ field: 'expected_updated_at', code: 'REQUIRED' });
    return undefined;
  }
  if (typeof raw !== 'string') {
    issues.push({ field: 'expected_updated_at', code: 'INVALID_TYPE' });
    return undefined;
  }
  if (!isValidExpectedTimestamp(raw)) {
    issues.push({ field: 'expected_updated_at', code: 'INVALID_TIMESTAMP' });
    return undefined;
  }
  return raw;
}

// ---------------------------------------------------------------------------
// Parsed payload shapes
// ---------------------------------------------------------------------------
export interface SourcesCreateInput {
  name: string;
  attribution_name: string;
  attribution_text: string;
  terms_url: string;
  review_note: string;
}

export interface SourcesUpdateInput {
  source_id: string;
  expected_updated_at: string;
  patch: Partial<SourcesCreateInput>;
}

export interface SourceSetStatusInput {
  source_id: string;
  expected_updated_at: string;
  status: 'approved' | 'paused';
}

export interface PathCreateInput {
  source_id: string;
  path: string;
}

export interface PathUpdateInput {
  path_id: string;
  expected_updated_at: string;
  path?: string;
  collection_permission_basis?: CollectionBasis;
  collection_permission_reference?: string;
  collection_permission_recorded_at?: string | null;
  ai_processing_permission_basis?: AiBasis;
  ai_processing_permission_reference?: string;
  ai_processing_permission_recorded_at?: string | null;
}

export type EvidenceCheck = 'public_access' | 'collection' | 'ai_processing';
export type EvidenceDecision = 'verified' | 'blocked' | 'unverified';

export interface VerifyEvidenceInput {
  path_id: string;
  expected_updated_at: string;
  check: EvidenceCheck;
  decision: EvidenceDecision;
  evidence_url?: string;
}

export interface PathSetStatusInput {
  path_id: string;
  expected_updated_at: string;
  status: 'approved' | 'rejected' | 'pending';
}

export interface IdPayloadInput {
  id: string;
}

export interface DeletePayloadInput {
  id: string;
  expected_updated_at: string;
}

export function parseEmptyPayload(payload: unknown): void {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, [], issues);
  throwIfIssues(issues);
}

function parseSourceFields(
  obj: Record<string, unknown>,
  required: boolean,
  issues: ValidationIssue[],
): Partial<SourcesCreateInput> {
  const out: Partial<SourcesCreateInput> = {};
  if (required || obj.name !== undefined) {
    const name = readTrimmedString(obj, 'name', { min: 2, max: 80 }, issues);
    if (name !== undefined) out.name = name;
  }
  if (obj.attribution_name !== undefined || required) {
    const name = readTrimmedString(
      obj,
      'attribution_name',
      { max: 120, optional: true, defaultValue: '' },
      issues,
    );
    if (name !== undefined) out.attribution_name = name;
  }
  if (obj.attribution_text !== undefined || required) {
    const text = readTrimmedString(
      obj,
      'attribution_text',
      { max: 500, optional: true, defaultValue: '', allowNewlines: true },
      issues,
    );
    if (text !== undefined) out.attribution_text = text;
  }
  if (obj.terms_url !== undefined || required) {
    const terms = readTrimmedString(
      obj,
      'terms_url',
      { max: 500, optional: true, defaultValue: '' },
      issues,
    );
    if (terms !== undefined) {
      if (terms !== '' && !isValidHttpsReferenceUrl(terms, 500)) {
        issues.push({ field: 'terms_url', code: 'INVALID_HTTPS_URL' });
      } else {
        out.terms_url = terms;
      }
    }
  }
  if (obj.review_note !== undefined || required) {
    const note = readTrimmedString(
      obj,
      'review_note',
      { max: 1000, optional: true, defaultValue: '', allowNewlines: true },
      issues,
    );
    if (note !== undefined) out.review_note = note;
  }
  if (obj.include_pdf !== undefined) {
    if (typeof obj.include_pdf !== 'boolean') {
      issues.push({ field: 'include_pdf', code: 'INVALID_TYPE' });
    } else if (obj.include_pdf !== false) {
      issues.push({ field: 'include_pdf', code: 'PDF_NOT_ALLOWED' });
    }
  }
  return out;
}

export function parseSourcesCreatePayload(payload: unknown): SourcesCreateInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(
    payload,
    ['name', 'attribution_name', 'attribution_text', 'terms_url', 'review_note', 'include_pdf'],
    issues,
  );
  const fields = parseSourceFields(payload, true, issues);
  throwIfIssues(issues);
  return {
    name: fields.name as string,
    attribution_name: fields.attribution_name ?? '',
    attribution_text: fields.attribution_text ?? '',
    terms_url: fields.terms_url ?? '',
    review_note: fields.review_note ?? '',
  };
}

export function parseSourcesUpdatePayload(payload: unknown): SourcesUpdateInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(
    payload,
    [
      'source_id',
      'expected_updated_at',
      'name',
      'attribution_name',
      'attribution_text',
      'terms_url',
      'review_note',
      'include_pdf',
    ],
    issues,
  );
  const sourceId = readUuid(payload, 'source_id', issues);
  const expectedUpdatedAt = readExpectedTimestamp(payload, issues);
  const fields = parseSourceFields(payload, false, issues);
  const updateKeys = ['name', 'attribution_name', 'attribution_text', 'terms_url', 'review_note'];
  if (!updateKeys.some((key) => payload[key] !== undefined)) {
    issues.push({ field: 'payload', code: 'NO_UPDATE_FIELDS' });
  }
  throwIfIssues(issues);
  return {
    source_id: sourceId as string,
    expected_updated_at: expectedUpdatedAt as string,
    patch: fields,
  };
}

export function parseSourceIdPayload(payload: unknown, key: 'source_id' | 'path_id' | 'document_id' | 'run_id'): IdPayloadInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, [key], issues);
  const id = readUuid(payload, key, issues);
  throwIfIssues(issues);
  return { id: id as string };
}

export function parseDeletePayload(
  payload: unknown,
  key: 'source_id' | 'path_id',
): DeletePayloadInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, [key, 'expected_updated_at'], issues);
  const id = readUuid(payload, key, issues);
  const expectedUpdatedAt = readExpectedTimestamp(payload, issues);
  throwIfIssues(issues);
  return { id: id as string, expected_updated_at: expectedUpdatedAt as string };
}

export function parseSourceSetStatusPayload(payload: unknown): SourceSetStatusInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['source_id', 'expected_updated_at', 'status'], issues);
  const sourceId = readUuid(payload, 'source_id', issues);
  const expectedUpdatedAt = readExpectedTimestamp(payload, issues);
  const status = readEnum(payload, 'status', TARGET_SOURCE_STATUSES, issues);
  throwIfIssues(issues);
  return {
    source_id: sourceId as string,
    expected_updated_at: expectedUpdatedAt as string,
    status: status as 'approved' | 'paused',
  };
}

export function parsePathCreatePayload(payload: unknown): PathCreateInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['source_id', 'path'], issues);
  const sourceId = readUuid(payload, 'source_id', issues);
  const rawPath = payload.path;
  let canonical: string | undefined;
  if (rawPath === undefined) {
    issues.push({ field: 'path', code: 'REQUIRED' });
  } else if (typeof rawPath !== 'string') {
    issues.push({ field: 'path', code: 'INVALID_TYPE' });
  } else {
    const result = validateCanonicalPathInput(rawPath);
    if (result.ok) canonical = result.path;
    else issues.push({ field: 'path', code: result.code });
  }
  throwIfIssues(issues);
  return { source_id: sourceId as string, path: canonical as string };
}

export function parsePathUpdatePayload(payload: unknown): PathUpdateInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  const allowed = [
    'path_id',
    'expected_updated_at',
    'path',
    'collection_permission_basis',
    'collection_permission_reference',
    'collection_permission_recorded_at',
    'ai_processing_permission_basis',
    'ai_processing_permission_reference',
    'ai_processing_permission_recorded_at',
  ] as const;
  checkKeys(payload, allowed, issues);
  const pathId = readUuid(payload, 'path_id', issues);
  const expectedUpdatedAt = readExpectedTimestamp(payload, issues);
  const out: PathUpdateInput = {
    path_id: pathId as string,
    expected_updated_at: expectedUpdatedAt as string,
  };
  const updateKeys = allowed.filter((key) => key !== 'path_id' && key !== 'expected_updated_at');

  if (payload.path !== undefined) {
    if (typeof payload.path !== 'string') {
      issues.push({ field: 'path', code: 'INVALID_TYPE' });
    } else {
      const result = validateCanonicalPathInput(payload.path);
      if (result.ok) out.path = result.path;
      else issues.push({ field: 'path', code: result.code });
    }
  }
  if (payload.collection_permission_basis !== undefined) {
    const value = readEnum(payload, 'collection_permission_basis', COLLECTION_BASES, issues);
    if (value !== undefined) out.collection_permission_basis = value;
  }
  if (payload.ai_processing_permission_basis !== undefined) {
    const value = readEnum(payload, 'ai_processing_permission_basis', AI_BASES, issues);
    if (value !== undefined) out.ai_processing_permission_basis = value;
  }
  for (const key of ['collection_permission_reference', 'ai_processing_permission_reference'] as const) {
    if (payload[key] !== undefined) {
      const value = readTrimmedString(payload, key, { max: 1000, allowNewlines: true }, issues);
      if (value !== undefined) out[key] = value;
    }
  }
  for (const key of ['collection_permission_recorded_at', 'ai_processing_permission_recorded_at'] as const) {
    if (payload[key] !== undefined) {
      const normalized = normalizeIsoTimestamp(payload[key]);
      if (normalized === undefined) issues.push({ field: key, code: 'INVALID_TIMESTAMP' });
      else out[key] = normalized;
    }
  }
  if (!updateKeys.some((key) => payload[key] !== undefined)) {
    issues.push({ field: 'payload', code: 'NO_UPDATE_FIELDS' });
  }
  throwIfIssues(issues);
  return out;
}

export function parseVerifyEvidencePayload(payload: unknown): VerifyEvidenceInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['path_id', 'expected_updated_at', 'check', 'decision', 'evidence_url'], issues);
  const pathId = readUuid(payload, 'path_id', issues);
  const expectedUpdatedAt = readExpectedTimestamp(payload, issues);
  const check = readEnum(payload, 'check', ['public_access', 'collection', 'ai_processing'] as const, issues);
  const decision = readEnum(payload, 'decision', ['verified', 'blocked', 'unverified'] as const, issues);
  if (check !== undefined && decision !== undefined) {
    if (check !== 'public_access' && decision === 'blocked') {
      issues.push({ field: 'decision', code: 'INVALID_DECISION_FOR_CHECK' });
    }
  }
  let evidenceUrl: string | undefined;
  if (payload.evidence_url !== undefined) {
    if (check !== 'public_access') {
      issues.push({ field: 'evidence_url', code: 'NOT_ALLOWED_FOR_CHECK' });
    } else if (typeof payload.evidence_url !== 'string') {
      issues.push({ field: 'evidence_url', code: 'INVALID_TYPE' });
    } else if (decision === 'unverified') {
      issues.push({ field: 'evidence_url', code: 'NOT_ALLOWED_FOR_DECISION' });
    } else {
      const trimmed = payload.evidence_url.trim();
      if (trimmed !== payload.evidence_url) {
        issues.push({ field: 'evidence_url', code: 'INVALID_CHARACTERS' });
      } else if (trimmed !== '' && !isValidHttpsReferenceUrl(trimmed, 500)) {
        issues.push({ field: 'evidence_url', code: 'INVALID_HTTPS_URL' });
      } else {
        evidenceUrl = trimmed;
      }
    }
  }
  throwIfIssues(issues);
  return {
    path_id: pathId as string,
    expected_updated_at: expectedUpdatedAt as string,
    check: check as EvidenceCheck,
    decision: decision as EvidenceDecision,
    evidence_url: evidenceUrl,
  };
}

export function parsePathSetStatusPayload(payload: unknown): PathSetStatusInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['path_id', 'expected_updated_at', 'status'], issues);
  const pathId = readUuid(payload, 'path_id', issues);
  const expectedUpdatedAt = readExpectedTimestamp(payload, issues);
  const status = readEnum(payload, 'status', PATH_STATUSES, issues);
  throwIfIssues(issues);
  return {
    path_id: pathId as string,
    expected_updated_at: expectedUpdatedAt as string,
    status: status as 'approved' | 'rejected' | 'pending',
  };
}

export const PILOT_MAX_PAGES = 15;

export interface StartManualRunInput {
  source_id: string;
  max_pages: number;
  request_delay_ms: number;
  target_path_ids: string[] | null;
}

export function parseStartManualRunPayload(payload: unknown): StartManualRunInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['source_id', 'max_pages', 'request_delay_ms', 'target_path_ids'], issues);
  const sourceId = readUuid(payload, 'source_id', issues);

  let maxPages = PILOT_MAX_PAGES;
  if (payload.max_pages !== undefined) {
    const raw = payload.max_pages;
    if (typeof raw !== 'number' || !Number.isInteger(raw)) {
      issues.push({ field: 'max_pages', code: 'INVALID_TYPE' });
    } else if (raw < 1 || raw > PILOT_MAX_PAGES) {
      issues.push({ field: 'max_pages', code: 'OUT_OF_RANGE' });
    } else {
      maxPages = raw;
    }
  }

  let requestDelayMs = 1000;
  if (payload.request_delay_ms !== undefined) {
    const raw = payload.request_delay_ms;
    if (typeof raw !== 'number' || !Number.isInteger(raw)) {
      issues.push({ field: 'request_delay_ms', code: 'INVALID_TYPE' });
    } else if (raw < 500 || raw > 10000) {
      issues.push({ field: 'request_delay_ms', code: 'OUT_OF_RANGE' });
    } else {
      requestDelayMs = raw;
    }
  }

  let targetPathIds: string[] | null = null;
  if (payload.target_path_ids !== undefined) {
    const raw = payload.target_path_ids;
    if (!Array.isArray(raw)) {
      issues.push({ field: 'target_path_ids', code: 'INVALID_TYPE' });
    } else if (raw.length < 1 || raw.length > PILOT_MAX_PAGES) {
      issues.push({ field: 'target_path_ids', code: 'OUT_OF_RANGE' });
    } else {
      const seen = new Set<string>();
      const clean: string[] = [];
      for (const item of raw) {
        if (!isValidUuid(item)) {
          issues.push({ field: 'target_path_ids', code: 'INVALID_UUID' });
          break;
        }
        const id = String(item);
        const key = id.toLowerCase();
        if (seen.has(key)) {
          issues.push({ field: 'target_path_ids', code: 'DUPLICATE' });
          break;
        }
        seen.add(key);
        clean.push(id);
      }
      if (clean.length === raw.length) targetPathIds = clean;
    }
  }

  throwIfIssues(issues);
  return {
    source_id: sourceId as string,
    max_pages: maxPages,
    request_delay_ms: requestDelayMs,
    target_path_ids: targetPathIds,
  };
}

export interface EmbedPendingInput {
  limit?: number;
}

export function parseEmbedPendingPayload(payload: unknown): EmbedPendingInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['limit'], issues);
  const out: EmbedPendingInput = {};
  if (payload.limit !== undefined) {
    const raw = payload.limit;
    if (typeof raw !== 'number' || !Number.isInteger(raw)) {
      issues.push({ field: 'limit', code: 'INVALID_TYPE' });
    } else if (raw < 1 || raw > 200) {
      issues.push({ field: 'limit', code: 'OUT_OF_RANGE' });
    } else {
      out.limit = raw;
    }
  }
  throwIfIssues(issues);
  return out;
}

export interface RunsListInput {
  source_id?: string;
  limit: number;
  offset: number;
}

export function parseRunsListPayload(payload: unknown): RunsListInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['source_id', 'limit', 'offset'], issues);
  const out: RunsListInput = { limit: 50, offset: 0 };
  if (payload.source_id !== undefined) {
    const id = readUuid(payload, 'source_id', issues);
    if (id !== undefined) out.source_id = id;
  }
  out.limit = readLimit(payload.limit, issues, 50);
  out.offset = readOffset(payload.offset, issues);
  throwIfIssues(issues);
  return out;
}

export interface DocumentsListInput {
  source_id?: string;
  status?: string;
  limit: number;
  offset: number;
}

export function parseDocumentsListPayload(payload: unknown): DocumentsListInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['source_id', 'status', 'limit', 'offset'], issues);
  const out: DocumentsListInput = { limit: 50, offset: 0 };
  if (payload.source_id !== undefined) {
    const id = readUuid(payload, 'source_id', issues);
    if (id !== undefined) out.source_id = id;
  }
  if (payload.status !== undefined) {
    const status = readEnum(payload, 'status', DOCUMENT_STATUSES, issues);
    if (status !== undefined) out.status = status;
  }
  out.limit = readLimit(payload.limit, issues, 50);
  out.offset = readOffset(payload.offset, issues);
  throwIfIssues(issues);
  return out;
}

export interface ErrorsListInput {
  run_id?: string;
  source_id?: string;
  limit: number;
}

export function parseErrorsListPayload(payload: unknown): ErrorsListInput {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(payload)) throw new ValidationError([{ field: 'payload', code: 'INVALID_TYPE' }]);
  checkKeys(payload, ['run_id', 'source_id', 'limit'], issues);
  const out: ErrorsListInput = { limit: 50 };
  if (payload.run_id !== undefined) {
    const id = readUuid(payload, 'run_id', issues);
    if (id !== undefined) out.run_id = id;
  }
  if (payload.source_id !== undefined) {
    const id = readUuid(payload, 'source_id', issues);
    if (id !== undefined) out.source_id = id;
  }
  out.limit = readLimit(payload.limit, issues, 50);
  throwIfIssues(issues);
  return out;
}
