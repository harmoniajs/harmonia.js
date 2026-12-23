import type { HttpEnv, MessageContext } from "harmonia.js/http";

export { default as feedback } from "../feedback.ts";
export { state } from "../state.ts";

export declare function transcribeAudio(
  env: HttpEnv,
  audio: MessageContext["target"] | string,
): Promise<string>;

export declare function getForecast(env: HttpEnv, city: string, days: number): Promise<string>;
