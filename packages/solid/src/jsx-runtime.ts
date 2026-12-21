import type { Element as RenderElement } from "solid-js";

function missingCompiler(): never {
  throw new Error(
    "Solid JSX needs @harmonia.js/solid/preload on Bun or --import @harmonia.js/solid/register on Node.",
  );
}

export {
  missingCompiler as jsx,
  missingCompiler as jsxs,
  missingCompiler as jsxDEV,
  missingCompiler as Fragment,
};

export namespace JSX {
  export type Element = RenderElement;
  export interface ElementChildrenAttribute {
    children: {};
  }
  export interface IntrinsicElements {}
}
