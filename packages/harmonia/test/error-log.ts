import type { ErrorLog, LoggerFactory } from "../src/logger.js";

/** Creates a logger that keeps errors in `logged` instead of printing them. */
export function errorLog() {
  const logged: ErrorLog[] = [];
  const logger: LoggerFactory = () => ({
    debug() {},
    info() {},
    warn() {},
    error: (data) => logged.push(data),
  });
  return { logged, logger };
}
