import { SafeFetchError } from './errors.ts';
import type { PinnedFetch, PinnedFetchResponse, ResolveHost } from './types.ts';
import {
  ALLOWED_HOST,
  EXACT_ORIGIN,
  validateCanonicalPathInput,
} from './validation.ts';

const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/* -------------------------------------------------------------------------- */
/* IP parsing and private-network blocklist                                   */
/* -------------------------------------------------------------------------- */

function parseIpv4Bytes(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const out: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const value = Number(part);
    if (value < 0 || value > 255) return null;
    out.push(value);
  }
  return out;
}

function parseIpv6Groups(input: string): number[] | null {
  let ip = input.toLowerCase();
  if (ip.length === 0) return null;
  if (ip.includes('%')) ip = ip.slice(0, ip.indexOf('%'));
  if (ip.includes('.')) {
    const lastColon = ip.lastIndexOf(':');
    if (lastColon < 0) return null;
    const v4 = parseIpv4Bytes(ip.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    ip = ip.slice(0, lastColon + 1) + hi + ':' + lo;
  }
  if (!/^[0-9a-f:]+$/.test(ip)) return null;

  const doubleIndex = ip.indexOf('::');
  if (doubleIndex !== -1 && ip.indexOf('::', doubleIndex + 1) !== -1) return null;
  if (doubleIndex === -1) {
    const parts = ip.split(':');
    if (parts.length !== 8) return null;
    const groups: number[] = [];
    for (const part of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      groups.push(Number.parseInt(part, 16));
    }
    return groups;
  }

  const leftPart = ip.slice(0, doubleIndex);
  const rightPart = ip.slice(doubleIndex + 2);
  const left = leftPart.length === 0 ? [] : leftPart.split(':');
  const right = rightPart.length === 0 ? [] : rightPart.split(':');
  if (left.length + right.length > 7) return null;
  const groups: number[] = [];
  for (const part of left) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    groups.push(Number.parseInt(part, 16));
  }
  const missing = 8 - left.length - right.length;
  for (let i = 0; i < missing; i += 1) groups.push(0);
  for (const part of right) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    groups.push(Number.parseInt(part, 16));
  }
  return groups.length === 8 ? groups : null;
}

function isBlockedIpv4Bytes(bytes: number[]): boolean {
  const [a, b, c] = bytes;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // documentation
  if (a === 192 && b === 168) return true; // private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // documentation
  if (a === 203 && b === 0 && c === 113) return true; // documentation
  if (a >= 224) return true; // multicast and reserved
  return false;
}

export function isBlockedIpAddress(address: string): boolean {
  if (typeof address !== 'string') return true;
  const v4 = parseIpv4Bytes(address.trim());
  if (v4) return isBlockedIpv4Bytes(v4);

  const v6 = parseIpv6Groups(address.trim());
  if (!v6) return true; // unparseable address: fail closed

  const g = v6;
  // Unspecified (::) and loopback (::1).
  if (g.every((value) => value === 0)) return true;
  if (g.slice(0, 7).every((value) => value === 0) && g[7] === 1) return true;
  // Unique local fc00::/7 and link-local fe80::/10 and site-local fec0::/10.
  if ((g[0] & 0xfe00) === 0xfc00) return true;
  if ((g[0] & 0xffc0) === 0xfe80) return true;
  if ((g[0] & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8.
  if ((g[0] & 0xff00) === 0xff00) return true;
  // Documentation 2001:db8::/32 and Teredo 2001:0::/32.
  if (g[0] === 0x2001 && (g[1] === 0x0db8 || g[1] === 0)) return true;
  // IPv4-mapped ::ffff:0:0/96, IPv4-compatible ::/96, and NAT64 64:ff9b::/96.
  const embeddedV4 = (high: number, low: number): boolean =>
    isBlockedIpv4Bytes([(high >> 8) & 0xff, high & 0xff, (low >> 8) & 0xff, low & 0xff]);
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff) {
    return embeddedV4(g[6], g[7]);
  }
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return embeddedV4(g[6], g[7]);
  }
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return embeddedV4(g[6], g[7]);
  }
  // 6to4 2002::/16 embeds an IPv4 address in groups 1 and 2.
  if (g[0] === 0x2002) return embeddedV4(g[1], g[2]);
  return false;
}

function isIpv4Literal(address: string): boolean {
  return parseIpv4Bytes(address) !== null;
}

/**
 * Resolves the host and rejects the request if any returned address is blocked.
 * Returns the validated addresses. Callers must connect to one of these exact
 * addresses without resolving the hostname again.
 */
export async function resolvePublicAddresses(host: string, resolveHost: ResolveHost): Promise<string[]> {
  let resolved: string[];
  try {
    resolved = await resolveHost(host);
  } catch {
    throw new SafeFetchError('DNS_RESOLUTION_FAILED', 'The host address could not be resolved safely.');
  }
  if (!Array.isArray(resolved) || resolved.length === 0) {
    throw new SafeFetchError('DNS_RESOLUTION_FAILED', 'The host address could not be resolved safely.');
  }

  const addresses: string[] = [];
  for (const value of resolved) {
    if (typeof value !== 'string') {
      throw new SafeFetchError(
        'BLOCKED_ADDRESS',
        'The host resolves to a private or reserved network address. Fetching is blocked.',
      );
    }
    const address = value.trim();
    if (isBlockedIpAddress(address)) {
      throw new SafeFetchError(
        'BLOCKED_ADDRESS',
        'The host resolves to a private or reserved network address. Fetching is blocked.',
      );
    }
    if (!addresses.includes(address)) addresses.push(address);
  }
  return addresses;
}

/* -------------------------------------------------------------------------- */
/* Fetch with manual redirects, timeouts, size limits, content checks         */
/* -------------------------------------------------------------------------- */

export interface SafeFetchOptions {
  path: string;
  purpose: 'page' | 'robots';
  allowedPaths: ReadonlySet<string>;
  maxBytes: number;
  timeoutMs: number;
  userAgent: string;
  resolveHost: ResolveHost;
  pinnedFetch: PinnedFetch;
  /** Optional robots policy applied to every page redirect target before fetch. */
  isPathAllowedByRobots?: (path: string) => boolean;
}

export interface SafeFetchResult {
  html: string;
  httpStatus: number;
  contentType: string;
  finalPath: string;
  finalUrl: string;
}

function validateInitialPath(path: string, purpose: 'page' | 'robots', allowedPaths: ReadonlySet<string>): string {
  if (purpose === 'robots') {
    if (path !== '/robots.txt') {
      throw new SafeFetchError('URL_NOT_ALLOWED', 'The robots.txt path is not allowed.', { blocked: true });
    }
    return path;
  }
  const result = validateCanonicalPathInput(path);
  if (!result.ok || result.path !== path) {
    throw new SafeFetchError('URL_NOT_ALLOWED', 'The path is not an approved canonical path.', { blocked: true });
  }
  if (!allowedPaths.has(result.path)) {
    throw new SafeFetchError('URL_NOT_ALLOWED', 'The path is not approved for this source.', { blocked: true });
  }
  return result.path;
}

interface RedirectTarget {
  logicalPath: string;
  requestPath: string;
}

function resolveRedirectTarget(
  location: string,
  purpose: 'page' | 'robots',
  allowedPaths: ReadonlySet<string>,
  isPathAllowedByRobots?: (path: string) => boolean,
): RedirectTarget {
  if (typeof location !== 'string' || location.length === 0 || location.length > 2500) {
    throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not allowed.', { blocked: true });
  }
  for (let i = 0; i < location.length; i += 1) {
    const code = location.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || code === 92) {
      throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not allowed.', { blocked: true });
    }
  }
  let rawPath: string;
  if (location.startsWith('/')) {
    rawPath = location;
  } else if (location === EXACT_ORIGIN) {
    rawPath = '/';
  } else if (location.startsWith(EXACT_ORIGIN + '/')) {
    rawPath = location.slice(EXACT_ORIGIN.length);
  } else {
    throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not allowed.', { blocked: true });
  }

  // BIS (WordPress qTranslate) redirects /robots.txt and first page requests to the same
  // path with a language query such as ?lang=hi or ?lang=en. Allow only that narrow query
  // form; the logical path is still validated, approved and checked against robots rules.
  let pathInput = rawPath;
  let languageQuery = '';
  const queryIndex = rawPath.indexOf('?');
  if (queryIndex !== -1) {
    pathInput = rawPath.slice(0, queryIndex);
    languageQuery = rawPath.slice(queryIndex);
    if (!/^\?lang=[a-z]{2}$/.test(languageQuery)) {
      throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not allowed.', { blocked: true });
    }
    // Prefer English for page content. BIS supports ?lang=en. A page redirect
    // to another language (for example ?lang=hi) is rejected so Hindi content
    // is not stored as English. robots.txt still accepts any two-letter language.
    if (purpose === 'page' && languageQuery !== '?lang=en') {
      throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not allowed.', { blocked: true });
    }
  }

  const validation = validateCanonicalPathInput(pathInput);
  if (!validation.ok) {
    throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not allowed.', { blocked: true });
  }
  const targetPath = validation.path;
  const requestPath = targetPath + (languageQuery || (purpose === 'page' ? '?lang=en' : ''));
  if (purpose === 'robots') {
    if (targetPath !== '/robots.txt') {
      throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not allowed.', { blocked: true });
    }
    return { logicalPath: targetPath, requestPath };
  }
  if (targetPath === '/robots.txt' || !allowedPaths.has(targetPath)) {
    throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect target is not an approved path.', {
      blocked: true,
    });
  }
  if (isPathAllowedByRobots && !isPathAllowedByRobots(targetPath)) {
    throw new SafeFetchError(
      'ROBOTS_DISALLOWED',
      'robots.txt disallows the redirect target. The redirect was not fetched.',
      { blocked: true },
    );
  }
  return { logicalPath: targetPath, requestPath };
}

function isPdfSignature(bytes: Uint8Array): boolean {
  const signature = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
  if (bytes.byteLength < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

function decodeResponseBody(bytes: Uint8Array, contentTypeHeader: string): string {
  let label = 'utf-8';
  const match = /charset\s*=\s*"?([^";\s]+)"?/i.exec(contentTypeHeader);
  if (match && match[1]) label = match[1];
  try {
    return new TextDecoder(label, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

function chooseAddress(addresses: string[]): string {
  // Prefer IPv4 for reliable egress, while still requiring every returned address to be public.
  return addresses.find((address) => isIpv4Literal(address)) ?? addresses[0];
}

export async function safeFetchText(options: SafeFetchOptions): Promise<SafeFetchResult> {
  const {
    purpose,
    allowedPaths,
    maxBytes,
    timeoutMs,
    userAgent,
    resolveHost,
    pinnedFetch,
    isPathAllowedByRobots,
  } = options;
  let currentPath = validateInitialPath(options.path, purpose, allowedPaths);
  // Request English page content first with the supported BIS ?lang=en parameter.
  // The stored canonical URL and logical path stay query-free. robots.txt is
  // requested without a query and keeps its existing redirect handling.
  let currentRequestPath = purpose === 'page' ? currentPath + '?lang=en' : currentPath;

  const requestHeaders: Record<string, string> = {
    'User-Agent': userAgent,
    Accept:
      purpose === 'robots'
        ? 'text/plain,*/*;q=0.1'
        : 'text/html,application/xhtml+xml;q=0.9',
    'Accept-Encoding': 'identity',
  };

  for (let redirectCount = 0; ; redirectCount += 1) {
    const addresses = await resolvePublicAddresses(ALLOWED_HOST, resolveHost);
    const address = chooseAddress(addresses);
    const url = EXACT_ORIGIN + currentPath;

    let response: PinnedFetchResponse;
    try {
      response = await pinnedFetch({
        address,
        hostname: ALLOWED_HOST,
        path: currentRequestPath,
        headers: requestHeaders,
        timeoutMs,
        maxBytes,
      });
    } catch (error) {
      if (error instanceof SafeFetchError) throw error;
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new SafeFetchError('REQUEST_TIMEOUT', 'The request timed out.');
      }
      throw new SafeFetchError('FETCH_FAILED', 'The request could not be completed.');
    }

    const status = response.status;
    const header = (name: string): string => response.headers[name.toLowerCase()] ?? '';

    if (REDIRECT_STATUSES.has(status)) {
      const location = header('location');
      if (!location) {
        throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'The redirect has no valid target.', { blocked: true });
      }
      if (redirectCount >= MAX_REDIRECTS) {
        throw new SafeFetchError('TOO_MANY_REDIRECTS', 'Too many redirects were returned.');
      }
      const target = resolveRedirectTarget(location, purpose, allowedPaths, isPathAllowedByRobots);
      currentPath = target.logicalPath;
      currentRequestPath = target.requestPath;
      continue;
    }

    if (status < 200 || status > 299) {
      throw new SafeFetchError('HTTP_ERROR', `The server returned HTTP ${status}.`, { httpStatus: status });
    }

    const disposition = header('content-disposition').toLowerCase();
    if (disposition.includes('attachment')) {
      throw new SafeFetchError('ATTACHMENT_NOT_ALLOWED', 'File attachments are not accepted.');
    }

    const rawContentType = header('content-type');
    const mediaType = rawContentType.split(';')[0].trim().toLowerCase();
    let normalizedContentType: string;
    if (purpose === 'robots') {
      if (mediaType !== '' && mediaType !== 'text/plain') {
        throw new SafeFetchError('UNSUPPORTED_CONTENT_TYPE', 'The robots.txt response is not plain text.');
      }
      normalizedContentType = 'text/plain';
    } else {
      if (mediaType !== 'text/html' && mediaType !== 'application/xhtml+xml') {
        throw new SafeFetchError('UNSUPPORTED_CONTENT_TYPE', 'Only HTML responses are accepted.');
      }
      normalizedContentType = mediaType;
    }

    const bytes = response.body;
    if (bytes.byteLength > maxBytes) {
      throw new SafeFetchError('RESPONSE_TOO_LARGE', 'The response is larger than the allowed size limit.');
    }
    if (isPdfSignature(bytes)) {
      throw new SafeFetchError('PDF_NOT_ALLOWED', 'PDF content is not accepted.');
    }
    const html = decodeResponseBody(bytes, rawContentType);
    return {
      html,
      httpStatus: status,
      contentType: normalizedContentType,
      finalPath: currentPath,
      finalUrl: url,
    };
  }
}
