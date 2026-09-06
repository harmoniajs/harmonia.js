import { packageVersion } from "@/lib/package";
import Link from "next/link";

const features = [
  [
    "Typed end to end",
    "Command options, component state, and guard extensions arrive at handlers without manual casts.",
  ],
  [
    "State that survives",
    "Persist component state with ownership, expiry, validation, and atomic consumption.",
  ],
  [
    "Your client, your stack",
    "Keep control of the Discord.js client, storage, deployment, and application structure.",
  ],
] as const;

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-24 md:py-32">
        <p className="mb-5 font-mono text-sm text-fd-muted-foreground">
          harmonia.js / v{packageVersion}
        </p>
        <h1 className="max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl md:text-6xl">
          Typed interaction composition for Discord.js.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-fd-muted-foreground">
          Commands, components, guards, persisted state, and plain-object responses in one small
          runtime.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link
            href="/docs/"
            className="inline-flex h-10 items-center rounded-lg bg-fd-primary px-4 text-sm font-medium text-fd-primary-foreground transition-colors hover:bg-fd-primary/90"
          >
            Read the docs
          </Link>
          <Link
            href="/docs/quickstart/"
            className="inline-flex h-10 items-center rounded-lg border bg-fd-background px-4 text-sm font-medium transition-colors hover:bg-fd-accent"
          >
            Quickstart
          </Link>
          <a
            href="https://www.npmjs.com/package/harmonia.js"
            className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
          >
            npm
          </a>
        </div>
      </section>

      <section className="border-y bg-fd-card/40">
        <div className="mx-auto grid max-w-6xl divide-y px-6 md:grid-cols-3 md:divide-x md:divide-y-0">
          {features.map(([title, description]) => (
            <article key={title} className="py-8 md:px-8 md:first:pl-0 md:last:pr-0">
              <h2 className="font-medium">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-fd-muted-foreground">{description}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
