import { SafeFetchError } from './errors.ts';
import { buildHttpRequest, maxRawResponseBytes, parseHttpResponse } from './pinned-http.ts';
import type { PinnedFetch } from './types.ts';

interface SocketLike {
  read(buffer: Uint8Array): Promise<number | null>;
  write(buffer: Uint8Array): Promise<number>;
  close(): void;
}

function closeQuietly(socket: SocketLike | null): void {
  if (!socket) return;
  try {
    socket.close();
  } catch {
    // The connection is already closed.
  }
}

/**
 * HTTPS transport that connects to an already validated IP address and performs
 * TLS with SNI and certificate verification for the original hostname.
 * The hostname is never resolved again by this transport.
 */
export function createPinnedHttpsFetch(): PinnedFetch {
  return async (request) => {
    if (
      typeof request.address !== 'string' ||
      request.address.length === 0 ||
      request.address.length > 64 ||
      !/^[0-9A-Fa-f:.]+$/.test(request.address)
    ) {
      throw new SafeFetchError('BLOCKED_ADDRESS', 'The host address is not a valid IP literal.');
    }

    const requestBytes = buildHttpRequest(request.hostname, request.path, request.headers);
    const rawLimit = maxRawResponseBytes(request.maxBytes);
    let conn: SocketLike | null = null;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutError = new SafeFetchError('REQUEST_TIMEOUT', 'The request timed out.');

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        try {
          conn?.close();
        } catch {
          // The connection may not be open yet.
        }
        reject(timeoutError);
      }, request.timeoutMs);
    });

    const task = (async (): Promise<Uint8Array> => {
      let tcp: SocketLike;
      try {
        tcp = (await Deno.connect({
          hostname: request.address,
          port: 443,
          transport: 'tcp',
        })) as SocketLike;
      } catch {
        throw new SafeFetchError('FETCH_FAILED', 'The request could not be completed.');
      }
      if (timedOut) {
        try {
          tcp.close();
        } catch {
          // Ignore close errors after timeout.
        }
        throw timeoutError;
      }
      conn = tcp;

      let tls: SocketLike;
      try {
        // hostname sets both SNI and certificate hostname verification.
        tls = (await Deno.startTls(tcp as Deno.Conn, {
          hostname: request.hostname,
          alpnProtocols: ['http/1.1'],
        })) as SocketLike;
      } catch {
        try {
          tcp.close();
        } catch {
          // Ignore close errors.
        }
        if (timedOut) throw timeoutError;
        throw new SafeFetchError(
          'TLS_FAILED',
          'The secure connection to the host could not be verified.',
        );
      }
      if (timedOut) {
        try {
          tls.close();
        } catch {
          // Ignore close errors after timeout.
        }
        throw timeoutError;
      }
      conn = tls;

      try {
        let written = 0;
        while (written < requestBytes.byteLength) {
          const count = await tls.write(requestBytes.subarray(written));
          if (!Number.isFinite(count) || count <= 0) {
            throw new SafeFetchError('FETCH_FAILED', 'The request could not be completed.');
          }
          written += count;
        }

        const parts: Uint8Array[] = [];
        let total = 0;
        const buffer = new Uint8Array(16 * 1024);
        for (;;) {
          const count = await tls.read(buffer);
          if (count === null) break;
          if (count === 0) continue;
          total += count;
          if (total > rawLimit) {
            throw new SafeFetchError(
              'RESPONSE_TOO_LARGE',
              'The response is larger than the allowed size limit.',
            );
          }
          parts.push(buffer.slice(0, count));
        }

        const out = new Uint8Array(total);
        let offset = 0;
        for (const part of parts) {
          out.set(part, offset);
          offset += part.byteLength;
        }
        return out;
      } catch (error) {
        if (error instanceof SafeFetchError) throw error;
        if (timedOut) throw timeoutError;
        throw new SafeFetchError('FETCH_FAILED', 'The request could not be completed.');
      }
    })();

    try {
      const raw = await Promise.race([task, timeoutPromise]);
      return parseHttpResponse(raw, request.maxBytes);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      closeQuietly(conn);
    }
  };
}
