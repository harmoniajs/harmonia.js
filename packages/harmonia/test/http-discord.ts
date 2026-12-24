import { ComponentType, InteractionType } from "discord-api-types/v10";
import { createHandler, type HttpConfig, type HttpEnv } from "../src/http.js";
import { errorLog } from "./error-log.js";
import { submitted, type Submission } from "./modal-submission.js";

const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
if (!("privateKey" in keys)) throw new Error("Expected an Ed25519 key pair");
const { privateKey } = keys;

export const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", keys.publicKey)).toString(
  "hex",
);

export async function signed(body: string, time = String(Math.floor(Date.now() / 1000))) {
  const data = new TextEncoder().encode(time + body);
  const signature = await crypto.subtle.sign("Ed25519", privateKey, data);
  return new Request("https://example.com/interactions", {
    method: "POST",
    body,
    headers: {
      "X-Signature-Ed25519": Buffer.from(signature).toString("hex"),
      "X-Signature-Timestamp": time,
    },
  });
}

interface Call {
  method: string;
  path: string;
  body?: any;
  files: string[];
  authorization: string | null;
}

/** What the bot responds, in the HTTP response or in a request of its own. */
interface Sent {
  /** The interaction response: 4 replies, 5 and 6 defer, 7 updates, 8 completes and 9 opens. */
  type: number;
  data: any;
}

interface Payload {
  type: number;
  data: any;
  member?: { user: { id: string } };
  user?: { id: string };
  message?: Source;
}

interface Source {
  id: string;
  channel_id: string;
  flags?: number;
}

interface ClickOptions {
  user?: string;
  type?: ComponentType;
  values?: string[];
  resolved?: object;
  flags?: number;
}

/** Sends signed interactions to a new handler each time, like a serverless host. */
export function httpDiscord(config: Omit<HttpConfig, "publicKey" | "fetch">, env = {} as HttpEnv) {
  const calls: Call[] = [];
  const { logged, warned, logger } = errorLog();
  /** What Discord answers, or only to requests with this `method`. */
  const failure: { status: number; code?: number; method?: string } = { status: 200 };
  const message = { id: "message", channel_id: "channel" };

  async function fetch(url: string, init: RequestInit) {
    const request = new Request(url, init);
    const { headers } = request;
    let body;
    const files = [];
    if (headers.get("Content-Type")?.startsWith("multipart/")) {
      const form = await request.formData();
      body = JSON.parse(String(form.get("payload_json")));
      for (const value of form.values()) if (value instanceof File) files.push(value.name);
    } else if (init.body) body = await request.json();
    const { pathname } = new URL(url);
    const path = pathname.replace("/api/v10", "").replace("/webhooks/456/token", "");
    calls.push({
      method: request.method,
      path,
      body,
      files,
      authorization: headers.get("Authorization"),
    });
    const { status, code, method = request.method } = failure;
    if (method !== request.method) return Response.json(message);
    return Response.json({ ...message, code }, { status });
  }
  const create = () => createHandler({ logger, ...config, publicKey, fetch });
  const resident = create();

  async function send(interaction: Payload, app = create()): Promise<Sent> {
    const tasks: Promise<void>[] = [];
    const body = { id: "123", application_id: "456", token: "token", ...interaction };
    const response = await app.fetch(await signed(JSON.stringify(body)), env, {
      waitUntil: (task) => tasks.push(task),
    });
    const callback = calls.findLast(({ path }) => path.endsWith("/callback"));
    const answer: any = response.status === 202 ? callback?.body : await response.json();
    await Promise.all(tasks);
    return answer;
  }

  return {
    app: resident,
    calls,
    logged,
    warned,
    failure,
    send,
    command: (name: string, app?: typeof resident, user = "owner") =>
      send({ type: 2, member: { user: { id: user } }, data: { type: 1, name } }, app),
    click: (
      customId: string,
      {
        user = "owner",
        type = ComponentType.Button,
        values,
        resolved,
        flags = 0,
      }: ClickOptions = {},
      app?: typeof resident,
    ) =>
      send(
        {
          type: InteractionType.MessageComponent,
          member: { user: { id: user } },
          message: { ...message, flags },
          data: { custom_id: customId, component_type: type, values, resolved },
        },
        app,
      ),
    submit: (customId: string, fields: Submission, resolved?: object) =>
      send({
        type: InteractionType.ModalSubmit,
        user: { id: "owner" },
        data: { custom_id: customId, components: submitted(fields), resolved },
      }),
  };
}
