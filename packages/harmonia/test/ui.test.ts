import { describe, expect, test } from "bun:test";
import {
  type APIStringSelectComponent,
  type InteractionReplyOptions,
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
  const avatar = "https://example.com/avatar.png";

  test("builds a message without option objects", () => {
    expect(
      ui.message(ui.container("### Ada", ui.divider(), "Pro")) satisfies InteractionReplyOptions,
    ).toEqual({
      flags: MessageFlags.IsComponentsV2,
      components: [
        {
          type: ComponentType.Container,
          components: [
            { type: ComponentType.TextDisplay, content: "### Ada" },
            { type: ComponentType.Separator, divider: true },
            { type: ComponentType.TextDisplay, content: "Pro" },
          ],
        },
      ],
    });
  });

  test("reads container options from the first argument", () => {
    expect(ui.container({ accentColor: "#5865f2", spoiler: true }, "Hi")).toEqual({
      type: ComponentType.Container,
      accent_color: 0x5865f2,
      spoiler: true,
      components: [{ type: ComponentType.TextDisplay, content: "Hi" }],
    });
    // SAFETY: this deliberately violates the input type to verify runtime validation.
    expect(() => ui.container("Hi", { spoiler: true } as never)).toThrow(TypeError);
    expect(() => ui.container()).toThrow(RangeError);
    expect(() => ui.container(...Array.from({ length: 11 }, () => "Hi"))).toThrow(RangeError);
  });

  test("turns top-level strings into text displays", () => {
    expect(ui.message("Hello", ui.divider({ spacing: "large", line: false })).components).toEqual([
      { type: ComponentType.TextDisplay, content: "Hello" },
      { type: ComponentType.Separator, divider: false, spacing: 2 },
    ]);
    expect(ui.text("Hello")).toEqual({ type: ComponentType.TextDisplay, content: "Hello" });
  });

  test("puts up to three texts beside a section accessory", () => {
    const link = ui.link({ label: "Profile", url: "https://example.com" });
    expect(ui.section("**Ada**", "Admin", ui.text("Since 2021"), link)).toEqual({
      type: ComponentType.Section,
      components: [
        { type: ComponentType.TextDisplay, content: "**Ada**" },
        { type: ComponentType.TextDisplay, content: "Admin" },
        { type: ComponentType.TextDisplay, content: "Since 2021" },
      ],
      accessory: link,
    });
    // SAFETY: four texts violate the input type to verify runtime validation.
    expect(() => ui.section(...(["a", "b", "c", "d", ui.thumbnail(avatar)] as never))).toThrow(
      RangeError,
    );
    // SAFETY: a missing accessory violates the input type to verify runtime validation.
    expect(() => ui.section("a", "b" as never)).toThrow(TypeError);
  });

  test("builds thumbnails, galleries and files", () => {
    expect(ui.thumbnail(avatar, { description: "Ada", spoiler: true })).toEqual({
      type: ComponentType.Thumbnail,
      media: { url: avatar },
      description: "Ada",
      spoiler: true,
    });
    expect(ui.gallery(avatar, ui.media(avatar, { description: "Ada" }))).toEqual({
      type: ComponentType.MediaGallery,
      items: [{ media: { url: avatar } }, { media: { url: avatar }, description: "Ada" }],
    });
    expect(ui.file("attachment://notes.txt")).toEqual({
      type: ComponentType.File,
      file: { url: "attachment://notes.txt" },
    });
    expect(() => ui.gallery()).toThrow(RangeError);
    expect(() => ui.media(avatar, { description: "x".repeat(1025) })).toThrow(RangeError);
    expect(() => ui.file(avatar)).toThrow(TypeError);
  });

  test("enforces Discord's message limits", () => {
    expect(() => ui.message()).toThrow(RangeError);
    expect(() => ui.text("")).toThrow(RangeError);
    expect(() => ui.message("x".repeat(3000), "x".repeat(1001))).toThrow("4,000 characters");
    const rows = Array.from({ length: 41 }, () => ui.divider());
    expect(() => ui.message(...rows)).toThrow("40 components");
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
