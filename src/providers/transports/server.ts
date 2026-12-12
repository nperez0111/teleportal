import type { Message, RawReceivedMessage, ServerContext, Transport } from "teleportal";
import type { Server } from "teleportal/server";
import { createChannel } from "../../lib/iter";
import type { ConnectionTransport, TransportConnectContext } from "./types";

export interface ServerTransportOptions {
  /**
   * The client id to register with the server. Defaults to the
   * `clientId` from the supplied {@link ServerTransportOptions.context}.
   */
  id?: string;
  /**
   * The authenticated {@link ServerContext} to attach to every message the
   * client sends — the same role the websocket server plays in production,
   * where the transport layer stamps the authenticated identity onto inbound
   * messages before they reach the session.
   */
  context: ServerContext;
}

/**
 * An in-process {@link ConnectionTransport} backed directly by a {@link Server}.
 *
 * This is the loopback equivalent of {@link websocketTransport}/{@link httpTransport}:
 * instead of talking to a remote server over a socket, it bridges the client
 * straight into `server.createClient(...)` in the same process. Messages flow
 * through the server's real rate-limited and validated transport chain, so a
 * `Provider` built on this transport behaves exactly as it would over the wire.
 *
 * Use it to run a full-featured `Provider` server-side (see `teleportal/agent`),
 * or to wire two servers together in tests without a network.
 */
export function serverTransport(
  server: Server<ServerContext>,
  options: ServerTransportOptions,
): ConnectionTransport {
  const clientId = options.id ?? options.context.clientId;

  type Link = {
    channel: ReturnType<typeof createChannel<Message<ServerContext>>>;
    client?: ReturnType<typeof server.createClient>;
  };
  let active: Link | undefined;

  function disconnect() {
    const link = active;
    if (!link) return;
    active = undefined;
    link.channel.close();
    if (link.client) server.disconnectClient(link.client);
  }

  return {
    name: "server",
    timeout: 1000,

    async connect(ctx: TransportConnectContext) {
      disconnect();
      const link: Link = { channel: createChannel<Message<ServerContext>>() };
      active = link;
      const transport: Transport<ServerContext> = {
        source: link.channel,
        write: async (message) => {
          if (active === link) ctx.onMessage(message as unknown as RawReceivedMessage);
        },
        close: () => link.channel.close(),
      };
      try {
        link.client = server.createClient({
          transport,
          id: clientId,
          onDisconnect(reason) {
            if (active !== link) return;
            active = undefined;
            ctx.onClose(undefined, {
              permanent: reason === "server-shutdown" || reason === "replaced",
            });
          },
        });
      } catch (error) {
        // Closing the channel also ends a consume loop started by a partial registration.
        if (active === link) active = undefined;
        link.channel.close();
        throw error;
      }
    },

    // Client → server: stamp the authenticated context (a client can never
    // spoof its identity) and enqueue for the server's consume loop.
    //
    // `Message` is a class carrying lazy, cached wire encoding in private
    // fields (`#encoded`/`#id`), so it cannot be structurally cloned — a spread
    // strips the prototype and `Object.create` leaves the private slots
    // uninitialised. Instead we stamp `.context` in place. This is safe because
    // the context is NOT part of the wire encoding (`.encoded`/`.id` are
    // independent of it — see `encodeMessage`), so the connection's in-flight
    // tracking keyed by `.id` is unaffected. It also mirrors the production
    // websocket path, where the server authoritatively attaches the
    // authenticated identity to each inbound message.
    async send(message: Message) {
      if (!active) {
        throw new Error("Server transport not connected");
      }
      Object.assign(message.context, options.context);
      active.channel.send(message as Message<ServerContext>);
    },

    async close() {
      disconnect();
    },
  };
}
