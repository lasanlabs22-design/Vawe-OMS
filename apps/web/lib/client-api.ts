import type { ApiError } from "@vawe/shared";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiError,
  ) {
    super(body.error);
  }
}

/**
 * A one-time ticket (a random UUID) for one save, sent as ?ticket=. Sending the same save again after
 * a dropped connection then can't create a second entry. Not crypto.randomUUID: that only exists on
 * https and localhost, and staff may test on the office network over plain http.
 */
export function newTicket(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Calls the API from the browser (through this site's /api proxy). Throws ApiFailure on errors. */
export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, options?: { keepalive?: boolean }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      ...options,
    });
  } catch {
    throw new ApiFailure(0, { error: "No connection. Check your internet and try again." });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiFailure(res.status, { error: "Something went wrong", ...(data as Partial<ApiError>) } as ApiError);
  return data as T;
}
