import { button, command, defineModule, ephemeral, field, guard, modal, option } from "harmonia.js";
import { ChannelType } from "harmonia.js/enums";
import * as ui from "harmonia.js/ui";
import { z } from "zod";

// Only text channels can have private threads.
const inTextChannel = guard(({ interaction: { channel }, allow, deny }) =>
  channel?.type === ChannelType.GuildText
    ? allow({ channel })
    : deny(ephemeral("Use this in a text channel.")),
);

// 1. /tickets posts a message with a button that never expires.
const setup = command({
  name: "tickets",
  description: "Let people open tickets in this channel",
  permissions: ["ManageChannels"],
  guards: [inTextChannel],
  options: { team: option.role("Who answers the tickets") },
  async run({ options }) {
    const button = await openTicket.make({
      shared: true,
      label: "Open a ticket",
      style: "primary",
      state: { team: options.team.id },
    });
    return ui.message(
      ui.container("## Need help?", "Only you and our team can see your ticket.", ui.row(button)),
    );
  },
});

// 2. The button opens a form.
const openTicket = button({
  id: "open-ticket",
  state: z.object({ team: z.string() }),
  lifetime: null,
  run: ({ open, state }) => open(form, { state }),
});

// 3. The form starts a private thread. Pinging people there adds them to it.
const form = modal({
  id: "new-ticket",
  title: "Open a ticket",
  state: z.object({ team: z.string() }),
  fields: {
    subject: field.text("What do you need help with?", { maxLength: 100 }),
    details: field.paragraph("Tell us more", { maxLength: 1000 }),
  },
  guards: [inTextChannel],
  defer: true,
  ephemeral: true,
  async run({ interaction, state, fields, guards }) {
    const { user } = interaction;
    const thread = await guards.channel.threads.create({
      name: fields.subject,
      type: ChannelType.PrivateThread,
    });
    const button = await closeTicket.make({ shared: true, label: "Close" });
    await thread.send({
      content: `<@&${state.team}>, ${user} needs help.\n>>> ${fields.details}`,
      components: [ui.row(button)],
      allowedMentions: { roles: [state.team], users: [user.id] },
    });
    return `Your ticket is open: ${thread}`;
  },
});

// 4. Closing a ticket archives the thread, and only moderators can open it again.
const closeTicket = button({
  id: "close-ticket",
  lifetime: null,
  async run({ interaction }) {
    const { channel, user } = interaction;
    if (!channel?.isThread()) return ephemeral("Couldn't find this ticket.");
    await interaction.reply(`Closed by ${user}.`);
    await channel.edit({ archived: true, locked: true });
  },
});

export default defineModule({
  name: "tickets",
  commands: [setup],
  components: [openTicket, form, closeTicket],
});
