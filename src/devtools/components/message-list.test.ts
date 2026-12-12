import { expect, test } from "bun:test";
import type { DevtoolsMessage } from "../types";
import type { RpcGroup } from "../utils/rpc-tracker";
import { displayRows, type RowModel } from "./message-list";

test("held rows retain evicted entries and positions while refreshing call details", () => {
  const request = { id: "req" } as DevtoolsMessage;
  const response = { id: "reply" } as DevtoolsMessage;
  const group = (members: DevtoolsMessage[]): RowModel => ({
    kind: "group",
    key: "g:req",
    group: { key: "req", members } as RpcGroup,
  });
  const old: RowModel = { kind: "message", key: "m:old", msg: { id: "old" } as DevtoolsMessage };
  const fresh: RowModel = { kind: "message", key: "m:new", msg: { id: "new" } as DevtoolsMessage };
  const expanded = new Set(["req"]);
  const initial = displayRows([group([request]), old], [], expanded);
  const call = group([request, response]);
  const current = [fresh, call];
  const held = displayRows(current, initial.rows, expanded);
  expect(held.rows.map((row) => row.key)).toEqual(["g:req", "m:req", "m:old"]);
  expect(held.rows[0]).toBe(call);
  expect(held.pending).toBe(2);
  const collapsed = displayRows(current, held.rows, new Set(), "req");
  expect(collapsed.rows).toEqual([call, old]);
  const reopened = displayRows(current, collapsed.rows, expanded, "req");
  expect(reopened.rows.map((row) => row.key)).toEqual(["g:req", "m:req", "m:reply", "m:old"]);
  expect(reopened.pending).toBe(1);
  expect(displayRows(current, [], expanded).rows.map((row) => row.key)).toEqual([
    "m:new",
    "g:req",
    "m:req",
    "m:reply",
  ]);
});
