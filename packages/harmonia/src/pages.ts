import type { InteractionReplyOptions, RepliableInteraction } from "discord.js";
import type { HandlerContext } from "./handler-context.js";
import { definePages } from "./internal/pages.js";
import type { PagesFactory } from "./page-settings.js";

/** What `load` and `render` receive besides the page. */
export type PagesContext = Pick<
  HandlerContext<RepliableInteraction>,
  "api" | "bot" | "interaction" | "log" | "make"
>;

/** A page: text or Discord.js reply options. The handler that returns the pages can hide them. */
type Page = string | Omit<InteractionReplyOptions, "ephemeral">;

/** Shows a list one page at a time. */
export const pages: PagesFactory<PagesContext, Page> = definePages;
