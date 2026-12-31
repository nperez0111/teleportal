import { describe, expect, expectTypeOf, it } from "bun:test";
import * as prng from "lib0/prng";
import {
  compareIndexedItems,
  type FractionalIndex,
  generateKeyBetween,
  generateNKeysBetween,
  isFractionalIndex,
} from "teleportal/fractional-indexing";

const minimum = "A" + "0".repeat(26);
const maximumInteger = "z".repeat(27);

function expectBetween(
  left: string | null | undefined,
  right: string | null | undefined,
  keys: string[],
) {
  for (const key of keys) {
    expect(isFractionalIndex(key)).toBe(true);
    if (left != null) expect(left < key).toBe(true);
    if (right != null) expect(key < right).toBe(true);
    left = key;
  }
}

describe("generateKeyBetween", () => {
  it("uses compact base-62 positions for inserts, prepends and appends", () => {
    const first = generateKeyBetween(null, null);
    const last = generateKeyBetween(first, undefined);
    const middle = generateKeyBetween(first, last);
    expect<string[]>([generateKeyBetween(undefined, first), first, middle, last]).toEqual([
      "Zz",
      "a0",
      "a0V",
      "a1",
    ]);
    expect(generateKeyBetween(undefined, undefined)).toBe(first);
    expect<string>(generateKeyBetween(first, middle)).toBe("a0G");
    expect<string>(generateKeyBetween(middle, last)).toBe("a0l");
    expect<string>(generateKeyBetween("a0", "a1V")).toBe("a1");
    expect<string>(generateKeyBetween(null, "a0V")).toBe("a0");
    expect<string>(generateKeyBetween("Zz", "a1")).toBe("a0");
    expect<string>(generateKeyBetween("Zz", "a0")).toBe("ZzV");
    expect<string>(generateKeyBetween("b125", "b129")).toBe("b127");
  });

  it("carries and borrows across every change of integer width", () => {
    const heads = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    for (let i = 1; i < heads.length; i++) {
      const before = heads[i - 1] + "z".repeat(i <= 26 ? 27 - i : i - 26);
      const after = heads[i] + "0".repeat(i < 26 ? 26 - i : i - 25);
      expect<string>(generateKeyBetween(before, null)).toBe(after);
      expect<string>(generateKeyBetween(null, after)).toBe(before);
      expectBetween(before, after, [generateKeyBetween(before, after)]);
    }
    expect<string>(generateKeyBetween("b0z", null)).toBe("b10");
    expect<string>(generateKeyBetween(null, "b10")).toBe("b0z");
    expect<string>(generateKeyBetween("a9", null)).toBe("aA");
    expect<string>(generateKeyBetween("aZ", null)).toBe("aa");
  });

  it("keeps space below the smallest usable integer and above the largest", () => {
    const first = "A" + "0".repeat(25) + "1";
    const below = generateKeyBetween(null, first);
    expectBetween(null, first, [generateKeyBetween(null, below), below]);
    expect<string>(generateKeyBetween(null, minimum + "1")).toBe(minimum + "0V");
    const above = generateKeyBetween(maximumInteger, null);
    expectBetween(maximumInteger, null, [above, generateKeyBetween(above, null)]);
  });

  it("can narrow either side of one gap for thousands of consecutive inserts", () => {
    let left = "a0";
    let right = "a1";
    for (let i = 0; i < 2_000; i++) {
      const next = generateKeyBetween(left, "a1");
      const previous = generateKeyBetween("a0", right);
      expectBetween(left, "a1", [next]);
      expectBetween("a0", right, [previous]);
      left = next;
      right = previous;
    }
  });

  it("handles long shared prefixes, implicit zeros and runs of z without recursion", () => {
    const prefix = "a0" + "x".repeat(32_768);
    expect<string>(generateKeyBetween(prefix + "1", prefix + "3")).toBe(prefix + "2");
    const zeros = "0".repeat(32_768);
    expect<string>(generateKeyBetween("a0", "a0" + zeros + "1")).toBe("a0" + zeros + "0V");
    const high = "a0" + "z".repeat(32_768);
    expect<string>(generateKeyBetween(high, "a1")).toBe(high + "V");
  });
});

describe("validation", () => {
  it("narrows validated strings without ruling out invalid strings in the other branch", () => {
    const values: string[] = ["a0", "a00"];
    for (const value of values) {
      if (isFractionalIndex(value)) {
        expectTypeOf(value).toEqualTypeOf<FractionalIndex>();
        expect<string>(value).toBe("a0");
      } else {
        expectTypeOf(value).toEqualTypeOf<string>();
        expect(value).toBe("a00");
      }
    }
    expectTypeOf(generateKeyBetween(null, null)).toEqualTypeOf<FractionalIndex>();
    expectTypeOf(generateNKeysBetween(null, null, 2)).toEqualTypeOf<FractionalIndex[]>();
  });

  it("distinguishes integer zeros from redundant fractional zeros", () => {
    for (const value of ["a0", "b00", "Z0", "a00V", minimum + "V", maximumInteger]) {
      expect(isFractionalIndex(value)).toBe(true);
    }
    for (const value of [null, undefined, 0, true, {}, ["a0"]]) {
      expect(isFractionalIndex(value)).toBe(false);
    }
  });

  it("rejects malformed or noncanonical keys on either side", () => {
    for (const bad of [
      "",
      "a",
      "1a",
      "b0",
      "Y1",
      "a00",
      "a0V0",
      "Zz0",
      "a!",
      "a0-",
      "b-0",
      "a0\n",
      "aé",
      minimum,
    ]) {
      expect(isFractionalIndex(bad)).toBe(false);
      expect(() => generateKeyBetween(null, bad)).toThrow(TypeError);
      expect(() => generateKeyBetween(bad, null)).toThrow(TypeError);
      expect(() => generateNKeysBetween(bad, null, 0)).toThrow(TypeError);
    }
  });

  it("requires strictly increasing bounds, even for an empty batch", () => {
    for (const left of ["a0", "a0V", "a1"]) {
      expect(() => generateKeyBetween(left, "a0")).toThrow(RangeError);
      expect(() => generateNKeysBetween(left, "a0", 0)).toThrow(RangeError);
    }
  });

  it("rejects invalid counts and client IDs", () => {
    for (const bad of [-1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => generateKeyBetween(null, null, bad)).toThrow(RangeError);
      expect(() => generateNKeysBetween(null, null, 1, bad)).toThrow(RangeError);
      expect(() => generateNKeysBetween(null, null, bad)).toThrow(RangeError);
    }
    expect(() => generateNKeysBetween(null, null, 2 ** 32)).toThrow(RangeError);
  });
});

describe("generateNKeysBetween", () => {
  it("generates an ordered run at either end or within an existing gap", () => {
    expect(generateNKeysBetween(null, null, 0)).toEqual([]);
    expect<string[]>(generateNKeysBetween(undefined, null, 3)).toEqual(["a0", "a1", "a2"]);
    expect<string[]>(generateNKeysBetween(null, "a0", 3)).toEqual(["Zx", "Zy", "Zz"]);
    expect<string[]>(generateNKeysBetween("ay", null, 3)).toEqual(["az", "b00", "b01"]);
    expect<string[]>(generateNKeysBetween("a0", "a1", 2)).toEqual(["a0G", "a0V"]);
    expect<string[]>(generateNKeysBetween("a0", "a1", 3)).toEqual(["a0G", "a0V", "a0l"]);
    expect(generateNKeysBetween("a0", "a1", 1, 42)).toEqual([generateKeyBetween("a0", "a1", 42)]);
  });

  it("keeps large batches short on both ends and inside a narrow gap", () => {
    for (const [left, right] of [
      [null, "a0"],
      ["a0", null],
      ["a0", "a1"],
    ] as const) {
      const keys = generateNKeysBetween(left, right, 10_000);
      expect(keys).toHaveLength(10_000);
      expectBetween(left, right, keys);
      expect(keys.every((key) => key.length <= 5)).toBe(true);
    }
  });

  it("balances open-ended batches when the integer range runs out", () => {
    for (const [left, right] of [
      [null, minimum + "V"],
      [null, minimum.slice(0, -1) + "2"],
      [maximumInteger, null],
      [maximumInteger.slice(0, -1) + "y", null],
    ] as const) {
      for (const clientId of [undefined, 1]) {
        const keys = generateNKeysBetween(left, right, 1_024, clientId);
        expect(keys).toHaveLength(1_024);
        expectBetween(left, right, keys);
        // A 27-character integer prefix plus room for fractional digits and a client ID.
        expect(keys.every((key) => key.length <= 40)).toBe(true);
      }
    }
  });
});

describe("concurrent ordering", () => {
  it("keeps distinct client keys inside the gap, including when a shorter key prefixes the upper bound", () => {
    for (const [left, right] of [
      [null, null],
      [null, "a0V"],
      ["a0", null],
      ["a0", "a1"],
      ["a0", "a11"],
      ["a0", "a011"],
      [null, minimum + "1"],
      [maximumInteger, null],
    ] as const) {
      const ids = [0, 1, 35, 36, 1_000_000, Number.MAX_SAFE_INTEGER];
      const keys = ids.map((id) => generateKeyBetween(left, right, id));
      expect(keys).toEqual(ids.map((id) => generateKeyBetween(left, right, id)));
      expectBetween(left, right, keys.sort());
      for (let i = 1; i < keys.length; i++) {
        expectBetween(keys[i - 1], keys[i], [generateKeyBetween(keys[i - 1], keys[i], 1)]);
      }
    }
  });

  it("produces disjoint, ordered batches for concurrent writers", () => {
    for (const [left, right] of [
      [null, "a0V"],
      ["a0", null],
      ["a0", "a001"],
    ] as const) {
      const a = generateNKeysBetween(left, right, 100, 1);
      const b = generateNKeysBetween(left, right, 100, 36);
      expectBetween(left, right, a);
      expectBetween(left, right, b);
      expectBetween(left, right, [...a, ...b].sort());
    }
  });

  it("sorts by code unit, breaking exact ties by stable item ID on every replica", () => {
    const items = [
      { id: "z", index: "aZ" },
      { id: "A", index: "aa" },
      { id: "Z", index: "aa" },
      { id: "a", index: "aa" },
    ];
    expect(compareIndexedItems(items[0], { ...items[0] })).toBe(0);
    expect([...items].reverse().sort(compareIndexedItems)).toEqual(items);
    expect([...items].sort(compareIndexedItems)).toEqual(items);
  });
});

it("preserves order during seeded random inserts, moves, removals and batches", () => {
  for (const seed of [1, 42, 1337]) {
    const rng = prng.create(seed);
    const keys: string[] = [];
    for (let step = 0; step < 2_000; step++) {
      const op = prng.uint32(rng, 0, 5);
      if (keys.length && op < 2) {
        keys.splice(prng.uint32(rng, 0, keys.length - 1), 1);
        if (op === 0) continue;
      }
      const at = prng.uint32(rng, 0, keys.length);
      const left = keys[at - 1];
      const right = keys[at];
      const id = step % 2 === 0 ? undefined : prng.uint32(rng, 0, 100);
      const count = op === 5 ? prng.uint32(rng, 2, 8) : 1;
      const inserted =
        count === 1
          ? [generateKeyBetween(left, right, id)]
          : generateNKeysBetween(left, right, count, id);
      expect(inserted).toHaveLength(count);
      expectBetween(left, right, inserted);
      keys.splice(at, 0, ...inserted);
    }
    expectBetween(null, null, keys);
  }
});
