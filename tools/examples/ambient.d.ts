// The `Env` that `wrangler types` would generate for the examples' Worker.
declare namespace Cloudflare {
  interface Env {
    DISCORD_PUBLIC_KEY: string;
    DISCORD_TOKEN: string;
  }
}
interface Env extends Cloudflare.Env {}

// Just enough of the packages that the examples import but the repository doesn't install.

declare module "cloudflare:workers" {
  export class DurableObject<Bindings = Cloudflare.Env> {
    protected env: Bindings;
    protected ctx: {
      storage: {
        kv: {
          get<T>(key: string): T | undefined;
          put<T>(key: string, value: T): void;
          delete(key: string): boolean;
        };
        get<T>(key: string): Promise<T | undefined>;
        put<T>(key: string, value: T): Promise<void>;
        getAlarm(): Promise<number | null>;
        setAlarm(time: number): Promise<void>;
        deleteAlarm(): Promise<void>;
        deleteAll(): Promise<void>;
      };
    };
  }

  interface Namespace<Stub> {
    getByName(name: string): Stub;
  }

  export const exports: {
    State: Namespace<
      Omit<import("harmonia.js/http").AtomicStateStore, "delete"> & { delete(): Promise<void> }
    >;
    Timer: Namespace<{ start(id: string, deadline: number): Promise<void> }>;
  };
}

declare module "cf/config" {
  interface Binding {
    type: string;
  }
  export const bindings: { text(value: string): Binding };
  export const exports: { durableObject(options: { storage: "sqlite" }): Binding };
  export function defineConfig(config: {
    worker: {
      name: string;
      compatibilityDate: string;
      entrypoint: object;
      observability?: { enabled: boolean };
      env?: Record<string, Binding>;
      exports?: Record<string, Binding>;
    };
  }): object;
}

declare module "vite" {
  export function defineConfig(config: { plugins: { name: string }[] }): object;
}

declare module "@cloudflare/vite-plugin" {
  export function cloudflare(): { name: string };
}
