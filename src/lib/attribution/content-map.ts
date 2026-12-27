import * as Y from "@y/y";
export {
  createContentAttribute,
  type ContentMap,
  createContentMap,
  createContentMapFromContentIds,
  mergeContentMaps,
  filterContentMap,
  excludeContentMap,
  intersectContentMap,
  createContentIdsFromContentMap,
} from "@y/y";
export type ContentAttribute<V = unknown> = Y.ContentAttribute<V>;
export const ContentAttribute = Y.ContentAttribute;
export type IdMap<V = unknown> = Y.IdMap<V>;
export const IdMap = Y.IdMap;
export function attrsToRecord(attrs: ContentAttribute[]): Record<string, unknown> {
  return Object.fromEntries(attrs.map((a) => [a.name, a.val]).reverse());
}
export function recordToAttrs(record: Record<string, unknown>): ContentAttribute[] {
  return Object.entries(record).map(([name, val]) => Y.createContentAttribute(name, val));
}
