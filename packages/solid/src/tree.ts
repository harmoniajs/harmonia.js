import { createHash } from "node:crypto";
import {
  createComponent,
  createRenderEffect,
  createRoot,
  flush,
  getOwner,
  runWithOwner,
  type Element,
} from "solid-js";
import { ViewContext, type ViewControls } from "./context.js";
import { Node, type Action } from "./node.js";
import type { SavedView } from "./record.js";
import { serialize, type MessagePayload } from "./serialize.js";

export interface Frame {
  payload: MessagePayload;
  actions: Action[];
  revision: number;
}

export function layout(frame: Frame): string {
  return createHash("sha256").update(JSON.stringify(frame.payload.components)).digest("hex");
}

function draw(root: Node, id: string, revision: number): Frame {
  const actions: Action[] = [];
  const payload = serialize(root, {
    action(_, action) {
      const index = actions.push(action) - 1;
      return `hv:${id}:${revision}:${index}`;
    },
  });
  return { payload, actions, revision };
}

export function createTree(
  factory: () => Element,
  controls: ViewControls,
  changed: () => void,
  saved?: SavedView,
) {
  return createRoot((dispose) => {
    const owner = getOwner();
    const root = new Node("root", () =>
      createComponent(ViewContext, {
        value: controls,
        get children() {
          return factory();
        },
      }),
    );
    let revision = saved?.revision ?? 0;
    let latest: Frame | Error | undefined;
    function compute() {
      try {
        const frame = draw(root, controls.id, revision++);
        // Never bind an old custom ID to a different control after a deployment.
        if (saved && frame.revision === saved.revision && saved.layout !== layout(frame))
          return draw(root, controls.id, revision++);
        return frame;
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
    return {
      dispose,
      get latest() {
        return latest;
      },
      run: (operation: () => void) => runWithOwner(owner, operation),
      read() {
        flush();
        if (latest instanceof Error) throw latest;
        if (!latest)
          throw new Error(
            "Solid loaded its server build. Use @harmonia.js/solid/preload on Bun or --import @harmonia.js/solid/register on Node.",
          );
        return latest;
      },
    };
  });
}
