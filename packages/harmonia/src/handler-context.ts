import type { BotContext } from "./bot.js";
import type { BoundMake, BoundOpen } from "./components.js";
import type { BoundMount } from "./integrations.js";
import type { Log } from "./logger.js";
import type { HarmoniaModule } from "./modules.js";
import type { ResponseValue, WrappedResponse } from "./responses.js";
import type { SentMessage } from "./sent-message.js";

/** What every handler and guard receives. */
export interface HandlerContext<Interaction> extends BotContext {
  /** The Discord.js interaction. */
  interaction: Interaction;
  /** The module that has the command or component. */
  module: HarmoniaModule;
  /** Logs under the module's name, with the handler's name and the interaction's ID. */
  log: Log;
  /** Creates a button or select menu that only this user can use. */
  make: BoundMake;
  /** Creates a modal that only this user can submit. Return it to show it. */
  open: BoundOpen;
  /** Sends a view and returns its handle. */
  mount: BoundMount;
  /**
   * Replies before the handler is done, and returns where the message is. Return that as well, since
   * it's the reply.
   */
  send: (reply: ResponseValue | WrappedResponse) => Promise<SentMessage>;
}
