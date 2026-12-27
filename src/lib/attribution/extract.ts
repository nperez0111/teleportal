import type { VersionedUpdate } from "teleportal";
import * as Y from "@y/y";
export function createContentIdsFromUpdate(update: VersionedUpdate): Y.ContentIds {
  return update.version === 1
    ? Y.createContentIdsFromUpdate(update.data)
    : Y.createContentIdsFromUpdateV2(update.data);
}
