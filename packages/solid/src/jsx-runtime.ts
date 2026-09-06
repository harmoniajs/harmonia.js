import type { Element as RenderElement } from "./renderer.js";

export namespace JSX {
  export type Element = RenderElement;
  export interface ElementChildrenAttribute {
    children: {};
  }
  export interface IntrinsicElements {}
}
