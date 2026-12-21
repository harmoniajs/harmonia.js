import {
  ApplicationIntegrationType,
  InteractionContextType,
  createHandler,
  ui,
} from "harmonia.js/http";

interface Env {
  DISCORD_PUBLIC_KEY: string;
  transcribe(url: string): Promise<string>;
}

export default createHandler<Env>({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  commands: [
    {
      commandKind: "message",
      name: "Transcribe",
      integrationTypes: [ApplicationIntegrationType.UserInstall],
      contexts: [
        InteractionContextType.Guild,
        InteractionContextType.BotDM,
        InteractionContextType.PrivateChannel,
      ],
      defer: true,
      ephemeral: true,
      async run({ target, env }) {
        const audio = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
        if (!audio) return "Select a voice message.";
        const text = await env.transcribe(audio.url);
        return ui.message(ui.container({ accentColor: "#5865f2" }, text));
      },
    },
  ],
});
