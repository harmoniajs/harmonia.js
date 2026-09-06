export type Duration = number | `${number}${"s" | "m" | "h" | "d"}`;
const units = new Map([
  ["s", 1000],
  ["m", 60_000],
  ["h", 3_600_000],
  ["d", 86_400_000],
]);
export function milliseconds(duration: Duration): number {
  const match = /^(\d+(?:\.\d+)?)([smhd])$/.exec(String(duration));
  const value = match ? Number(match[1]) * (units.get(match[2]!) ?? 0) : Number(duration);
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error("Duration must be positive milliseconds or a duration such as 10m");
  return value;
}
export function elapsed(deadline: number | null): boolean {
  return deadline !== null && Date.now() >= deadline;
}

export class ActionQueue {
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

export class DeadlineTimer {
  private timer?: ReturnType<typeof setTimeout>;
  clear(): void {
    clearTimeout(this.timer);
  }
  schedule(deadlines: readonly (number | null)[], callback: () => void): void {
    this.clear();
    const active = deadlines.filter((value): value is number => value !== null);
    if (!active.length) return;
    const delay = Math.max(0, Math.min(...active) - Date.now());
    const maximum = 2_147_483_647;
    this.timer = setTimeout(
      () => {
        if (delay > maximum) this.schedule(deadlines, callback);
        else callback();
      },
      Math.min(delay, maximum),
    );
    this.timer.unref?.();
  }
}
