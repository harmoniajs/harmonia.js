import { ChannelType, MessageFlags } from "harmonia.js/enums";
import {
  allow,
  button,
  command,
  createHandler,
  defineModule,
  deny,
  ephemeral,
  event,
  Events,
  field,
  guard,
  messageCommand,
  modal,
  option,
} from "harmonia.js/http";
import { testBot } from "harmonia.js/http/testing";
import { defineI18n } from "harmonia.js/i18n";
import { createMemoryStore } from "harmonia.js/stores/memory";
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
  const isVoice = ((target.flags ?? 0) & MessageFlags.IsVoiceMessage) !== 0;
  if (!isVoice) return deny(ephemeral("Select a voice message."));
  const audio = target.attachments.find((file) => file.content_type?.startsWith("audio/"));
  return audio ? allow({ audio }) : deny(ephemeral("Select a voice message."));
});

const transcribe = messageCommand({
  name: "Transcribe",
  defer: true,
  ephemeral: true,
  guards: [audioAttachment],
  async run({ env, guards: { audio } }) {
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

const form = modal({
  id: "rename-form",
  title: "Rename",
  fields: {
    name: field.text("Name"),
    reason: field.paragraph("Reason").optional(),
    channel: field.channel("Channel", { channelTypes: [ChannelType.GuildText] }),
  },
  run({ fields }) {
    const name: string = fields.name;
    const reason: string | undefined = fields.reason;
    if (fields.channel.type !== ChannelType.GuildText) return "Pick a text channel.";
    return ephemeral(`Renamed to ${name} (${reason ?? "no reason"}).`);
  },
});

const rename = button({
  id: "rename",
  guards: [({ interaction }) => allow({ sentAt: interaction.message.timestamp })],
  run: ({ guards }) => (guards.sentAt ? form() : undefined),
});

const settings = command({
  name: "settings",
  description: "Change your settings",
  options: { section: option.string("Section").default("General") },
  autocomplete: { section: ({ value }) => [{ name: `Search for ${value}`, value: "search" }] },
  run({ options }) {
    const section: string = options.section;
    const button = rename({ label: "Rename", shared: true });
    return { content: section, components: [ui.row(button)] };
  },
});

const authorized = event({
  type: Events.ApplicationAuthorized,
  run({ ack, data, env, log }) {
    const id: string = data.user.id;
    const key: string = env.DISCORD_PUBLIC_KEY;
    ack();
    if (key) log.info({ id }, "authorized");
    // @ts-expect-error Only entitlement events have a SKU.
    void data.sku_id;
  },
});

const module = defineModule({
  commands: [settings],
  components: [rename, form],
  events: [authorized],
});

const de = { modals: { "rename-form": { title: "Umbenennen", fields: { name: "Name" } } } };
const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": {}, de } });

export default createHandler({
  publicKey: (env) => env.DISCORD_PUBLIC_KEY,
  install: "user",
  state: createMemoryStore(),
  modules: [module],
  commands: [transcribe],
  events: [
    event({
      type: "ENTITLEMENT_CREATE",
      run({ data, log }) {
        const sku: string = data.sku_id;
        log.info({ sku });
        // @ts-expect-error An entitlement has a user ID, not a user object.
        void data.user;
      },
    }),
  ],
  i18n,
  onError: ({ module, error }) => ephemeral(`${module?.name ?? "app"}: ${error.message}`),
});

const bot = testBot({ modules: [module], env: { transcribe: async () => "Hi" } });
await bot.event(Events.ApplicationAuthorized, { user: { username: "sam" } });
// @ts-expect-error Gateway events can't be delivered over HTTP.
event({ type: "MESSAGE_CREATE", run() {} });
// @ts-expect-error Webhook handlers don't return interaction replies.
event({ type: Events.EntitlementDelete, run: () => "Deleted" });
const opened = await (await bot.command("settings", { section: "General" })).click("Rename");
const files: readonly File[] = (await opened.submit({ name: "Sam" })).files;
export { files };
