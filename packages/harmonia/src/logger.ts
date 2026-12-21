export interface Logger {
  debug<Data>(data: Data, message?: string): void;
  info<Data>(data: Data, message?: string): void;
  warn<Data>(data: Data, message?: string): void;
  error<Data>(data: Data, message?: string): void;
}

export type LoggerFactory = (name: string) => Logger;

export const defaultLoggerFactory: LoggerFactory = (name) => ({
  debug() {},
  info() {},
  warn() {},
  error(_data, message) {
    console.error(`[${name}] ${message ?? "Interaction failed"}`);
  },
});
