import type { ServerContext } from "teleportal";
import type { Session } from "teleportal/server";
import { createHandlers, ok, err, type RpcHandlerRegistry } from "teleportal/rpc";
import { RpcMessage } from "teleportal/protocol";
import type { KeyRegistryStorage } from "./storage";
import { keyRegistryProtocol } from "./methods";

type KeyRegistryDeps = {
  storage: KeyRegistryStorage;
};

export function getKeyRegistryRpcHandlers(storage: KeyRegistryStorage): RpcHandlerRegistry {
  const deps: KeyRegistryDeps = { storage };

  return createHandlers(keyRegistryProtocol, deps, {
    get:
      ({ storage }) =>
      async (_payload, context) => {
        const userId = context.userId as string | undefined;
        if (!userId) {
          return err(401, "userId required in message context");
        }
        const record = await storage.get(context.documentId, userId);
        if (!record) {
          return err(404, "No wrapped key found for this user");
        }
        return ok({
          wrappedKey: record.wrappedKey,
          generation: record.generation,
        });
      },

    set:
      ({ storage }) =>
      async (payload, context) => {
        const generation = await storage.set(context.documentId, payload.entries);
        return ok({ generation });
      },

    revoke:
      ({ storage }) =>
      async (payload, context) => {
        const generation = await storage.revoke(context.documentId, payload.userIds);
        return ok({ generation });
      },

    meta:
      ({ storage }) =>
      async (_payload, context) => {
        const meta = await storage.getMeta(context.documentId);
        return ok({ generation: meta.generation, userIds: meta.userIds });
      },

    rotate:
      ({ storage }) =>
      async (payload, context) => {
        let generation: number;
        try {
          generation = await storage.rotate(
            context.documentId,
            payload.entries,
            payload.expectedGeneration,
          );
        } catch (e: any) {
          if (e.message?.includes("conflict")) {
            return err(409, e.message);
          }
          throw e;
        }

        await broadcastKeysRotated(context.session, generation, context.clientId);
        return ok({ generation });
      },
  });
}

/** Notify connected clients on this node without opening a session for an inactive document. */
export async function broadcastKeysRotated<Context extends ServerContext>(
  session: Session<Context> | undefined,
  generation: number,
  excludeClientId?: string,
): Promise<void> {
  if (!session) return;
  // Providers filter notifications by the local name, even in a namespaced room.
  const notification = new RpcMessage<Context>(
    session.documentId,
    { type: "success", payload: { generation } },
    "keysRotated",
    "request",
    undefined,
  );
  await session.broadcast(notification, excludeClientId);
}
