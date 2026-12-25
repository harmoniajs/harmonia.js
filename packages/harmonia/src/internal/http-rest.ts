import type { HttpConfig } from "../http.js";
import type { HttpEnv } from "../http-handlers.js";
import type { Rest, RestOptions } from "../rest.js";
import { createApi } from "./create-api.js";
import { encode, request } from "./discord-request.js";
import { everyone, type DraftContext } from "./drafts.js";
import { isPrimitive } from "./values.js";

/** Creates the `api` that handlers receive. */
export const createHttpApi = (
  config: HttpConfig,
  env: HttpEnv,
  { components, store }: Pick<DraftContext, "components" | "store">,
) => createApi(createRest(config, env), { components, store, i18n: config.i18n, owner: everyone });

/** Sends requests as the bot. */
function createRest({ token, fetch: send = fetch }: HttpConfig, env: HttpEnv): Rest {
  function authorization() {
    if (!token) throw new Error("Set `token` in createHandler to use `bot` or `api`");
    return `Bot ${isPrimitive(token, "string") ? token : token(env)}`;
  }

  const create =
    (method: string) =>
    async (path: string, options: RestOptions = {}): Promise<unknown> => {
      const { auth = true, query, reason, signal } = options;
      const { body, headers: contentType } = encode(options);
      const headers = new Headers({ ...contentType, ...options.headers });
      if (auth) headers.set("Authorization", authorization());
      if (reason) headers.set("X-Audit-Log-Reason", encodeURIComponent(reason));
      const url = `https://discord.com/api/v10${path}${query?.size ? `?${query}` : ""}`;
      const init = { method, headers, body, signal };
      const response = await request(send, url, init, {
        // Whoever has a webhook's token can use it, so it doesn't belong in logs.
        action: `${method} ${path.replace(/(?<=^\/webhooks\/\d+\/)[^/]+/, "...")}`,
        sent: options.body,
      });
      return read(response);
    };

  return {
    get: create("GET"),
    post: create("POST"),
    put: create("PUT"),
    patch: create("PATCH"),
    delete: create("DELETE"),
  };
}

/** Reads an answer: usually JSON, but it can be an image or nothing. */
function read(response: Response): unknown {
  if (response.status === 204) return undefined;
  const isJson = response.headers.get("Content-Type")?.startsWith("application/json");
  return isJson ? response.json() : response.arrayBuffer();
}
