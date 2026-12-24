import { isObject } from "./values.js";

/**
 * Creates the error for a request that Discord rejected, with its reasons.
 *
 * @param action - What the request was for.
 * @param response - Discord's answer.
 * @param sent - What was sent, to call commands and options by their name instead of their index.
 */
export async function rejection(action: string, response: Response, sent?: unknown) {
  const { message, errors } = Object(await response.json().catch(() => undefined));
  const summary = `Discord ${action} failed (${response.status})`;
  // Some of Discord's messages repeat the status, as in "401: Unauthorized".
  const cause = message?.replace(`${response.status}: `, "");
  return new Error([cause ? `${summary}: ${cause}` : summary, ...reasons(errors, sent)].join("\n"));
}

/** Discord nests its reasons like the data: `{ 0: { name: { _errors: [{ message }] } } }`. */
function reasons(errors: unknown, sent: unknown, path: readonly string[] = []): string[] {
  if (!isObject(errors)) return [];
  return Object.entries(errors).flatMap(([key, value]) => {
    if (key === "_errors")
      return value.map(({ message }: { message: string }) =>
        path.length ? `${path.join(".")}: ${message}` : message,
      );
    const item = Object(sent)[key];
    return reasons(value, item, [...path, Object(item).name ?? key]);
  });
}
