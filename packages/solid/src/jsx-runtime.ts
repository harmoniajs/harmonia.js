import type { Element as RenderElement } from "solid-js";
import { setup } from "./setup.js";

function missingCompiler(): never {
  throw new Error(`Solid JSX needs a compiler. ${setup}`);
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
