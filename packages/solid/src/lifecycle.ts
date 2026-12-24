/** Milliseconds, or a duration such as `"30s"`, `"10m"`, `"2h"` or `"1d"`. */
export type Duration = number | `${number}${"s" | "m" | "h" | "d"}`;

const units = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

export function milliseconds(duration: Duration): number {
  const match = /^(\d+(?:\.\d+)?)([smhd])$/.exec(String(duration));
  const value = match ? Number(match[1]) * units[match[2] as keyof typeof units] : Number(duration);
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new RangeError('Durations are positive milliseconds or strings such as "10m"');
  return value;
}

export const day = units.d;

/** Runs operations one at a time, in order. */
export class Queue {
  private tail: Promise<void> = Promise.resolve();

  run<Value>(operation: () => Promise<Value>): Promise<Value> {
    const result = this.tail.then(operation);
    this.tail = result.then(
      () => {},
      () => {},
    );
    return result;
  }
}
