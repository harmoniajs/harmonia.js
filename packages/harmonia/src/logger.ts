export interface Logger {
  debug<Data>(data: Data, message?: string): void;
  info<Data>(data: Data, message?: string): void;
  warn<Data>(data: Data, message?: string): void;
  error<Data>(data: Data, message?: string): void;
}

export type LoggerFactory = (name: string) => Logger;

const silentLogger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

export const silentLoggerFactory: LoggerFactory = () => silentLogger;
