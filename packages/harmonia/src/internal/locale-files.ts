import type { LocaleString } from "discord-api-types/v10";
import type { LocaleFiles, LocaleTexts } from "../locale-texts.js";

/** Which language Discord uses if a command isn't translated to someone's own. */
export const related: { readonly [Locale in LocaleString]?: LocaleString } = {
  "en-US": "en-GB",
  "en-GB": "en-US",
  "es-419": "es-ES",
};

/** Reads what a file has for a name, but not what every object has, such as `constructor`. */
export function own<Text>(
  texts: { readonly [name: string]: Text } | undefined,
  name: string,
): Text | undefined {
  return texts && Object.hasOwn(texts, name) ? texts[name] : undefined;
}

/** The files that can have a text for someone, best first. */
export function filesFor(
  { fallback, locales }: LocaleFiles,
  locale: string | null | undefined,
): (readonly [locale: LocaleString, texts: LocaleTexts])[] {
  const wanted = locale as LocaleString;
  return Array.from(new Set([wanted, related[wanted], fallback])).flatMap((name) => {
    const texts = name && locales[name];
    return texts ? [[name, texts] as const] : [];
  });
}

/** Throws if any of the files has a problem. The error lists all of them. */
export function checkFiles(
  { locales }: LocaleFiles,
  original: string,
  check: (texts: LocaleTexts) => Iterable<string>,
): void {
  const problems = Object.entries(locales).flatMap(([locale, texts]) =>
    Array.from(check(texts), (problem) => `\n  ${locale}: ${problem}`),
  );
  if (problems.length)
    throw new Error(`These translations don't match ${original}:${problems.join("")}`);
}
