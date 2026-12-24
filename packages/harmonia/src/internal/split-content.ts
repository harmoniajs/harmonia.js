/** Up to 2,000 characters, Discord's limit for a message, without cutting an emoji in half. */
const part = /[\s\S]{1,2000}(?<![\uD800-\uDBFF])/g;

/** Splits text into parts that each fit in a message. There's always one, even without text. */
export function splitContent(content: string | undefined): (string | undefined)[] {
  return content?.match(part) ?? [content];
}

/** The first response is a single message, so only a deferred reply can continue in more. */
export const tooLong = "Replies over 2,000 characters need `defer: true`";
