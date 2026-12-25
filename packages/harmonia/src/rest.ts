/** A file to upload with a request. */
export interface RestFile {
  /** The file's name, with its extension. */
  name: string;
  /** The file's contents. */
  data: Uint8Array | string;
  /** The file's type, such as `image/png`. */
  contentType?: string;
  /** The form field to send it in, for the few requests that need a certain one. */
  key?: string;
}

/** What to send with a request. */
export interface RestOptions {
  /** The body, which is sent as JSON. */
  body?: unknown;
  /** Files to upload. */
  files?: RestFile[];
  /** What goes after the `?`. */
  query?: URLSearchParams;
  /** Why you're doing this, for the server's audit log. */
  reason?: string;
  /** Headers to add. */
  headers?: Record<string, string>;
  /**
   * Whether to send the bot's token.
   *
   * @defaultValue true
   */
  auth?: boolean;
  /** Sends `body` as it is instead of as JSON. */
  passThroughBody?: boolean;
  /** Sends every field of `body` in its own form field if there are `files`. */
  appendToFormData?: boolean;
  /** Cancels the request. */
  signal?: AbortSignal;
}

/**
 * Sends requests to Discord, with the bot's token. It waits out rate limits, and tries again if
 * Discord is down.
 *
 * @example
 * ```ts
 * await rest.put(`/guilds/${guildId}/members/${userId}/roles/${roleId}`, { reason: "Bought VIP" });
 * ```
 */
export interface Rest {
  get(path: `/${string}`, options?: RestOptions): Promise<unknown>;
  post(path: `/${string}`, options?: RestOptions): Promise<unknown>;
  put(path: `/${string}`, options?: RestOptions): Promise<unknown>;
  patch(path: `/${string}`, options?: RestOptions): Promise<unknown>;
  delete(path: `/${string}`, options?: RestOptions): Promise<unknown>;
}
