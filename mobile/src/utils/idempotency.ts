/**
 * Idempotency key tracking for SellerOS mutating API calls.
 *
 * Contract:
 * - Every mutating request sends an `Idempotency-Key` header.
 * - Retrying an ambiguous network error MUST reuse the exact same key for the same action+payload.
 * - A 409 version conflict MUST NOT silently reuse or retry a financial action; the caller must
 *   refresh server state and let the human explicitly re-confirm with a new key and version.
 */

export interface PendingMutationKey {
  key: string;
  payloadSignature: string;
}

export function generateIdempotencyKey(prefix: string): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'mob';
  return `${safePrefix}-${randomPart}`;
}

export class IdempotencyTracker {
  private readonly inflight = new Map<string, PendingMutationKey>();

  /**
   * Returns an existing key if the exact same actionSlot + payloadSignature is being retried
   * after an ambiguous outcome; otherwise creates and stores a fresh key.
   */
  getOrCreate(actionSlot: string, payloadSignature: string): string {
    const existing = this.inflight.get(actionSlot);
    if (existing && existing.payloadSignature === payloadSignature) {
      return existing.key;
    }
    const key = generateIdempotencyKey(actionSlot);
    this.inflight.set(actionSlot, { key, payloadSignature });
    return key;
  }

  /**
   * Clears the stored key once a definitive server response (2xx or terminal 4xx like 409/403/400)
   * is received. Network/timeout/5xx errors intentionally leave the key intact for safe retry.
   */
  clear(actionSlot: string): void {
    this.inflight.delete(actionSlot);
  }

  clearAll(): void {
    this.inflight.clear();
  }
}

export function isAmbiguousOutcomeStatus(status: number | undefined): boolean {
  if (status === undefined) {
    // Network failure / timeout before receiving HTTP status
    return true;
  }
  return status === 408 || status === 429 || status >= 500;
}
