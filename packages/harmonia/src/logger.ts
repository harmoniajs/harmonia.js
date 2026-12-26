import { isObject, isPrimitive, toError } from "./internal/values.js";

/** What a logger's `error()` receives. */
export interface ErrorLog {
  /** What was thrown. If it wasn't an `Error`, it's in `error.cause`. */
  error: Error;
  /** The command's name, the component's or task's ID, or the webhook event type. */
  handler?: string;
  interactionId?: string;
  /** What `schedule()` returned, if a task failed. */
  taskId?: string;
}

/** Receives what Harmonia logs, and what your own code logs with {@link Log}. */
export interface Logger {
  /** Logs routine activity, such as each interaction. */
  debug<Data>(data: Data, message?: string): void;
  /** Logs something worth knowing. */
  info<Data>(data: Data, message?: string): void;
  /** Logs something that might be a problem. */
  warn<Data>(data: Data, message?: string): void;
  /** Logs a failure as soon as it happens, before any `onError` runs. */
  error(data: ErrorLog, message?: string): void;
}

/** Takes a message, data, or both. */
interface Write {
  (message: string): void;
  (data: object, message?: string): void;
}

/** Logs from your own code to the app's {@link Logger}. */
export interface Log {
  /** Logs detail for debugging, which the default logger doesn't print. */
  readonly debug: Write;
  /** Logs something worth knowing. */
  readonly info: Write;
  /** Logs something that might be a problem. */
  readonly warn: Write;
  /**
   * Logs a failure that you handled. Harmonia already logs what you throw.
   *
   * @param data - What you caught as `error`, and anything else that helps.
   */
  error(data: { error: unknown; [name: string]: unknown }, message?: string): void;
}

/**
 * Creates a logger.
 *
 * @param name - The module's name, or the command's, component's or task's if the module has none.
 */
export type LoggerFactory = (name: string) => Logger;

const defaultLoggerFactory: LoggerFactory = (name) => {
  const print = (level: "info" | "warn" | "error") => (data: unknown, message?: string) => {
    const line = message ? `[${name}] ${message}` : `[${name}]`;
    if (isObject(data) && !Object.keys(data).length) console[level](line);
    else console[level](line, data);
  };
  return { debug() {}, info: print("info"), warn: print("warn"), error: print("error") };
};

/** Wraps the app's logger, so that a bug in it can't keep a user from getting a reply. */
export function createLoggerFactory(factory = defaultLoggerFactory): LoggerFactory {
  return (name) => {
    let logger: Logger | undefined;
    const write = (level: keyof Logger) => (data: any, message?: string) => {
      try {
        logger ??= factory(name);
        logger[level](data, message);
      } catch (cause) {
        console.error("[harmonia] logger failed", withJson({ error: toError(cause), data }));
      }
    };
    const error = write("error");
    return {
      debug: write("debug"),
      info: write("info"),
      warn: write("warn"),
      error: (data, message) => error(withJson(data), message),
    };
  };
}

/** Cloudflare saves logs as JSON, which normally leaves out an error's message and stack. */
function withJson<Data extends { error: Error }>(data: Data): Data {
  const toJSON = () => ({ ...data, error: describe(data.error) });
  // It isn't enumerable, so consoles don't print it.
  return Object.defineProperty({ ...data }, "toJSON", { value: toJSON });
}

function describe(error: Error): object {
  const { name, message, stack } = error;
  // Other causes could be anything, even something that JSON can't write.
  const cause = error.cause instanceof Error ? describe(error.cause) : undefined;
  return { ...error, name, message, stack, cause };
}

/** Creates the `log` for a module or a handler, and adds `about` to everything it logs. */
export function createLog(logger: Logger, about: object = {}): Log {
  const write =
    (level: "debug" | "info" | "warn"): Write =>
    (data: string | object, message?: string) =>
      isPrimitive(data, "string")
        ? logger[level](about, data)
        : logger[level]({ ...data, ...about }, message);
  return {
    debug: write("debug"),
    info: write("info"),
    warn: write("warn"),
    error: (data, message) =>
      logger.error({ ...data, error: toError(data.error), ...about }, message),
  };
}
