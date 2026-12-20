import { createDatabase } from "db0";
import bunSqlite from "db0/connectors/bun-sqlite";
import { createStorage } from "unstorage";
// @ts-ignore - unstorage driver types can't be resolved via exports but work at runtime
import dbDriver from "unstorage/drivers/db0";
import { importEncryptionKey } from "teleportal/encryption-key";
import { createEncryptedDriver } from "teleportal/storage";
import homepage from "../src/index.html";
import "../build-workers";

export const routes = { "/": homepage };
export const storage = createStorage({
  driver: createEncryptedDriver(
    dbDriver({ database: createDatabase(bunSqlite({ name: "yjs.db" })), tableName: "yjs" }),
    importEncryptionKey("s1RZEGnuBelCbov-WC6dvddacpT1pzGmhmeVHKr-1Zg"),
  ),
});
