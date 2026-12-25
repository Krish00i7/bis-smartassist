// Canonical path validator copied from kb-admin. Host is exactly https://www.bis.gov.in.

export const EXACT_ORIGIN = 'https://www.bis.gov.in';
export const ALLOWED_HOST = 'www.bis.gov.in';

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

export type PathValidationResult = { ok: true; path: string } | { ok: false; code: string };

const SEGMENT_PATTERN = /^[A-Za-z0-9._~-]+$/;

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
    code === 45 ||
    code === 46 ||
    code === 95 ||
    code === 126 ||
    code === 47 ||
    code === 37
  );
}

function decodeRawSegment(raw: string): { ok: true; value: string } | { ok: false; code: string } {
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
    const result = decodeRawSegment(segment);
    if (!result.ok) return result;
    decodedSegments.push(result.value);
  }

  const canonical = '/' + decodedSegments.join('/') + (hasTrailingSlash ? '/' : '');
  if (canonical.length > 300) return { ok: false, code: 'PATH_TOO_LONG' };
  if (!/^\/[A-Za-z0-9._~/-]*$/.test(canonical)) {
    return { ok: false, code: 'PATH_INVALID_CHARACTERS' };
  }
  if (decodedSegments.some((segment) => segment.toLowerCase().endsWith('.pdf'))) {
    return { ok: false, code: 'PDF_PATH_NOT_ALLOWED' };
  }
  if (canonical.includes('//')) return { ok: false, code: 'PATH_EMPTY_SEGMENT' };
  return { ok: true, path: canonical };
}
