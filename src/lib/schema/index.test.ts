import { expect, expectTypeOf, test } from "bun:test";
import * as Y from "@y/y";
import { $delta } from "lib0/delta";
import * as s from "lib0/schema";
import type { RpcServerContext } from "teleportal/protocol";
import { createHandlers, defineMethod, defineProtocol, ok } from "teleportal/rpc";
import { fromStandard, toStandard, type StandardSchemaV1 } from "teleportal/schema";

test("toStandard preserves inferred request types and validates before RPC dispatch", async () => {
  const metadata = toStandard(s.$object({ title: s.$string, published: s.$boolean }));
  const title = defineMethod("title", { request: metadata, response: toStandard(s.$string) });
  const registry = createHandlers(
    defineProtocol("notes", { title }),
    {},
    {
      title: () => async (note) => ok(note.title.toUpperCase()),
    },
  );
  const context = {} as RpcServerContext;
  const invalid = await registry.title.handler({ title: 42, published: false }, context);
  expect(invalid.response).toMatchObject({ type: "error", statusCode: 400 });
  const valid = await registry.title.handler({ title: "Hi", published: false }, context);
  expect(valid.response).toBe("HI");
});

test("fromStandard preserves attribute types and checks refinements in deltas", () => {
  const title = fromStandard<string, string>({
    "~standard": {
      vendor: "test",
      version: 1,
      validate: (value) =>
        typeof value === "string" && value.length > 0
          ? { value }
          : { issues: [{ message: "Expected a nonempty string" }] },
    },
  });
  const config = { attrs: { title } };
  const identity = Y.$node(config);
  const content = $delta(config);
  const doc = new Y.Doc();
  const note: unknown = doc.get("note");
  if (!identity.check(note)) throw new Error("Expected a node");
  expectTypeOf(note.getAttr("title")).toEqualTypeOf<string | undefined>();
  note.setAttr("title", "Hi");
  expect(content.check(note.toDelta())).toBe(true);
  note.setAttr("title", "");
  expect(content.check(note.toDelta())).toBe(false);
  doc.destroy();
});

test("round trips preserve object identity and report the configured message", async () => {
  const input = { id: 1 };
  const schema = toStandard(
    s.$custom((value) => value === input),
    "Expected original",
  );
  expect(fromStandard(schema).check(input)).toBe(true);
  expect(await schema["~standard"].validate({ ...input })).toEqual({
    issues: [{ message: "Expected original" }],
  });
});

test("fromStandard rejects async checks", () => {
  const asyncSchema: StandardSchemaV1<string> = {
    "~standard": {
      vendor: "test",
      version: 1,
      validate: async () => ({ value: "ok" }),
    },
  };
  expect(() => fromStandard(asyncSchema).check("ok")).toThrow("synchronous validation");
});

function checkTypes(
  numeric: StandardSchemaV1<string, number>,
  narrowed: StandardSchemaV1<string, "fixed">,
) {
  // @ts-expect-error string input, numeric output
  fromStandard(numeric);
  // @ts-expect-error narrowing the output also changes its type
  fromStandard(narrowed);
}
void checkTypes;
