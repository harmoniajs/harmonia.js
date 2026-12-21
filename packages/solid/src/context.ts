import { createContext, useContext, type Element } from "solid-js";

/** What `useView()` returns. */
export interface ViewControls {
  /** The view's instance ID. */
  readonly id: string;
  /**
   * Finishes the view. Its message keeps the current content with the controls disabled, or shows
   * `replacement` instead. Inside a control's handler, this happens once the handler returns.
   */
  end(replacement?: () => Element): void;
}

export const ViewContext = /* @__PURE__ */ createContext<ViewControls | null>(null);

/**
 * Gives any component inside a view access to it.
 *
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
