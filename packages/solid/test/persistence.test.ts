import { expect, test } from "bun:test";
import { parseSavedView } from "../src/persistence.js";

const record = {
  id: "a".repeat(32),
  definitionId: "counter",
  version: 1,
  state: { count: 3 },
  ownerId: "owner",
  shared: false,
  durable: true,
  target: { channelId: "channel", messageId: "message" },
  expiresAt: null,
  idleAt: null,
  revision: 0,
  pending: false,
};
test("parses saved records and reports the invalid field", () => {
  expect(parseSavedView(JSON.stringify(record))).toEqual(record);
  for (const invalid of [
    null,
    [],
    true,
    { ...record, version: 0 },
    { ...record, pending: "false" },
    { ...record, state: [] },
    { ...record, target: null },
    { ...record, ownerId: undefined },
  ]) {
    expect(() => parseSavedView(JSON.stringify(invalid))).toThrow();
  }
  expect(() => parseSavedView(JSON.stringify({ ...record, target: { channelId: 42 } }))).toThrow(
    "channelId",
  );
});
