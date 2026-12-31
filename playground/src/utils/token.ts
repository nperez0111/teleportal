import { ConnectionAccessError } from "teleportal/providers";

export async function fetchToken(userId: string): Promise<string> {
  const res = await fetch("/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  if (res.status === 401 || res.status === 403) throw new ConnectionAccessError(res.status);
  if (!res.ok) throw new Error(`Token request failed: HTTP ${res.status}`);
  const { token } = await res.json();
  if (typeof token !== "string" || !token) throw new Error("Missing playground token");
  return token;
}

// Each worker connection belongs to a particular playground identity. Use
// that identity even if a different tab has since changed the local profile.
export async function refreshToken(token: string): Promise<string> {
  const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
  const { userId } = JSON.parse(new TextDecoder().decode(bytes));
  if (typeof userId !== "string") throw new Error("Missing playground identity");
  return fetchToken(userId);
}
