import * as Y from "@y/y";
import type { EncodedContentMap } from "../../storage/types";
export type EncodedContentIds = Uint8Array & { _tag: "content-ids" };
const empty = encodeContentIds(Y.createContentIds());
export function getEmptyEncodedContentIds(): EncodedContentIds {
  return empty;
}
export function encodeContentIds(ids: Y.ContentIds): EncodedContentIds {
  return Y.encodeContentIds(ids) as EncodedContentIds;
}
export function encodeContentMap(map: Y.ContentMap): EncodedContentMap {
  return Y.encodeContentMap(map) as EncodedContentMap;
}
export { decodeContentIds, decodeContentMap } from "@y/y";
