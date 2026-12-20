import { EventSource } from "eventsource";
import { httpTransport, Provider } from "teleportal/providers";
import { createTokenManager, DocumentAccessBuilder } from "teleportal/token";

const token = await createTokenManager({
  secret: "your-secret-key-here", // In production, use a strong secret
  expiresIn: 3600, // 1 hour
  issuer: "my-collaborative-app",
}).createToken("nick", "docs", new DocumentAccessBuilder().admin("*").build());

const provider = await Provider.create({
  url: `http://localhost:${Bun.env.PORT ?? 3000}`,
  token: { token },
  document: "test-load",
  encryptionKey: false, // The HTTP playground stores test-load unencrypted.
  transports: [httpTransport({ EventSource })],
});

await provider.synced;
const text = provider.doc.getText("test");
text.observe(() => console.log(text.toString()));
text.insert(0, "abc");
await provider.flush();
