import type { SyncPayload } from '../types/leap';

const PRODUCTION_SYNC_ENDPOINT = 'https://leap-game.sooou.workers.dev/api/sync';
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function getSyncEndpoint(): string {
  if (typeof window !== 'undefined' && window.location.hostname === 'sooou0131.github.io') {
    return PRODUCTION_SYNC_ENDPOINT;
  }
  return '/api/sync';
}

export function buildPairUrl(syncKey: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.hostname === 'sooou0131.github.io'
      ? `${window.location.origin}/leap-game/`
      : typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? `${window.location.origin}/`
        : 'https://leap-game.sooou.workers.dev/';
  return `${origin}#sync=${encodeURIComponent(syncKey)}`;
}

export function generateSyncCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return `LEAP-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function normalizeSyncCode(raw: string): string {
  // Convert fullwidth ASCII to halfwidth, strip whitespace, uppercase
  const half = raw.replace(/[！-～]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
  return half.trim().replace(/\s+/g, '').toLocaleUpperCase('en-US');
}

export function isValidSyncCode(code: string): boolean {
  const n = normalizeSyncCode(code);
  return n.length >= 8 && n.length <= 128;
}

export async function syncWithCloud(
  syncKey: string,
  payload: SyncPayload
): Promise<{ payload: SyncPayload; updatedAt: number }> {
  const res = await fetch(getSyncEndpoint(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sync-Key': normalizeSyncCode(syncKey),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errJson?.error ?? `同期に失敗しました (HTTP ${res.status})`);
  }

  return (await res.json()) as { payload: SyncPayload; updatedAt: number };
}

export async function checkCloudProfile(
  syncKey: string
): Promise<{ exists: boolean; payload?: SyncPayload; updatedAt?: number }> {
  const res = await fetch(getSyncEndpoint(), {
    method: 'GET',
    headers: {
      'X-Sync-Key': normalizeSyncCode(syncKey),
    },
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errJson?.error ?? `確認に失敗しました (HTTP ${res.status})`);
  }

  return (await res.json()) as { exists: boolean; payload?: SyncPayload; updatedAt?: number };
}
