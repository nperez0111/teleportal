// Base-62 fractional indexing (David Greenspan's variable-length integers).
// The head fixes the integer width: ... Y00, ..., Zz, a0, ..., az, b00, ...
const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const heads = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const minimumInteger = "A" + "0".repeat(26); // Reserved so every key has room to its left.
const maximumInteger = "z".repeat(27);

/** A position produced by a generator or checked with {@link isFractionalIndex}. */
export type FractionalIndex = string & { readonly _tag: "fractional-index" };

type Bound = string | null | undefined;

function integerLength(key: string): number {
  const head = heads.indexOf(key[0]);
  // Count one digit at Z/a, two at Y/b, up to 26 at A/z, plus the head.
  return 1 + (head < 26 ? 26 - head : head - 25);
}

/** Check a stored value before using it as a position. */
export function isFractionalIndex(value: unknown): value is FractionalIndex {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z][0-9A-Za-z]+$/.test(value) ||
    value === minimumInteger
  ) {
    return false;
  }
  const length = integerLength(value);
  // Fractional zeros at the end would leave gaps like ("a0", "a00") with no midpoint.
  return value.length === length || (value.length > length && !value.endsWith("0"));
}

function checkBounds(left: Bound, right: Bound): void {
  if (left != null && !isFractionalIndex(left))
    throw new TypeError("Invalid left fractional index");
  if (right != null && !isFractionalIndex(right))
    throw new TypeError("Invalid right fractional index");
  if (left != null && right != null && left >= right) {
    throw new RangeError("Left fractional index must be less than right fractional index");
  }
}

/** Carry or borrow one unit without converting a potentially 26-digit integer to a number. */
function step(integer: string, direction: 1 | -1): string | undefined {
  const fill = direction === 1 ? "0" : "z";
  for (let i = integer.length - 1; i > 0; i--) {
    const digit = digits[digits.indexOf(integer[i]) + direction];
    if (digit !== undefined) {
      return integer.slice(0, i) + digit + fill.repeat(integer.length - i - 1);
    }
  }
  const head = heads[heads.indexOf(integer[0]) + direction];
  return head && head + fill.repeat(integerLength(head) - 1);
}

/** Split the fractional part, treating missing lower digits as zero and null as 1. */
function midpoint(lower: string, upper: string | null): string {
  for (let i = 0; ; i++) {
    const low = digits.indexOf(lower[i] ?? "0");
    const high = upper === null ? digits.length : digits.indexOf(upper[i]);
    if (low === high) continue;
    if (high - low > 1) {
      return lower.slice(0, i).padEnd(i, "0") + digits[Math.round((low + high) / 2)];
    }
    // Adjacent digits: a proper prefix of the upper bound fits. Otherwise
    // keep the lower digit and split the rest with no upper constraint.
    if (upper !== null && i + 1 < upper.length) return upper.slice(0, i + 1);
    upper = null;
  }
}

function between(left: Bound, right: Bound): string {
  if (left == null) {
    if (right == null) return "a0";
    const integer = right.slice(0, integerLength(right));
    if (integer === minimumInteger) return integer + midpoint("", right.slice(integer.length));
    if (integer !== right) return integer;
    const previous = step(integer, -1)!;
    return previous === minimumInteger ? previous + midpoint("", null) : previous;
  }

  const integer = left.slice(0, integerLength(left));
  const fraction = left.slice(integer.length);
  if (right?.startsWith(integer)) {
    return integer + midpoint(fraction, right.slice(integer.length));
  }
  const next = step(integer, 1);
  if (next && (right == null || next < right)) return next;
  return integer + midpoint(fraction, null);
}

function clientSuffix(clientId?: number): string {
  if (clientId === undefined) return "";
  if (!Number.isSafeInteger(clientId) || clientId < 0) {
    throw new RangeError("clientId must be a non-negative safe integer");
  }
  // Uppercase delimiters cannot occur in a base-36 ID. The final digit must be nonzero.
  return `V${clientId.toString(36)}V`;
}

function insert(left: Bound, right: Bound, suffix: string): FractionalIndex {
  let key = between(left, right);
  // Extending a prefix of the right neighbor could pass it. Split again
  // until the key differs at an earlier digit, leaving room for any suffix.
  while (suffix && right?.startsWith(key)) key = between(left, key);
  return (key + suffix) as FractionalIndex;
}

/**
 * Generate a sortable string strictly between two keys. Use null or undefined
 * at an open end. Pass the writer's unique Y.Doc.clientID to distinguish
 * concurrent inserts into the same gap. Equal or reversed bounds throw.
 */
export function generateKeyBetween(left: Bound, right: Bound, clientId?: number): FractionalIndex {
  checkBounds(left, right);
  return insert(left, right, clientSuffix(clientId));
}

/**
 * Generate `count` strictly increasing keys. Use consecutive integers where
 * possible at open ends, then split the remaining gap in a balanced order.
 */
export function generateNKeysBetween(
  left: Bound,
  right: Bound,
  count: number,
  clientId?: number,
): FractionalIndex[] {
  checkBounds(left, right);
  if (!Number.isInteger(count) || count < 0 || count > 0xffff_ffff) {
    throw new RangeError("count must be a non-negative array length");
  }
  const suffix = clientSuffix(clientId);
  const keys: FractionalIndex[] = [];
  let start = 0;
  let end = count;
  if (right == null) {
    while (start < end && !left?.startsWith(maximumInteger)) {
      const key = insert(left, null, suffix);
      keys[start++] = key;
      left = key;
    }
  } else if (left == null) {
    while (start < end && !right.startsWith(minimumInteger)) {
      const key = insert(null, right, suffix);
      keys[--end] = key;
      right = key;
    }
  }

  // Even an open end needs balanced splits once only fractional space remains.
  function fill(lo: number, hi: number, a: Bound, b: Bound): void {
    if (lo >= hi) return;
    const mid = Math.floor((lo + hi) / 2);
    const key = insert(a, b, suffix);
    keys[mid] = key;
    fill(lo, mid, a, key);
    fill(mid + 1, hi, key, b);
  }
  fill(start, end, left, right);
  return keys;
}

type IndexedItem = { index: string; id: string };

/** Sort by fractional index, breaking ties by stable item ID in locale-independent order. */
export function compareIndexedItems(a: IndexedItem, b: IndexedItem): number {
  if (a.index !== b.index) return a.index < b.index ? -1 : 1;
  return a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
}
