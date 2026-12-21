/* eslint-disable anti-slop/no-runtime-typeof -- Check definitions provided through the core integration boundary. */
import type { Integration, AnyViewDefinition } from "harmonia.js";
import { MessageFlags } from "discord.js";
import { ViewManager, interactionTransport, type ViewDefinition } from "./views.js";
import { disableMessage } from "./discord.js";

export function solid(): Integration {
  return {
    name: "solid",
    create({ client, state, views, log }) {
      const definitions = new Map<string, ViewDefinition<any>>();
      for (const definition of views) {
        // SAFETY: Solid definitions are registered under this integration's name and checked below.
        const candidate = definition as ViewDefinition<any>;
        if (typeof candidate !== "function" || typeof candidate.render !== "function")
          throw new Error(`Invalid Solid view: ${definition.id}`);
        definitions.set(definition.id, candidate);
      }
      const definitionFor = (definition: AnyViewDefinition) => {
        const registered = definitions.get(definition.id);
        if (registered !== definition) throw new Error(`Unregistered Solid view: ${definition.id}`);
        return registered;
      };
      const messageAt = async (target: { channelId: string; messageId: string }) => {
        const channel = await client.channels.fetch(target.channelId);
        if (!channel?.isTextBased() || !("messages" in channel))
          throw new Error("View channel is unavailable");
        return channel.messages.fetch(target.messageId);
      };
      const manager = new ViewManager({
        state,
        async edit(target, payload) {
          await (
            await messageAt(target)
          ).edit({
            components: payload.components,
            files: payload.files,
            allowedMentions: payload.allowedMentions,
          });
        },
        async disable(target) {
          await disableMessage(await messageAt(target));
        },
        onError(error, instanceId) {
          log.error({ error, instanceId }, "View failed");
        },
      });
      for (const definition of definitions.values()) manager.register(definition);
      return {
        dispatch: (interaction) => manager.dispatch(interaction),
        get: (definition, id) => manager.restore(id, definitionFor(definition)),
        detach: () => manager.detach(),
        async mount(definition, initial, options, context) {
          const registered = definitionFor(definition);
          const interaction = context.interaction;
          if (context.update) throw new Error("Mounting a view as an update is not supported");
          if (context.ephemeral && interaction.deferred && !interaction.ephemeral)
            throw new Error("Cannot mount a private view on a public deferral");
          if (registered.durable && (context.ephemeral || interaction.ephemeral))
            throw new Error("Durable views require a non-ephemeral message");
          const transport = interactionTransport(interaction);
          const send = transport.send;
          transport.send = (payload) =>
            send(
              context.ephemeral
                ? { ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }
                : payload,
            );
          return manager.mount(registered, {
            state: initial,
            shared: options.shared,
            ownerId: options.shared ? undefined : interaction.user.id,
            transport,
          });
        },
      };
    },
  };
}
