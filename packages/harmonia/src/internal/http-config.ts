import type { HttpConfig } from "../http.js";
import type { HttpEnv } from "../http-handlers.js";
import type { StateStore } from "../store.js";
import { isPrimitive } from "./values.js";

/** Creates the store when it's first needed, so commands without state never open one. */
export function storeFor({ state }: HttpConfig, env: HttpEnv): () => StateStore {
  let store: StateStore | undefined;
  return () => {
    if (!state)
      throw new Error(
        "Set `state` in createHandler to use components, modals, views, cooldowns and tasks",
      );
    store ??= state instanceof Function ? state(env) : state;
    return store;
  };
}

export function publicKeyFor({ publicKey }: HttpConfig, env: HttpEnv) {
  return isPrimitive(publicKey, "string") ? publicKey : publicKey(env);
}
