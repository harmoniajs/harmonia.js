import { createContext, useContext, type Element } from "solid-js";

/** What {@link useView} returns. */
export interface ViewControls {
  /** Identifies the view. */
  readonly id: string;
  /**
   * Ends the view and disables its controls. In a click handler, this happens after the handler
   * returns.
   *
   * @param replacement - Renders a message to show instead.
   */
  end(replacement?: () => Element): void;
}

export const ViewContext = /* @__PURE__ */ createContext<ViewControls | null>(null);

/**
 * Gets the view that a component is in, such as to end it.
 *
 * @returns The view's ID and `end()`.
 * @throws Error outside a view.
 *
 * @example
 * ```tsx
 * function Finish() {
 *   const view = useView();
 *   return <Button onClick={() => view.end(() => <Text>Done.</Text>)}>Finish</Button>;
 * }
 * ```
 */
export function useView(): ViewControls {
  const controls = useContext(ViewContext);
  if (!controls) throw new Error("useView() only works inside a view");
  return controls;
}
