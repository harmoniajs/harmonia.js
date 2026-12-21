import { transform } from "@solidjs/compiler";

export function compile(source: string, filename: string): string {
  return transform(source, {
    filename,
    generate: "universal",
    moduleName: "@harmonia.js/solid/runtime",
  }).code;
}
