import type { GenericStorage } from "@zama-fhe/sdk";
/** Disposable memory only. Late SDK writes cannot revive a disconnected wallet's credentials. */
export class SessionStorage implements GenericStorage {
  private values = new Map<string, unknown>();
  private closed = false;
  async get<T = unknown>(key: string): Promise<T | null> {
    return this.closed ? null : ((this.values.get(key) as T) ?? null);
  }
  async set<T = unknown>(key: string, value: T): Promise<void> {
    if (!this.closed) this.values.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.values.delete(key);
  }
  dispose() {
    this.closed = true;
    this.values.clear();
  }
}
export function publicError(error: unknown): string {
  // Never display raw RPC/SDK errors: they can embed call inputs or decrypted values.
  const text = error instanceof Error ? error.message.toLowerCase() : "";
  if (/reject|user denied|4001/.test(text))
    return "Request declined. Nothing was submitted. Retry when ready.";
  if (/insufficient funds/.test(text))
    return "Insufficient Sepolia ETH for gas. Fund this wallet and retry.";
  if (/chain|network/.test(text))
    return "Network mismatch or connection issue. Switch to Sepolia and retry.";
  if (/deadline|expired/.test(text))
    return "The action deadline passed. Refresh the match and resolve its timeout.";
  if (/acl|not allowed|unauthorized|permission/.test(text))
    return "Decryption denied. Only the authorized pilot may reveal this information.";
  return "The request could not be completed. Refresh the match, check your connection, and retry.";
}
