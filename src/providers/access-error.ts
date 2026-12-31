/** A confirmed HTTP denial, never inferred from an opaque network error. */
export class ConnectionAccessError extends Error {
  override name = "ConnectionAccessError";
  constructor(readonly status: 401 | 403) {
    super(status === 401 ? "Authentication required (HTTP 401)" : "Access denied (HTTP 403)");
  }
}
