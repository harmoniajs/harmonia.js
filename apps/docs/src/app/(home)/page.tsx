import { BrokenBuild } from "@/components/broken-build";
import { getMDXComponents } from "@/components/mdx";
import { packageVersion } from "@/lib/package";
import Link from "next/link";
import Example from "./example.mdx";
import JsxExample from "./jsx.mdx";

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
      <section className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-16 lg:grid-cols-2">
        <div>
          <p className="mb-5 font-mono text-sm text-fd-muted-foreground">
            harmonia.js / v{packageVersion}
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            The TypeScript framework for Discord bots.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-fd-muted-foreground">
            Typed commands, buttons, modals and JSX messages, on Discord.js or plain HTTP.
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
        </div>
        <div className="min-w-0">
          <Example components={getMDXComponents()} />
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

      <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-6 py-20 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight">Messages in JSX</h2>
          <p className="mt-4 mb-8 max-w-xl text-lg leading-8 text-fd-muted-foreground">
            Write a message as a{" "}
            <Link
              href="/docs/ui/solid/"
              className="text-fd-foreground underline underline-offset-4"
            >
              Solid component
            </Link>
            . When its state changes, Harmonia edits the message.
          </p>
          <BrokenBuild />
        </div>
        <div className="min-w-0">
          <JsxExample components={getMDXComponents()} />
        </div>
      </section>
    </main>
  );
}
