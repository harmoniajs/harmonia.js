import type { ErrorLog, LoggerFactory } from "../src/logger.js";

/** Creates a logger that keeps errors in `logged` and warnings in `warned`. */
export function errorLog() {
  const logged: ErrorLog[] = [];
  const warned: unknown[] = [];
  const logger: LoggerFactory = () => ({
    debug() {},
    info() {},
    warn: (data) => warned.push(data),
    error: (data) => logged.push(data),
  });
  return { logged, warned, logger };
}
