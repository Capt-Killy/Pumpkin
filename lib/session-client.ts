"use client";

export const SESSION_TOKEN_KEY = "pumpkin.token";
export const SESSION_USER_KEY = "pumpkin.account";
export const SESSION_HEADER = "x-pumpkin-session";
export const ADMIN_TOKEN_KEY = "pumpkin.adminToken";
export const ADMIN_HEADER = "x-pumpkin-admin";
export const ADMIN_QUERY_PARAM = "_at";

export type CachedUser = {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
  avatar?: string | null;
  effect?: string | null;
};

type GlobalTokenStore = typeof globalThis & {
  __pumpkinSessionToken?: string | null;
  __pumpkinAdminToken?: string | null;
  __pumpkinCachedUser?: CachedUser | null;
  __pumpkinFetchPatched?: boolean;
};

function gStore(): GlobalTokenStore {
  return globalThis as GlobalTokenStore;
}

/** Keeps the signed-in identity on the device so navigation never loses it. */
export function storeCachedUser(user: CachedUser | null) {
  gStore().__pumpkinCachedUser = user;
  try {
    if (user) window.sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
    else window.sessionStorage.removeItem(SESSION_USER_KEY);
  } catch {
    // ignore
  }
  try {
    if (user) window.localStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(SESSION_USER_KEY);
  } catch {
    // ignore
  }
}

export function readCachedUser(): CachedUser | null {
  const mem = gStore().__pumpkinCachedUser;
  if (mem) return mem;
  if (typeof window === "undefined") return null;
  for (const getter of [
    () => window.localStorage.getItem(SESSION_USER_KEY),
    () => window.sessionStorage.getItem(SESSION_USER_KEY),
  ]) {
    try {
      const raw = getter();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CachedUser;
      if (parsed && typeof parsed.id === "string") {
        gStore().__pumpkinCachedUser = parsed;
        return parsed;
      }
    } catch {
      // try next store
    }
  }
  return null;
}

export function readSessionToken(): string | null {
  const mem = gStore().__pumpkinSessionToken;
  if (mem) return mem;
  if (typeof window === "undefined") return null;
  for (const getter of [
    () => window.localStorage.getItem(SESSION_TOKEN_KEY),
    () => window.sessionStorage.getItem(SESSION_TOKEN_KEY),
  ]) {
    try {
      const val = getter();
      if (val) {
        gStore().__pumpkinSessionToken = val;
        return val;
      }
    } catch {
      // try next store
    }
  }
  return null;
}

export function storeSessionToken(token: string | null | undefined) {
  gStore().__pumpkinSessionToken = token || null;
  if (typeof window === "undefined") return;
  try {
    if (token) window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    else window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
  try {
    if (token) window.localStorage.setItem(SESSION_TOKEN_KEY, token);
    else window.localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function readAdminToken(): string | null {
  const mem = gStore().__pumpkinAdminToken;
  if (mem && /^[a-f0-9]{64}$/i.test(mem)) return mem;
  if (typeof window === "undefined") return null;
  for (const getter of [
    () => window.localStorage.getItem(ADMIN_TOKEN_KEY),
    () => window.sessionStorage.getItem(ADMIN_TOKEN_KEY),
  ]) {
    try {
      const val = getter()?.trim();
      if (val && /^[a-f0-9]{64}$/i.test(val)) {
        gStore().__pumpkinAdminToken = val;
        return val;
      }
    } catch {
      // try next store
    }
  }
  return null;
}

export function storeAdminToken(token: string | null | undefined) {
  const clean = token?.trim() || null;
  gStore().__pumpkinAdminToken = clean;
  if (typeof window === "undefined") return;
  try {
    if (clean) window.sessionStorage.setItem(ADMIN_TOKEN_KEY, clean);
    else window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore
  }
  try {
    if (clean) window.localStorage.setItem(ADMIN_TOKEN_KEY, clean);
    else window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore
  }
}

function isSameOriginApiUrl(url: string): boolean {
  if (url.startsWith("/api/")) return true;
  if (typeof window === "undefined") return false;
  return url.startsWith(`${window.location.origin}/api/`);
}

function isSameOriginUrl(url: string): boolean {
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  if (typeof window === "undefined") return false;
  return url.startsWith(`${window.location.origin}/`) || url === window.location.origin;
}

function appendAdminQuery(url: string, adminToken: string): string {
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const parsed = new URL(url, base);
    if (!parsed.searchParams.has(ADMIN_QUERY_PARAM)) {
      parsed.searchParams.set(ADMIN_QUERY_PARAM, adminToken);
    }
    if (url.startsWith("/") && !url.startsWith("//")) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

function injectAdminTokenIntoJsonBody(body: BodyInit | null | undefined, adminToken: string): BodyInit | null | undefined {
  if (typeof body !== "string") return body;
  const trimmed = body.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return body;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && !("_adminToken" in parsed)) {
      parsed._adminToken = adminToken;
      return JSON.stringify(parsed);
    }
  } catch {
    // leave body untouched
  }
  return body;
}

/**
 * Proxy-proof admin fetch: transmits the per-caller admin token simultaneously via
 * URL query param (`?_at=`), JSON body (`_adminToken`), `Authorization: Bearer`,
 * `x-pumpkin-admin` header, and same-origin cookies.
 */
export function adminFetch(
  input: string,
  init?: RequestInit,
  explicitToken?: string | null,
): Promise<Response> {
  const adminToken = explicitToken?.trim() || readAdminToken();
  const sessionToken = readSessionToken();

  const headers = new Headers(init?.headers);
  let targetUrl = input;
  let body = init?.body;

  if (adminToken) {
    headers.set(ADMIN_HEADER, adminToken);
    if (!headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${adminToken}`);
    }
    targetUrl = appendAdminQuery(input, adminToken);
    body = injectAdminTokenIntoJsonBody(body, adminToken);
  }
  if (sessionToken && !headers.has(SESSION_HEADER)) {
    headers.set(SESSION_HEADER, sessionToken);
  }

  return fetch(targetUrl, {
    ...init,
    body,
    credentials: "same-origin",
    headers,
  });
}

/**
 * Mirrors the session token and per-browser admin token onto same-origin API calls.
 */
export function installSessionFetch() {
  if (typeof window === "undefined") return;
  const flag = gStore();
  if (flag.__pumpkinFetchPatched) return;
  flag.__pumpkinFetchPatched = true;

  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    try {
      const rawUrl =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const token = readSessionToken();
      const adminToken = readAdminToken();
      if ((token || adminToken) && isSameOriginUrl(rawUrl)) {
        const request = input instanceof Request ? input : null;
        const merged = new Headers(init?.headers ?? request?.headers);
        if (token && !merged.has(SESSION_HEADER)) merged.set(SESSION_HEADER, token);
        if (adminToken) {
          if (!merged.has(ADMIN_HEADER)) merged.set(ADMIN_HEADER, adminToken);
          if (!merged.has("Authorization")) merged.set("Authorization", `Bearer ${adminToken}`);
        }

        if (typeof input === "string" && adminToken && isSameOriginApiUrl(input)) {
          const nextUrl = appendAdminQuery(input, adminToken);
          const nextBody = injectAdminTokenIntoJsonBody(init?.body, adminToken);
          return original(nextUrl, { ...init, body: nextBody, headers: merged });
        }

        if (request && !init) {
          return original(new Request(request, { headers: merged }));
        }
        return original(input, { ...init, headers: merged });
      }
    } catch {
      // fall through to the untouched request
    }
    return original(input, init);
  };
}

if (typeof window !== "undefined") installSessionFetch();
