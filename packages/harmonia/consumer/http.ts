import {
  allow,
  createHandler,
  deny,
  ephemeral,
  guard,
  messageCommand,
  ui,
  type MessageContext,
} from "harmonia.js/http";

declare module "harmonia.js/http" {
  interface Register {
    env: {
      DISCORD_PUBLIC_KEY: string;
      transcribe(url: string): Promise<string>;
    };
  }
}

const audioAttachment = guard(({ target }: MessageContext) => {
  const audio = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
  return audio ? allow({ audio }) : deny(ephemeral("Select a voice message."));
});

const transcribe = messageCommand({
  name: "Transcribe",
  defer: true,
  ephemeral: true,
  guards: [audioAttachment],
  async run({ env, audio }) {
    const text = await env.transcribe(audio.url);
    return ui.message(ui.container({ accentColor: "#5865f2" }, text));
  },
});

export default createHandler({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  install: "user",
  commands: [transcribe],
});
