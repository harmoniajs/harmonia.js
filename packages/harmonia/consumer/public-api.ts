import {
  Harmonia,
  button,
  command,
  defineModule,
  option,
  type StandardSchemaV1,
} from "harmonia.js";
import { deployCommands, type DeploymentScope } from "harmonia.js/deployment";
import { createFileStore } from "harmonia.js/stores/file";
import { createMemcachedStore, type MemcachedStoreClient } from "harmonia.js/stores/memcached";
import { createMemoryStore } from "harmonia.js/stores/memory";
import { createRedisStore, type RedisStoreClient } from "harmonia.js/stores/redis";

const stringSchema: StandardSchemaV1<string> = {
  "~standard": {
    version: 1,
    vendor: "fixture",
    validate: (value) =>
      String(value) === value ? { value } : { issues: [{ message: "string" }] },
  },
};

const action = button({
  id: "fixture:action",
  state: stringSchema,
  run({ state }) {
    const value: string = state;
    return value;
  },
});

const ping = command({
  name: "ping",
  description: "Ping",
  options: { text: option.string("Text") },
  async run({ make, options }) {
    await make(action, { label: options.text, state: options.text });
    return options.text;
  },
});

const app = new Harmonia({
  state: createMemoryStore(),
  modules: [defineModule({ commands: [ping], components: [action] })],
});

declare const redis: RedisStoreClient;
createRedisStore(redis);
const file = createFileStore({ file: "state.sqlite", busyTimeoutMs: 100 });
file.close();
declare const memcached: MemcachedStoreClient;
createMemcachedStore(memcached);

const scope: DeploymentScope = "global";
void deployCommands({ app, applicationId: "application", token: "token", scope });
