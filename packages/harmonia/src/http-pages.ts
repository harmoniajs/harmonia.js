import type { HandlerContext } from "./http-handlers.js";
import type { HttpReply } from "./http-replies.js";
import { definePages } from "./internal/pages.js";
import type { PagesFactory } from "./page-settings.js";

/** What `load` and `render` receive besides the page. */
export type PagesContext = Pick<
  HandlerContext,
  "api" | "bot" | "env" | "interaction" | "log" | "make"
>;

/** Shows a list one page at a time. */
export const pages: PagesFactory<PagesContext, HttpReply> = definePages;
