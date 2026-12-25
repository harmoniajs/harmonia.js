import { createHandler } from "harmonia.js/http";
import authorized from "./authorized";

export default createHandler({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  events: [authorized],
});
