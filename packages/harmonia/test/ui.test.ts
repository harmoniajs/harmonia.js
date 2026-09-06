import { describe, expect, test } from "bun:test";
import {
  type APIStringSelectComponent,
  type InteractionReplyOptions,
  ButtonStyle,
  ComponentType,
  MessageFlags,
} from "discord.js";

import { ui } from "../src/ui.ts";

describe("ui.embed", () => {
  test("returns a plain Discord embed payload", () => {
    const timestamp = new Date("2026-08-30T12:34:56.000Z");

    expect(
      ui.embed({
        title: "Profile",
        description: "Account overview",
        color: "#5865f2",
        thumbnail: "https://example.com/avatar.png",
        fields: [{ name: "Plan", value: "Pro", inline: true }],
        footer: { text: "User 123", iconUrl: "https://example.com/icon.png" },
        timestamp,
      }),
    ).toEqual({
      title: "Profile",
      description: "Account overview",
      color: 0x5865f2,
      thumbnail: { url: "https://example.com/avatar.png" },
      fields: [{ name: "Plan", value: "Pro", inline: true }],
      footer: { text: "User 123", icon_url: "https://example.com/icon.png" },
      timestamp: "2026-08-30T12:34:56.000Z",
    });
  });

  test("keeps numeric colors and ISO timestamps", () => {
    expect(ui.embed({ color: 0x123456, timestamp: "2026-08-30T00:00:00.000Z" })).toEqual({
      color: 0x123456,
      timestamp: "2026-08-30T00:00:00.000Z",
    });
  });

  test("rejects invalid colors", () => {
    expect(() => ui.embed({ color: "#nope" })).toThrow(TypeError);
    expect(() => ui.embed({ color: 0x1000000 })).toThrow(RangeError);
  });
});

describe("Components V2 helpers", () => {
  test("builds the documented message", () => {
    const manage = ui.link({
      label: "Manage account",
      url: "https://example.com/manage",
      emoji: "gear",
      disabled: true,
    });
    const content = ui.container(
      { accentColor: "#5865f2" },
      "### Ada",
      ui.divider(),
      ui.section("**Plan:** Pro", ui.thumbnail("https://example.com/avatar.png")),
      ui.row(manage),
    );

    expect(ui.message(content) satisfies InteractionReplyOptions).toEqual({
      flags: MessageFlags.IsComponentsV2,
      components: [
        {
          type: ComponentType.Container,
          accent_color: 0x5865f2,
          components: [
            { type: ComponentType.TextDisplay, content: "### Ada" },
            { type: ComponentType.Separator, divider: true },
            {
              type: ComponentType.Section,
              components: [{ type: ComponentType.TextDisplay, content: "**Plan:** Pro" }],
              accessory: {
                type: ComponentType.Thumbnail,
                media: { url: "https://example.com/avatar.png" },
              },
            },
            {
              type: ComponentType.ActionRow,
              components: [
                {
                  type: ComponentType.Button,
                  style: ButtonStyle.Link,
                  label: "Manage account",
                  url: "https://example.com/manage",
                  emoji: { name: "gear" },
                  disabled: true,
                },
              ],
            },
          ],
        },
      ],
    });
  });

  test("message accepts multiple top-level components", () => {
    const first = ui.container({}, "First");
    const second = ui.container({ spoiler: true }, "Second");

    expect(ui.message(first, second)).toEqual({
      flags: MessageFlags.IsComponentsV2,
      components: [first, second],
    });
  });
});

describe("ui.row", () => {
  const button = () => ui.link({ label: "Docs", url: "https://example.com/docs" });
  const select: APIStringSelectComponent = {
    type: ComponentType.StringSelect,
    custom_id: "choice",
    options: [{ label: "One", value: "one" }],
  };

  test("accepts up to five buttons or one select menu", () => {
    expect(ui.row(button(), button(), button(), button(), button()).components).toHaveLength(5);
    expect(ui.row(select)).toEqual({ type: ComponentType.ActionRow, components: [select] });
  });

  test("rejects empty and oversized rows", () => {
    expect(() => ui.row()).toThrow(RangeError);
    expect(() => ui.row(button(), button(), button(), button(), button(), button())).toThrow(
      RangeError,
    );
    expect(() => ui.row(select, select)).toThrow(RangeError);
  });

  test("rejects mixed and unsupported component types", () => {
    expect(() => ui.row(button(), select)).toThrow(TypeError);
    // SAFETY: this deliberately violates the input type to verify runtime validation at the public boundary.
    expect(() => ui.row({ type: ComponentType.TextDisplay, content: "No" } as never)).toThrow(
      TypeError,
    );
  });
});
