import { expect, test } from "bun:test";

import { check } from "./examples.ts";

const guide = `# A guide

\`\`\`ts
import { command, option, shout } from "harmonia.js";

const greet = command({
  name: "greet",
  descripton: "Greet someone",
  description: "Greet someone",
  options: { user: option.user("Who to greet") },
  run: ({ options }) => options.user.toUpperCase(),
});
\`\`\`

\`\`\`ts
await db.save(greet);
\`\`\`
`;

test("reports mistakes at their line in the guide", async () => {
  const { count, errors } = await check({ "guide.mdx": guide });

  expect(count).toBe(2);
  expect(errors).toEqual([
    expect.stringMatching(/^guide\.mdx:4:\d+ .*no exported member 'shout'/),
    expect.stringMatching(/^guide\.mdx:8:\d+ [\s\S]*'descripton' does not exist/),
    expect.stringMatching(/^guide\.mdx:11:\d+ .*'toUpperCase' does not exist on type 'User'/),
    expect.stringMatching(
      /^guide\.mdx:16:\d+ Cannot find name 'db'[\s\S]*from tools\/examples\/pages\/guide\.ts/,
    ),
  ]);
}, 30_000);
