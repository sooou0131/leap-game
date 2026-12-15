import { mergeSyncPayloads, validateAndNormalizeSyncPayload } from '../src/core/syncMerge';
import type { SyncPayload } from '../src/types/leap';

const MAX_BODY_BYTES = 512 * 1024;
const ALLOWED_STATIC_ORIGINS = new Set([
  'https://leap-game.sooou.workers.dev',
  'https://sooou0131.github.io',
]);

function resolveCorsOrigin(request: Request): string | null {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  if (ALLOWED_STATIC_ORIGINS.has(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return null;
}

function buildHeaders(request: Request, extra?: Record<string, string>): Headers {
  const headers = new Headers(extra);
  const corsOrigin = resolveCorsOrigin(request);
  if (corsOrigin) {
    headers.set('Access-Control-Allow-Origin', corsOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Sync-Key');
    headers.set('Access-Control-Max-Age', '86400');
    headers.set('Vary', 'Origin');
  }
  headers.set('Cache-Control', 'no-store');
  return headers;
}

function jsonResponse(request: Request, data: unknown, status = 200): Response {
  const headers = buildHeaders(request, { 'Content-Type': 'application/json; charset=utf-8' });
  return new Response(JSON.stringify(data), { status, headers });
}

function normalizeSyncKey(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

async function hashSyncKey(rawKey: string): Promise<string | null> {
  const normalized = normalizeSyncKey(rawKey);
  if (normalized.length < 8 || normalized.length > 128) {
    return null;
  }
  const bytes = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface SyncRow {
  payload: string;
  updated_at: number;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith('/api/')) {
      return new Response('Not Found', { status: 404 });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildHeaders(request) });
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse(request, { ok: true, service: 'leap-game-sync' });
    }

    if (url.pathname !== '/api/sync') {
      return jsonResponse(request, { error: 'Not found' }, 404);
    }

    const rawKey = request.headers.get('X-Sync-Key') ?? '';
    const keyHash = await hashSyncKey(rawKey);
    if (!keyHash) {
      return jsonResponse(request, { error: 'Invalid or missing X-Sync-Key (8-128 chars)' }, 400);
    }

    try {
      if (request.method === 'GET') {
        const row = await env.DB.prepare(
          'SELECT payload, updated_at FROM sync_profiles WHERE key_hash = ?'
        )
          .bind(keyHash)
          .first<SyncRow>();

        if (!row) {
          return jsonResponse(request, { exists: false });
        }

        const parsed = validateAndNormalizeSyncPayload(JSON.parse(row.payload));
        return jsonResponse(request, {
          exists: true,
          payload: parsed,
          updatedAt: row.updated_at,
        });
      }

      if (request.method === 'POST') {
        const contentLength = Number(request.headers.get('Content-Length') ?? '0');
        if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
          return jsonResponse(request, { error: 'Payload too large' }, 413);
        }

        const rawText = await request.text();
        if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
          return jsonResponse(request, { error: 'Payload too large' }, 413);
        }

        let parsedBody: unknown;
        try {
          parsedBody = JSON.parse(rawText);
        } catch {
          return jsonResponse(request, { error: 'Invalid JSON body' }, 400);
        }

        let incoming: SyncPayload;
        try {
          incoming = validateAndNormalizeSyncPayload(parsedBody);
        } catch (err) {
          return jsonResponse(
            request,
            { error: err instanceof Error ? err.message : 'Invalid sync payload' },
            400
          );
        }

        const existingRow = await env.DB.prepare(
          'SELECT payload, updated_at FROM sync_profiles WHERE key_hash = ?'
        )
          .bind(keyHash)
          .first<SyncRow>();

        let merged = incoming;
        if (existingRow) {
          try {
            const existingPayload = validateAndNormalizeSyncPayload(JSON.parse(existingRow.payload));
            merged = mergeSyncPayloads(existingPayload, incoming);
          } catch {
            // If stored row is unexpectedly corrupt, replace with validated incoming
            merged = incoming;
          }
        }

        const now = Date.now();
        const serialized = JSON.stringify(merged);
        await env.DB.prepare(
          `INSERT INTO sync_profiles (key_hash, payload, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key_hash) DO UPDATE SET
             payload = excluded.payload,
             updated_at = excluded.updated_at`
        )
          .bind(keyHash, serialized, now)
          .run();

        console.log(
          JSON.stringify({
            event: 'sync_upsert',
            keyPrefix: keyHash.slice(0, 8),
            wordCount: Object.keys(merged.progress).length,
            updatedAt: now,
          })
        );

        return jsonResponse(request, {
          ok: true,
          payload: merged,
          updatedAt: now,
        });
      }

      return jsonResponse(request, { error: 'Method not allowed' }, 405);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'sync_error',
          message: err instanceof Error ? err.message : String(err),
        })
      );
      return jsonResponse(request, { error: 'Internal sync error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
