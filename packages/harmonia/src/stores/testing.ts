import type { StateStore } from "../store.js";

/**
 * Checks that a store follows the {@link StateStore} rules. It takes about a second and cleans up
 * after itself.
 *
 * @param store - The store to check.
 * @param peer - A second connection to the same data, to check that they work together.
 * @returns A promise that rejects with the first rule the store breaks.
 *
 * @example
 * ```ts
 * test("store", () => verifyStateStore(new MyStore(db)));
 * ```
 */
export async function verifyStateStore(store: StateStore, peer: StateStore = store): Promise<void> {
  const key = `harmonia:test:${crypto.randomUUID()}`;
  function check(ok: boolean, message: string) {
    if (!ok) throw new Error(`StateStore: ${message}`);
  }
  try {
    check((await store.get(key)) === null, "missing keys must return null");
    await store.set(key, "", null);
    check((await peer.get(key)) === "", "empty strings are values");
    await store.set(key, "once", null);
    const results = await Promise.all([store.take(key), peer.take(key)]);
    check(results.includes("once") && results.includes(null), "take must have one winner");
    check((await store.get(key)) === null, "take must delete the key");
    await peer.set(key, "expires", 10);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    check(
      (await store.get(key)) === null && (await peer.take(key)) === null,
      "expired values must be absent",
    );
    if (store.compareAndSet && peer.compareAndSet) {
      const winners = await Promise.all([
        store.compareAndSet(key, null, "a", null),
        peer.compareAndSet(key, null, "b", null),
      ]);
      check(winners.filter(Boolean).length === 1, "only one conditional create may succeed");
      const value = winners[0] ? "a" : "b";
      check(!(await peer.compareAndSet(key, "stale", null, null)), "stale delete succeeded");
      check(await store.compareAndSet(key, value, "new", null), "matching replacement failed");
      check(!(await store.compareAndSet(key, value, "lost", null)), "stale replacement succeeded");
      check(await peer.compareAndSet(key, "new", null, null), "matching delete failed");
      check((await store.get(key)) === null, "conditional delete left a value");
    }
    await store.set(key, "delete", null);
    await store.delete(key);
    check((await peer.get(key)) === null, "delete must remove the value");
  } finally {
    await store.delete(key);
  }
}
