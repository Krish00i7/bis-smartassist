import { SafeFetchError } from './errors.ts';
import type { PinnedFetchResponse } from './types.ts';

const MAX_HEADER_BYTES = 32 * 1024;
// Room for chunk-size lines and trailers on top of the configured body cap.
const CHUNK_OVERHEAD_ALLOWANCE = 256 * 1024;
const encoder = new TextEncoder();
const latin1Decoder = new TextDecoder('latin1');

function invalidResponse(): SafeFetchError {
  return new SafeFetchError('FETCH_FAILED', 'The server response was not valid.');
}

export function maxRawResponseBytes(maxBytes: number): number {
  return maxBytes + MAX_HEADER_BYTES + CHUNK_OVERHEAD_ALLOWANCE;
}

export function buildHttpRequest(
  hostname: string,
  path: string,
  headers: Record<string, string>,
): Uint8Array {
  if (!/^[a-z0-9.-]+$/.test(hostname)) throw invalidResponse();
  // BIS redirects first requests to the same path with a language query (for example ?lang=hi).
  // Only that single two-letter language query is allowed. All other queries are rejected.
  if (!/^\/[A-Za-z0-9._~/-]*(\?lang=[a-z]{2})?$/.test(path)) throw invalidResponse();

  const lines = [`GET ${path} HTTP/1.1`, `Host: ${hostname}`, 'Connection: close'];
  for (const [name, value] of Object.entries(headers)) {
    if (!/^[A-Za-z0-9-]+$/.test(name) || /[\r\n]/.test(value)) throw invalidResponse();
    const lower = name.toLowerCase();
    if (lower === 'host' || lower === 'connection') continue;
    lines.push(`${name}: ${value}`);
  }
  return encoder.encode(lines.join('\r\n') + '\r\n\r\n');
}

function findHeaderEnd(bytes: Uint8Array, start: number): number {
  for (let i = start; i + 3 < bytes.byteLength; i += 1) {
    if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) {
      return i;
    }
  }
  return -1;
}

function concatParts(parts: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function decodeChunked(input: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let total = 0;
  let offset = 0;

  for (;;) {
    let lineEnd = -1;
    for (let i = offset; i + 1 < input.byteLength; i += 1) {
      if (input[i] === 13 && input[i + 1] === 10) {
        lineEnd = i;
        break;
      }
    }
    if (lineEnd < 0) throw invalidResponse();

    const line = latin1Decoder.decode(input.subarray(offset, lineEnd)).trim();
    const sizeText = line.split(';', 1)[0].trim();
    if (!/^[0-9a-fA-F]+$/.test(sizeText)) throw invalidResponse();
    const size = Number.parseInt(sizeText, 16);
    if (!Number.isSafeInteger(size) || size < 0) throw invalidResponse();
    offset = lineEnd + 2;

    if (size === 0) return concatParts(parts, total);
    if (offset + size + 2 > input.byteLength) throw invalidResponse();

    parts.push(input.subarray(offset, offset + size));
    total += size;
    offset += size;
    if (input[offset] !== 13 || input[offset + 1] !== 10) throw invalidResponse();
    offset += 2;
  }
}

export function parseHttpResponse(raw: Uint8Array, maxBytes: number): PinnedFetchResponse {
  let offset = 0;
  let status = 0;
  let headers: Record<string, string> = {};
  let bodyStart = 0;

  for (let hop = 0; hop < 4; hop += 1) {
    const headerEnd = findHeaderEnd(raw, offset);
    if (headerEnd < 0) throw invalidResponse();
    if (headerEnd - offset > MAX_HEADER_BYTES) {
      throw new SafeFetchError('RESPONSE_TOO_LARGE', 'The response is larger than the allowed size limit.');
    }

    const lines = latin1Decoder.decode(raw.subarray(offset, headerEnd)).split('\r\n');
    const statusMatch = /^HTTP\/1\.[01] (\d{3})(?: .*)?$/.exec(lines[0] ?? '');
    if (!statusMatch) throw invalidResponse();
    status = Number(statusMatch[1]);

    const parsedHeaders: Record<string, string> = {};
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      const colon = line.indexOf(':');
      if (colon <= 0) throw invalidResponse();
      const name = line.slice(0, colon).trim().toLowerCase();
      if (!/^[a-z0-9-]+$/.test(name)) throw invalidResponse();
      const value = line.slice(colon + 1).trim();
      parsedHeaders[name] = parsedHeaders[name] ? `${parsedHeaders[name]}, ${value}` : value;
    }

    headers = parsedHeaders;
    bodyStart = headerEnd + 4;
    if (status >= 100 && status < 200 && status !== 101) {
      offset = bodyStart;
      continue;
    }
    break;
  }

  const contentEncoding = (headers['content-encoding'] ?? '').trim().toLowerCase();
  if (contentEncoding && contentEncoding !== 'identity') {
    throw new SafeFetchError(
      'UNSUPPORTED_ENCODING',
      'The response uses an unsupported content encoding.',
    );
  }

  const bodyRaw = raw.subarray(bodyStart);
  const transferEncoding = (headers['transfer-encoding'] ?? '').toLowerCase();
  let body: Uint8Array;

  if (
    transferEncoding
      .split(',')
      .map((value) => value.trim())
      .includes('chunked')
  ) {
    body = decodeChunked(bodyRaw);
  } else if (headers['content-length'] !== undefined) {
    const declared = Number(headers['content-length']);
    if (!Number.isInteger(declared) || declared < 0) throw invalidResponse();
    if (declared > maxBytes) {
      throw new SafeFetchError('RESPONSE_TOO_LARGE', 'The response is larger than the allowed size limit.');
    }
    if (bodyRaw.byteLength < declared) throw invalidResponse();
    body = bodyRaw.subarray(0, declared);
  } else {
    body = bodyRaw;
  }

  if (body.byteLength > maxBytes) {
    throw new SafeFetchError('RESPONSE_TOO_LARGE', 'The response is larger than the allowed size limit.');
  }

  return { status, headers, body };
}
