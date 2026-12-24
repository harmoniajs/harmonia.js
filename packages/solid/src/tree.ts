import { createComponent, createRenderEffect, createRoot, flush, type Element } from "solid-js";
import { ViewContext, type ViewControls } from "./context.js";
import { controls, customId } from "./discord.js";
import { fail, Node, type Action } from "./node.js";
import { serialize, type MessagePayload } from "./serialize.js";
import { setup } from "./setup.js";

export interface Frame {
  payload: MessagePayload;
  /** What each control does, by the last part of its custom ID. */
  actions: ReadonlyMap<string, Action>;
  revision: number;
}

/**
 * Fingerprints a frame's controls. A restored view compares it, so that a click never runs a
 * different control after a deployment. Text can change without affecting it.
 */
export async function layout({ payload }: Frame): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify(payload.components.flatMap(controls)));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function draw(root: Node, view: string, revision: number): Frame {
  const actions = new Map<string, Action>();
  const payload = serialize(root, {
    action(node, action) {
      const { id } = action;
      if (id !== undefined && (!id || id.length > 50))
        fail(node, "IDs can contain 1 to 50 characters");
      // Discord refuses a click if the message no longer has that custom ID. So it only changes
      // with each revision for controls without an ID, which might mean something else by then.
      const control = id === undefined ? `${revision}:${actions.size}` : `#${id}`;
      if (actions.has(control)) fail(node, `another control has the ID "${id}"`);
      actions.set(control, action);
      return customId({ view, control });
    },
  });
  return { payload, actions, revision };
}

export function createTree(
  factory: () => Element,
  view: ViewControls,
  changed: () => void,
  revision = 0,
) {
  return createRoot((dispose) => {
    const root = new Node("root", () =>
      createComponent(ViewContext, {
        value: view,
        get children() {
          return factory();
        },
      }),
    );
    let latest: Frame | Error | undefined;
    function compute() {
      try {
        return draw(root, view.id, revision);
      } catch (cause) {
        // Surface render failures to the update that triggered them so it can roll back.
        return cause instanceof Error ? cause : new Error(String(cause), { cause });
      }
    }

    createRenderEffect(
      compute,
      (frame) => {
        const initial = latest === undefined;
        latest = frame;
        if (!initial) changed();
      },
      { ssrSource: "client" },
    );
    // Frames that were never read share a revision, so a view that settles over several renders
    // gets the same one each time it's restored.
    function read() {
      flush();
      if (latest instanceof Error) throw latest;
      if (!latest) throw new Error(`Solid loaded its server build. ${setup}`);
      revision = latest.revision + 1;
      return latest;
    }
    return {
      dispose,
      read,
      /** Draws the same content as a new revision. */
      refresh() {
        latest = draw(root, view.id, revision);
        return read();
      },
      get latest() {
        return latest;
      },
    };
  });
}
