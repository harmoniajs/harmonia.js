import { packageVersion } from "@/lib/package";
import Link from "next/link";

const features = [
  [
    "Types all the way through",
    "Options, saved data and submitted fields reach your code with the right types.",
  ],
  ["Buttons that survive restarts", "Their data is saved in SQLite, Redis or your own database."],
  [
    "Your bot stays yours",
    "Harmonia only handles interactions. Keep your Discord.js client and everything around it.",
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
          Write Discord bots as typed functions.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-fd-muted-foreground">
          Slash commands, buttons and modals for Discord.js and Cloudflare Workers. What a function
          returns is the reply.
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
