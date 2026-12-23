// The app as the Gateway guides have it, and as the default export, as the HTTP guides do.
import { Harmonia } from "harmonia.js";
import { createHandler } from "harmonia.js/http";
import { createMemoryStore } from "harmonia.js/stores/memory";

import greetings from "./modules/greetings.ts";

export const app = new Harmonia({ modules: [greetings], state: createMemoryStore() });

export default createHandler({ publicKey: (env) => env.DISCORD_PUBLIC_KEY });
