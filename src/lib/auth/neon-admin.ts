/**
 * Neon Auth Admin plugin (`admin.createUser` / `admin.listUsers`) requires an
 * authenticated Neon Auth session whose user has the Neon Console "admin" role
 * (not app Role.ADMIN). Neon docs: Admin ops need HTTP-only session cookies;
 * there is no Better Auth API-key path for these calls in Managed Neon Auth.
 *
 * We do NOT use the shared Next.js `auth` cookie jar (`cookies()` from
 * next/headers) for this elevation. That jar is per-request, but:
 *   1. SDK `getCookies()` reads the *incoming* Cookie header, not cookies
 *      written mid-request via `cookies().set()` — so signIn→createUser in one
 *      request is unreliable through `auth.admin.*`.
 *   2. Using `auth.signIn` / `auth.signOut` would Set-Cookie on the caller's
 *      response (e.g. wipe the Admin's session during invite-create).
 *   3. Concurrent invite-accepts sharing one service account could race if
 *      sessions were tied to a single jar.
 *
 * Fix: each admin op uses an isolated in-memory cookie jar + direct fetch to
 * NEON_AUTH_BASE_URL, then always signOut that jar in try/finally. Ops are
 * also serialized with a process-local mutex (Phase 1 latency tradeoff; safer
 * than concurrent service-account signIn/signOut races).
 */

const NEON_AUTH_PROXY_HEADER = "x-neon-auth-proxy";

type CookieJar = Map<string, string>;

function getNeonAdminCredentials():
  | { email: string; password: string }
  | { error: string } {
  const email = process.env.NEON_AUTH_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.NEON_AUTH_ADMIN_PASSWORD;
  if (!email || !password) {
    return {
      error:
        "Server missing NEON_AUTH_ADMIN_EMAIL / NEON_AUTH_ADMIN_PASSWORD. Bootstrap a Neon Auth admin (Console → Auth → Users → Make admin) and set these env vars.",
    };
  }
  return { email, password };
}

function getNeonAuthBaseUrl(): string | { error: string } {
  const base = process.env.NEON_AUTH_BASE_URL?.trim();
  if (!base) {
    return {
      error:
        "Server missing NEON_AUTH_BASE_URL. Copy Auth URL from Neon Console → Auth → Configuration.",
    };
  }
  return base.replace(/\/$/, "");
}

function getOrigin(): string {
  return (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

/** Apply Set-Cookie headers into an in-memory jar (server-to-server only). */
export function applySetCookieHeaders(
  jar: CookieJar,
  setCookieHeaders: string[],
): void {
  for (const header of setCookieHeaders) {
    const first = header.split(";")[0]?.trim();
    if (!first) continue;
    const eq = first.indexOf("=");
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    const expired =
      /;\s*Max-Age=0\b/i.test(header) ||
      /;\s*Expires=[^;]*1970/i.test(header);
    if (expired || value === "" || value.toLowerCase() === "deleted") {
      jar.delete(name);
    } else {
      jar.set(name, decodeURIComponent(value));
    }
  }
}

export function cookieHeaderFromJar(jar: CookieJar): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

type NeonFetchResult = {
  ok: boolean;
  status: number;
  data: unknown;
  errorMessage?: string;
  errorCode?: string;
};

async function neonAuthFetch(
  baseUrl: string,
  path: string,
  jar: CookieJar,
  init: { method: "GET" | "POST"; body?: Record<string, unknown>; query?: Record<string, string | number | undefined> },
): Promise<NeonFetchResult> {
  const url = new URL(`${baseUrl}/${path.replace(/^\//, "")}`);
  if (init.query) {
    for (const [key, value] of Object.entries(init.query)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers: Record<string, string> = {
    Cookie: cookieHeaderFromJar(jar),
    Origin: getOrigin(),
    [NEON_AUTH_PROXY_HEADER]: "nextjs",
  };

  let body: string | undefined;
  if (init.method === "POST") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body ?? {});
  }

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: init.method,
      headers,
      body,
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      data: null,
      errorMessage:
        err instanceof Error ? err.message : "Neon Auth upstream fetch failed",
    };
  }

  applySetCookieHeaders(jar, response.headers.getSetCookie?.() ?? []);

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      (data && typeof data === "object" && "message" in data
        ? String((data as { message?: unknown }).message ?? "")
        : "") || response.statusText;
    const code =
      data && typeof data === "object" && "code" in data
        ? String((data as { code?: unknown }).code ?? "")
        : undefined;
    return {
      ok: false,
      status: response.status,
      data,
      errorMessage: message,
      errorCode: code,
    };
  }

  return { ok: true, status: response.status, data };
}

/** Process-local queue: one Neon admin critical section at a time. */
let adminMutexTail: Promise<void> = Promise.resolve();

export async function withNeonAdminMutex<T>(fn: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const previous = adminMutexTail;
  adminMutexTail = previous.then(() => gate);
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

type NeonAdminApi = {
  createUser: (input: {
    email: string;
    name: string;
    password: string;
    role?: string;
  }) => Promise<NeonFetchResult>;
  listUsers: (query: {
    searchValue?: string;
    searchField?: string;
    searchOperator?: string;
    filterField?: string;
    filterValue?: string;
    filterOperator?: string;
    limit?: number;
  }) => Promise<NeonFetchResult>;
  removeUser: (input: { userId: string }) => Promise<NeonFetchResult>;
  setRole: (input: {
    userId: string;
    role: string | string[];
  }) => Promise<NeonFetchResult>;
  setUserPassword: (input: {
    userId: string;
    newPassword: string;
  }) => Promise<NeonFetchResult>;
};

/**
 * Sign in service account → run fn with that jar → always signOut (try/finally).
 * Never touches Next.js request cookies.
 */
export async function withNeonAuthAdminIsolated<T>(
  fn: (api: NeonAdminApi) => Promise<T>,
): Promise<T | { error: string }> {
  const creds = getNeonAdminCredentials();
  if ("error" in creds) return creds;
  const baseUrl = getNeonAuthBaseUrl();
  if (typeof baseUrl !== "string") return baseUrl;

  return withNeonAdminMutex(async () => {
    const jar: CookieJar = new Map();

    const signIn = await neonAuthFetch(baseUrl, "sign-in/email", jar, {
      method: "POST",
      body: { email: creds.email, password: creds.password },
    });
    if (!signIn.ok) {
      return {
        error:
          signIn.errorMessage ||
          "Could not authenticate Neon Auth admin service account.",
      };
    }

    const api: NeonAdminApi = {
      createUser: (input) =>
        neonAuthFetch(baseUrl, "admin/create-user", jar, {
          method: "POST",
          body: {
            email: input.email,
            name: input.name,
            password: input.password,
            role: input.role ?? "user",
          },
        }),
      listUsers: (query) =>
        neonAuthFetch(baseUrl, "admin/list-users", jar, {
          method: "GET",
          query: {
            searchValue: query.searchValue,
            searchField: query.searchField,
            searchOperator: query.searchOperator,
            filterField: query.filterField,
            filterValue: query.filterValue,
            filterOperator: query.filterOperator,
            limit: query.limit ?? 50,
          },
        }),
      removeUser: (input) =>
        neonAuthFetch(baseUrl, "admin/remove-user", jar, {
          method: "POST",
          body: { userId: input.userId },
        }),
      setRole: (input) =>
        neonAuthFetch(baseUrl, "admin/set-role", jar, {
          method: "POST",
          body: { userId: input.userId, role: input.role },
        }),
      setUserPassword: (input) =>
        neonAuthFetch(baseUrl, "admin/set-user-password", jar, {
          method: "POST",
          body: { userId: input.userId, newPassword: input.newPassword },
        }),
    };

    try {
      return await fn(api);
    } finally {
      // Guaranteed even if createUser / listUsers throws.
      try {
        await neonAuthFetch(baseUrl, "sign-out", jar, {
          method: "POST",
          body: {},
        });
      } catch {
        // Best-effort revoke; jar is discarded either way.
      }
    }
  });
}

/** User-facing copy when Neon Auth rate-limits admin ops (no internals). */
export const NEON_AUTH_RATE_LIMIT_USER_MESSAGE =
  "Too many requests — please try again in a moment.";

export function isNeonRateLimitMessage(message?: string): boolean {
  return (message ?? "").toLowerCase().includes("too many requests");
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry wrapper for **idempotent** Neon Auth admin ops only (listUsers /
 * find-by-email). Neon rate-limits rapid service-account signIn cycles.
 *
 * Do NOT wrap createUser: a 429 after a server-side success could duplicate
 * users on retry. createNeonAuthUser fails closed on rate limit instead.
 *
 * Defaults: 4 attempts, baseDelayMs 750 → sleeps 750ms, 1500ms, 3000ms between tries.
 */
async function withNeonAuthAdminRetry<T>(
  fn: (api: NeonAdminApi) => Promise<T>,
  opts?: { attempts?: number; baseDelayMs?: number },
): Promise<T | { error: string }> {
  const attempts = opts?.attempts ?? 4;
  const baseDelayMs = opts?.baseDelayMs ?? 750;
  let last: T | { error: string } = { error: "Neon Auth admin call failed." };

  for (let i = 0; i < attempts; i++) {
    last = await withNeonAuthAdminIsolated<T>(fn);
    const rateLimited =
      last &&
      typeof last === "object" &&
      "error" in last &&
      typeof (last as { error?: unknown }).error === "string" &&
      isNeonRateLimitMessage((last as { error: string }).error);
    if (!rateLimited) {
      return last;
    }
    if (i === attempts - 1) {
      return last;
    }
    await sleep(baseDelayMs * 2 ** i);
  }

  return last;
}

export type NeonAuthUserLookup =
  | { exists: false }
  | { exists: true; userId: string; email: string }
  | { error: string };

/**
 * Look up whether Neon Auth already has an identity for this email.
 * Used at invite-create time so we refuse emails that already have a Neon user.
 */
export async function findNeonAuthUserByEmail(
  email: string,
): Promise<NeonAuthUserLookup> {
  const normalized = email.trim().toLowerCase();
  const result = await withNeonAuthAdminRetry(async (api) => {
    // Exact email filter (Better Auth admin filterOperator=eq). Prefer this
    // over searchOperator=contains so we don't miss/overmatch on substring.
    const listed = await api.listUsers({
      filterField: "email",
      filterValue: normalized,
      filterOperator: "eq",
      limit: 10,
    });
    if (!listed.ok) {
      // Surface rate limits so the retry wrapper can back off.
      if (isNeonRateLimitMessage(listed.errorMessage)) {
        return { error: NEON_AUTH_RATE_LIMIT_USER_MESSAGE };
      }
      return {
        error:
          listed.errorMessage ||
          "Could not query Neon Auth users. Is the service account a Neon Auth admin?",
      };
    }
    const users =
      listed.data &&
      typeof listed.data === "object" &&
      "users" in listed.data &&
      Array.isArray((listed.data as { users?: unknown }).users)
        ? (
            listed.data as {
              users: Array<{ id?: string; email?: string }>;
            }
          ).users
        : [];
    const match = users.find((u) => u.email?.toLowerCase() === normalized);
    if (!match?.id) {
      return { exists: false as const };
    }
    return {
      exists: true as const,
      userId: match.id,
      email: match.email ?? normalized,
    };
  });
  return result;
}

export type SetNeonAuthUserPasswordResult =
  | { ok: true }
  | { error: string };

/**
 * Set a Neon Auth user's password via admin/set-user-password (service account).
 * For ops/bootstrap only — not exposed to app routes.
 */
export async function setNeonAuthUserPassword(input: {
  email: string;
  newPassword: string;
}): Promise<SetNeonAuthUserPasswordResult> {
  const email = input.email.trim().toLowerCase();
  const lookup = await findNeonAuthUserByEmail(email);
  if ("error" in lookup) {
    return { error: lookup.error };
  }
  if (!lookup.exists) {
    return { error: `No Neon Auth user found for ${email}` };
  }

  const result = await withNeonAuthAdminIsolated(async (api) => {
    const updated = await api.setUserPassword({
      userId: lookup.userId,
      newPassword: input.newPassword,
    });
    if (!updated.ok) {
      if (isNeonRateLimitMessage(updated.errorMessage)) {
        return { error: NEON_AUTH_RATE_LIMIT_USER_MESSAGE };
      }
      return {
        error: updated.errorMessage || "Could not set Neon Auth user password.",
      };
    }
    return { ok: true as const };
  });

  if (result && typeof result === "object" && "error" in result) {
    return result;
  }
  return result as SetNeonAuthUserPasswordResult;
}

export type CreateNeonAuthUserResult =
  | { userId: string }
  | { error: string; alreadyExists?: boolean };

/**
 * Create a Neon Auth user with the invitee-chosen password (Admin never sets it).
 * Works with public Allow sign-up OFF.
 *
 * Fail-closed on rate limit — never retries createUser (duplicate-user risk if
 * Neon accepted the write but the client saw 429 / an ambiguous error).
 */
export async function createNeonAuthUser(input: {
  email: string;
  name: string;
  password: string;
}): Promise<CreateNeonAuthUserResult> {
  const email = input.email.trim().toLowerCase();
  const result = await withNeonAuthAdminIsolated(async (api) => {
    const created = await api.createUser({
      email,
      name: input.name,
      password: input.password,
      role: "user",
    });

    if (!created.ok) {
      const message = (created.errorMessage || "").toLowerCase();
      const code = (created.errorCode || "").toLowerCase();
      if (isNeonRateLimitMessage(created.errorMessage)) {
        return { error: NEON_AUTH_RATE_LIMIT_USER_MESSAGE };
      }
      const alreadyExists =
        code.includes("exist") ||
        message.includes("exist") ||
        message.includes("already") ||
        message.includes("unique");
      return {
        error: created.errorMessage || "Could not create Neon Auth user.",
        alreadyExists,
      };
    }

    const userId =
      created.data &&
      typeof created.data === "object" &&
      "user" in created.data &&
      (created.data as { user?: { id?: string } }).user?.id
        ? (created.data as { user: { id: string } }).user.id
        : undefined;

    if (!userId) {
      return { error: "Neon Auth createUser succeeded but returned no user id." };
    }
    return { userId };
  });
  return result;
}

export type NeonAuthListedUser = {
  id: string;
  email: string;
  name?: string;
  role?: string;
};

/**
 * List Neon Auth users (service-account admin session). Prefer exact filters
 * for lookups; this is for cleanup / ops scripts.
 */
export async function listNeonAuthUsers(opts?: {
  limit?: number;
  searchValue?: string;
}): Promise<{ users: NeonAuthListedUser[] } | { error: string }> {
  const result = await withNeonAuthAdminRetry(async (api) => {
    const listed = await api.listUsers({
      searchValue: opts?.searchValue,
      searchField: opts?.searchValue ? "email" : undefined,
      searchOperator: opts?.searchValue ? "contains" : undefined,
      limit: opts?.limit ?? 100,
    });
    if (!listed.ok) {
      if (isNeonRateLimitMessage(listed.errorMessage)) {
        return { error: NEON_AUTH_RATE_LIMIT_USER_MESSAGE };
      }
      return {
        error:
          listed.errorMessage ||
          "Could not list Neon Auth users. Is the service account a Neon Auth admin?",
      };
    }
    const raw =
      listed.data &&
      typeof listed.data === "object" &&
      "users" in listed.data &&
      Array.isArray((listed.data as { users?: unknown }).users)
        ? (listed.data as {
            users: Array<{
              id?: string;
              email?: string;
              name?: string;
              role?: string;
            }>;
          }).users
        : [];
    const users: NeonAuthListedUser[] = raw
      .filter((u): u is { id: string; email: string; name?: string; role?: string } =>
        Boolean(u.id && u.email),
      )
      .map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
      }));
    return { users };
  });
  return result;
}

/**
 * Delete a Neon Auth user by id (Better Auth `admin.removeUser`).
 * Cannot remove the signed-in service account itself.
 */
export async function removeNeonAuthUser(
  userId: string,
): Promise<{ ok: true } | { error: string }> {
  const id = userId.trim();
  if (!id) return { error: "userId is required" };
  const result = await withNeonAuthAdminIsolated(async (api) => {
    const removed = await api.removeUser({ userId: id });
    if (!removed.ok) {
      return {
        error: removed.errorMessage || "Could not remove Neon Auth user.",
      };
    }
    return { ok: true as const };
  });
  return result;
}
