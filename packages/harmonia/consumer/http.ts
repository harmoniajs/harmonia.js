import {
  ApplicationIntegrationType,
  InteractionContextType,
  createHandler,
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
      run({ target, env }) {
        const audio = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
        return audio ? env.transcribe(audio.url) : "Select a voice message.";
      },
    },
  ],
});
