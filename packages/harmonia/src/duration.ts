/** Milliseconds, or text such as `"30s"`, `"10m"`, `"24h"` or `"7d"`. */
export type Duration = number | `${number}${"s" | "m" | "h" | "d"}`;

const units = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

export function milliseconds(duration: Duration): number {
  const match = /^(\d+(?:\.\d+)?)([smhd])$/.exec(String(duration));
  const value = match ? Number(match[1]) * units[match[2] as keyof typeof units] : Number(duration);
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new RangeError(`Expected positive milliseconds or text such as "10m", not ${duration}`);
  return value;
}
