import type { ComponentStateInput } from "./component-settings.js";
import type { Duration } from "./duration.js";
import type { StandardSchemaV1 } from "./schema.js";

/** When a task runs: after a while, or at an exact time. */
export type TaskTime =
  | {
      /** How long to wait, such as `"30s"`, `"2h"` or `"7d"`. */
      in: Duration;
      at?: never;
    }
  | {
      in?: never;
      /** When to run it. If that's in the past, it runs right away. */
      at: Date;
    };

/** What scheduling a task takes: when it runs, and its state if it has a schema. */
export type TaskOptions<Schema extends StandardSchemaV1 | undefined> = TaskTime &
  ComponentStateInput<Schema>;
