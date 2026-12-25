import { RouteBases } from "discord-api-types/v10";
import type { Api } from "../api.js";
import type { Rest, RestFile, RestOptions } from "../rest.js";
import { requests, type IrregularMethods } from "./discord-api.js";
import { saveDrafts, type DraftContext } from "./drafts.js";
import { isObject } from "./values.js";

type Path = `/${string}`;
type Settings = Pick<RestOptions, "reason" | "signal">;

/** Creates a method for every request that Discord's API has. */
export function createApi(discord: Rest, drafts: DraftContext): Api {
  const rest = saving(discord, drafts);
  const irregular: Record<string, object> = { ...createIrregularMethods(rest) };
  const groups = Object.entries(requests).map(([group, rows]) => {
    const methods = Object.entries(rows).map(([name, row]) => [name, createMethod(rest, row)]);
    return [group, { ...Object.fromEntries(methods), ...irregular[group] }];
  });
  return { rest, ...Object.fromEntries(groups) };
}

/** Saves the components in what's sent. */
function saving(rest: Rest, drafts: DraftContext): Rest {
  const create =
    (method: keyof Rest) =>
    async (path: Path, options: RestOptions = {}) => {
      if (options.passThroughBody) return rest[method](path, options);
      return rest[method](path, { ...options, body: await saveDrafts(options.body, drafts) });
    };
  return {
    get: create("get"),
    post: create("post"),
    put: create("put"),
    patch: create("patch"),
    delete: create("delete"),
  };
}

/**
 * Creates the method that a row describes, such as `PUT /guilds/:/bans/: ~`. Every `:` is an
 * argument, and so is each of these at the end:
 *
 * - `=` is the body.
 * - `~` is a body that can be left out.
 * - `+` is a body that can have `files`.
 * - `?` is the query.
 *
 * With a `!`, the request goes without the bot's token. The last argument is the request's settings.
 */
function createMethod(rest: Rest, row: string) {
  const [verb = "", pattern = "", inputs = ""] = row.split(" ");
  const method = verb.toLowerCase() as "get" | "post" | "put" | "patch" | "delete";
  return async (...args: any[]) => {
    const url = pattern.replaceAll(":", () => segment(args.shift())) as Path;
    const sent: RestOptions = {};
    for (const input of inputs) {
      if (input === "!") sent.auth = false;
      else if (input === "?") sent.query = search(args.shift());
      else if (input === "+") {
        const { files, ...body } = args.shift();
        Object.assign(sent, { files, body });
      } else sent.body = args.shift() ?? (input === "~" ? {} : undefined);
    }
    const { reason, signal }: Settings = args.shift() ?? {};
    return rest[method](url, { ...sent, reason, signal });
  };
}

/** Discord's answers are what the types say. */
type TrustedRest = { [Verb in keyof Rest]: (...args: Parameters<Rest[Verb]>) => Promise<any> };

/** The ones that a row can't describe, because they build their body or need special headers. */
function createIrregularMethods(rest: TrustedRest): IrregularMethods {
  const inLanguage = (locale?: string) => (locale ? { "X-Discord-Locale": locale } : undefined);
  const usersFile = (file: RestFile): RestFile => ({
    key: "target_users_file",
    contentType: "text/csv",
    ...file,
  });
  /** With its own token, a webhook doesn't need the bot's. */
  const webhook = (id: string, token?: string) =>
    token ? path`/webhooks/${id}/${token}` : path`/webhooks/${id}`;
  const requestToken = (body: object, { signal }: Settings = {}) =>
    rest.post("/oauth2/token", { ...form(body), auth: false, signal });

  return {
    applicationCommands: {
      getGlobalCommands: (application, query, { locale, signal } = {}) =>
        rest.get(path`/applications/${application}/commands`, {
          query: search(query),
          headers: inLanguage(locale),
          signal,
        }),
      getGuildCommands: (application, guild, query, { locale, signal } = {}) =>
        rest.get(path`/applications/${application}/guilds/${guild}/commands`, {
          query: search(query),
          headers: inLanguage(locale),
          signal,
        }),
      editGuildCommandPermissions: (token, application, guild, command, body, { signal } = {}) =>
        rest.put(
          path`/applications/${application}/guilds/${guild}/commands/${command}/permissions`,
          {
            body,
            headers: { Authorization: `Bearer ${token.replace("Bearer ", "")}` },
            auth: false,
            signal,
          },
        ),
    },
    channels: {
      bulkDeleteMessages: (channel, messages, { reason, signal } = {}) =>
        rest.post(path`/channels/${channel}/messages/bulk-delete`, {
          body: { messages },
          reason,
          signal,
        }),
      followAnnouncements: (channel, webhook_channel_id, { reason, signal } = {}) =>
        rest.post(path`/channels/${channel}/followers`, {
          body: { webhook_channel_id },
          reason,
          signal,
        }),
      createInvite: (channel, { targetUsersFile, ...body }, { reason, signal } = {}) =>
        rest.post(path`/channels/${channel}/invites`, {
          body,
          files: targetUsersFile && [usersFile(targetUsersFile)],
          reason,
          signal,
        }),
      createThread(channel, body, message, { reason, signal } = {}) {
        const place = message
          ? path`/channels/${channel}/messages/${message}/threads`
          : path`/channels/${channel}/threads`;
        return rest.post(place, { body, reason, signal });
      },
      createForumThread(channel, { message, ...thread }, { reason, signal } = {}) {
        const { files, ...first } = message;
        const body = { ...thread, message: first };
        return rest.post(path`/channels/${channel}/threads`, { body, files, reason, signal });
      },
    },
    guilds: {
      get: (guild, query, { signal } = {}) =>
        rest.get(path`/guilds/${guild}`, { query: search(query), signal }),
      getWidgetImage: (guild, style, { signal } = {}) =>
        rest.get(path`/guilds/${guild}/widget.png`, { query: search({ style }), signal }),
      createSticker: (guild, { file, ...body }, { reason, signal } = {}) =>
        rest.post(path`/guilds/${guild}/stickers`, {
          body,
          files: [{ ...file, key: "file" }],
          appendToFormData: true,
          reason,
          signal,
        }),
    },
    invites: {
      updateTargetUsers: (code, file, { signal } = {}) =>
        rest.put(path`/invites/${code}/target-users`, { files: [usersFile(file)], signal }),
    },
    oauth2: {
      generateAuthorizationURL: (options) =>
        `${RouteBases.api}/oauth2/authorize?${search(options)}`,
      tokenExchange: requestToken,
      refreshToken: requestToken,
      getToken: requestToken,
      revokeToken(application, secret, body, { signal } = {}) {
        const { headers, ...sent } = form(body);
        const Authorization = `Basic ${btoa(`${application}:${secret}`)}`;
        return rest.post("/oauth2/token/revoke", {
          ...sent,
          headers: { ...headers, Authorization },
          auth: false,
          signal,
        });
      },
    },
    threads: {
      getMember: (thread: string, user: string, query?: object, { signal }: Settings = {}) =>
        rest.get(path`/channels/${thread}/thread-members/${user}`, {
          query: search(query),
          signal,
        }),
    },
    users: {
      createDM: (recipient_id, { signal } = {}) =>
        rest.post("/users/@me/channels", { body: { recipient_id }, signal }),
    },
    webhooks: {
      get: (id, { token, signal } = {}) => rest.get(webhook(id, token), { auth: !token, signal }),
      edit: (id, body, { token, reason, signal } = {}) =>
        rest.patch(webhook(id, token), { body, auth: !token, reason, signal }),
      delete: (id, { token, reason, signal } = {}) =>
        rest.delete(webhook(id, token), { auth: !token, reason, signal }),
      execute(id: string, token: string, message: any, { signal }: Settings = {}) {
        const { wait, thread_id, with_components, files, ...body } = message;
        const query = search({ wait, thread_id, with_components });
        return rest.post(webhook(id, token), { query, body, files, auth: false, signal });
      },
      editMessage(id, token, messageId, message, { signal } = {}) {
        const { thread_id, with_components, files, ...body } = message;
        const query = search({ thread_id, with_components });
        const place = path`/webhooks/${id}/${token}/messages/${messageId}`;
        return rest.patch(place, { query, body, files, auth: false, signal });
      },
    },
  };
}

/** Creates a path, as in ``path`/guilds/${id}` ``. */
const path = (strings: TemplateStringsArray, ...values: unknown[]) =>
  String.raw(strings, ...values.map(segment)) as Path;

function segment(value: unknown) {
  const text = encodeURIComponent(String(value ?? ""));
  // With these, the request would go somewhere else.
  if (/^\.{0,2}$/.test(text)) throw new TypeError(`${JSON.stringify(value)} isn't an ID`);
  return text;
}

/** Creates a query. A list repeats its name, and what isn't set is left out. */
function search(values: object = {}) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values))
    for (const item of [value].flat()) {
      const text = item instanceof Date ? item.toISOString() : (item ?? undefined);
      if (text !== undefined && !isObject(text)) query.append(name, String(text));
    }
  return query;
}

/** Sends a body like a form does. */
const form = (body: object) => ({
  body: search(body),
  passThroughBody: true,
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
});
