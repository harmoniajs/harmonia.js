import type { LoggerFactory } from "../src/logger.js";

interface LoggedError {
  error: Error;
  handler?: string;
  interactionId?: string;
}

/** Creates a logger that keeps errors in `logged` instead of printing them. */
export function errorLog() {
  const logged: LoggedError[] = [];
  const logger: LoggerFactory = () => ({
    debug() {},
    info() {},
    warn() {},
    error: (data) => logged.push(data as LoggedError),
  });
  return { logged, logger };
}
