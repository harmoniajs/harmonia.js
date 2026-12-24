import { expect, test } from "bun:test";
import { readRecord, validateState } from "../src/record.js";
import { z } from "zod";

const record = {
  definition: "counter",
  version: 1,
  state: { count: 3 },
  owner: "owner",
  target: { channelId: "channel", messageId: "message" },
  layout: "a".repeat(64),
  expiresAt: Date.now() + 60000,
  idleAt: null,
  changedAt: 0,
  revision: 0,
};
test("reads saved records and treats malformed ones as missing", () => {
  expect(readRecord(JSON.stringify(record))).toEqual(record);
  expect(readRecord(JSON.stringify({ ...record, target: null }))?.target).toBeNull();
  expect(readRecord(JSON.stringify({ ...record, expiresAt: null }))?.expiresAt).toBeNull();
  expect(readRecord(JSON.stringify({ ...record, changedAt: undefined }))).toEqual(record);
  for (const invalid of [
    null,
    [],
    true,
    { ...record, version: 0 },
    { ...record, state: [] },
    { ...record, target: { channelId: "channel", messageId: null } },
    { ...record, owner: undefined },
    { ...record, target: undefined },
    { ...record, layout: {} },
    { ...record, revision: -1 },
    { ...record, expiresAt: "never" },
  ]) {
    expect(readRecord(JSON.stringify(invalid))).toBeUndefined();
  }
  expect(readRecord("not JSON")).toBeUndefined();
});

test("schema validation allows reordered keys and rejects transformed or lossy state", async () => {
  const data = { count: 1, title: "Counter" };
  const schema = z.object({ title: z.string(), count: z.number() });
  expect(await validateState(schema, data)).toEqual(data);
  const optional = z.object({ note: z.string().optional() });
  expect(await validateState(optional, { note: undefined })).toEqual({});
  const transformed = schema.transform((state) => ({ ...state, count: 2 }));
  await expect(validateState(transformed, data)).rejects.toThrow("without changes");
  await expect(validateState(schema, { ...data, count: NaN })).rejects.toThrow("expected number");
});
