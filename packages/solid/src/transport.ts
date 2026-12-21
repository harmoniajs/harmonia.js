import {
  MessageFlags,
  type InteractionReplyOptions,
  type InteractionEditReplyOptions,
  type RepliableInteraction,
} from "discord.js";
import type { StateStore } from "harmonia.js";
import { disableControls } from "./discord.js";

export interface MessageTarget {
  channelId: string;
  messageId: string;
}

export interface ViewTransport {
  readonly expiresAt?: number;
  send(payload: InteractionReplyOptions): Promise<MessageTarget>;
  edit(target: MessageTarget, payload: InteractionReplyOptions): Promise<void>;
  disable?(target: MessageTarget): Promise<void>;
}

export interface MountOptions<State extends object> {
  state: State;
  ownerId?: string;
  shared?: boolean;
  durable?: boolean;
  lifetime?: number | null;
  transport: ViewTransport;
}

export interface ViewManagerOptions {
  state: StateStore;
  edit(target: MessageTarget, payload: InteractionReplyOptions): Promise<void>;
  disable?(target: MessageTarget): Promise<void>;
  onError?: (error: Error, instanceId?: string) => void;
}

export function interactionTransport(interaction: RepliableInteraction): ViewTransport {
  return {
    expiresAt: interaction.createdTimestamp + 15 * 60_000,
    async send(payload) {
      if (interaction.replied) throw new Error("Interaction already replied");
      if (interaction.deferred) await interaction.editReply(editPayload(payload));
      else await interaction.reply(payload);
      const message = await interaction.fetchReply();
      return { channelId: message.channelId, messageId: message.id };
    },
    async edit(_target, payload) {
      await interaction.editReply(editPayload(payload));
    },
    async disable() {
      const message = await interaction.fetchReply();
      await interaction.editReply({
        components: disableControls(message.components.map((component) => component.toJSON())),
        allowedMentions: { parse: [] },
      });
    },
  };
}

function editPayload(payload: InteractionReplyOptions): InteractionEditReplyOptions {
  return {
    components: payload.components,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: payload.allowedMentions,
    files: payload.files,
  };
}
