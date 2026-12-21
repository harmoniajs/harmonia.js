import type { HttpConfig } from "../http.js";
import type { HttpEnv } from "../http-handlers.js";
import type { StateStore } from "../store.js";
import { toError } from "./values.js";

/** Creates the store when it's first needed, so commands without state never open one. */
export function storeFor({ state }: HttpConfig, env: HttpEnv): () => StateStore {
  let store: StateStore | undefined;
  return () => {
    if (!state) throw new Error("Set `state` in createHandler to use components and views");
    store ??= state instanceof Function ? state(env) : state;
    return store;
  };
}

export function reportTo(
  { onError }: HttpConfig,
  cause: unknown,
  command: string,
  interactionId?: string,
) {
  try {
    if (onError) onError({ error: toError(cause), command, interactionId });
    else console.error("Discord interaction failed", { command, interactionId }, cause);
  } catch (error) {
    console.error("onError failed", error, cause);
  }
}
