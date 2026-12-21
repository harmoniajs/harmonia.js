import { allow, createHandler, deny, ephemeral, guard, messageCommand } from "harmonia.js/http";
import * as ui from "harmonia.js/ui";

declare module "harmonia.js/http" {
  interface Register {
    env: {
      DISCORD_PUBLIC_KEY: string;
      transcribe(url: string): Promise<string>;
    };
  }
}

const audioAttachment = guard.message(({ target }) => {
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
    return ui.message(
      ui.container("### Transcription", ui.divider(), text),
      ui.container(
        { accentColor: "#5865f2" },
        ui.section("**Audio**", audio.filename, ui.thumbnail(audio.url, { spoiler: true })),
        ui.gallery(audio.url, ui.media(audio.url, { description: "Waveform" })),
      ),
    );
  },
  onError: ({ error }) => `Transcription failed: ${error.message}`,
});

export default createHandler({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  install: "user",
  commands: [transcribe],
  onError: ({ command, error }) => console.error(command, error.stack),
});
