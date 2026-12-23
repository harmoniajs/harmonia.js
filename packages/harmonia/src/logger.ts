/** Receives Harmonia's log messages. */
export interface Logger {
  /** Logs routine activity, such as each interaction. */
  debug<Data>(data: Data, message?: string): void;
  /** Logs something worth knowing. */
  info<Data>(data: Data, message?: string): void;
  /** Logs something that might be a problem. */
  warn<Data>(data: Data, message?: string): void;
  /** Logs a failure. `data` has the `error` and usually the `interactionId`. */
  error<Data>(data: Data, message?: string): void;
}

/**
 * Creates a logger.
 *
 * @param name - The module's name, or the command's or component's if the module has none.
 */
export type LoggerFactory = (name: string) => Logger;

export const defaultLoggerFactory: LoggerFactory = (name) => ({
  debug() {},
  info() {},
  warn() {},
  error(data, message) {
    console.error(`[${name}] ${message ?? "Interaction failed"}`, data);
  },
});
