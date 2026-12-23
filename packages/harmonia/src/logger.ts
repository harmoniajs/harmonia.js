/** Receives Harmonia's log messages. */
export interface Logger {
  /** Logs routine activity, such as each interaction. */
  debug<Data>(data: Data, message?: string): void;
  /** Logs something worth knowing. */
  info<Data>(data: Data, message?: string): void;
  /** Logs something that might be a problem. */
  warn<Data>(data: Data, message?: string): void;
  /** Logs a failure. `data` has the `error`, and usually the `handler` and `interactionId`. */
  error<Data>(data: Data, message?: string): void;
}

/**
 * Creates a logger.
 *
 * @param name - The module's name, or the command's or component's if the module has none.
 */
export type LoggerFactory = (name: string) => Logger;

const defaultLoggerFactory: LoggerFactory = (name) => ({
  debug() {},
  info() {},
  warn() {},
  error(data, message) {
    console.error(`[${name}] ${message ?? "Interaction failed"}`, data);
  },
});

/** Wraps the app's logger, so that a bug in it can't keep a user from getting a reply. */
export function createLoggerFactory(factory = defaultLoggerFactory): LoggerFactory {
  return (name) => {
    let logger: Logger | undefined;
    const write =
      (level: keyof Logger) =>
      <Data>(data: Data, message?: string) => {
        try {
          logger ??= factory(name);
          logger[level](data, message);
        } catch (error) {
          console.error("[harmonia] logger failed", { error, data });
        }
      };
    return {
      debug: write("debug"),
      info: write("info"),
      warn: write("warn"),
      error: write("error"),
    };
  };
}
