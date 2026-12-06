import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { adminSessions, siteConfig } from "@/db/schema";
import type { CookiePolicy } from "@/lib/auth";
import {
  DEFAULT_SITE_CONFIG,
  type AnnouncementTone,
  type SiteConfigState,
} from "@/lib/site-types";

export const ADMIN_PASSCODE = "8764";
export const ADMIN_COOKIE = "pumpkin_admin";
export const ADMIN_HEADER = "x-pumpkin-admin";
export const ADMIN_QUERY_PARAM = "_at";
export const ADMIN_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const TOKEN_HEX_RE = /^[a-f0-9]{64}$/i;

export function verifyAdminPasscode(candidate: string): boolean {
  const clean = candidate.trim();
  const a = Buffer.from(clean, "utf8");
  const b = Buffer.from(ADMIN_PASSCODE, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function adminCookie(token: string, policy: CookiePolicy, maxAge = ADMIN_MAX_AGE) {
  const secureAttrs = policy.secure ? "; Secure; Partitioned" : "";
  return `${ADMIN_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=${policy.sameSite}${secureAttrs}`;
}

export function clearAdminCookie(policy: CookiePolicy) {
  const secureAttrs = policy.secure ? "; Secure; Partitioned" : "";
  return `${ADMIN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=${policy.sameSite}${secureAttrs}`;
}

export async function createAdminSession(userId: string | null) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + ADMIN_MAX_AGE * 1000);
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));
  const [created] = await db
    .insert(adminSessions)
    .values({ token, userId, expiresAt })
    .returning();
  return created;
}

function addCandidate(set: Set<string>, raw: unknown) {
  if (typeof raw !== "string") return;
  const trimmed = raw.trim();
  if (TOKEN_HEX_RE.test(trimmed)) {
    set.add(trimmed.toLowerCase());
  }
}

function addAuthHeader(set: Set<string>, rawAuth: string | null | undefined) {
  if (!rawAuth) return;
  const match = rawAuth.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (match) {
    set.add(match[1].toLowerCase());
  }
}

/**
 * Collects every candidate 64-hex admin token from JSON body, query string,
 * Authorization Bearer header, custom x-pumpkin-admin header, and all cookies.
 * Checking all candidates in a single DB query ensures a stale cookie or a
 * proxy-stripped custom header can never shadow a valid session token.
 */
export async function collectAdminCandidateTokens(
  request?: Request,
  body?: Record<string, unknown> | null,
): Promise<string[]> {
  const candidates = new Set<string>();

  if (body && typeof body === "object") {
    addCandidate(candidates, body._adminToken);
  }

  if (request) {
    try {
      const url = new URL(request.url);
      addCandidate(candidates, url.searchParams.get(ADMIN_QUERY_PARAM));
    } catch {
      // ignore
    }
    addCandidate(candidates, request.headers.get(ADMIN_HEADER));
    addAuthHeader(candidates, request.headers.get("authorization"));
  }

  try {
    const headerStore = await headers();
    addCandidate(candidates, headerStore.get(ADMIN_HEADER));
    addAuthHeader(candidates, headerStore.get("authorization"));
  } catch {
    // ignore
  }

  try {
    const cookieStore = await cookies();
    for (const item of cookieStore.getAll(ADMIN_COOKIE)) {
      addCandidate(candidates, item.value);
    }
  } catch {
    // ignore
  }

  return [...candidates];
}

export async function readAdminTokenFromRequest(
  request?: Request,
  body?: Record<string, unknown> | null,
): Promise<string | null> {
  const all = await collectAdminCandidateTokens(request, body);
  return all[0] ?? null;
}

export async function getAdminSession(
  request?: Request,
  body?: Record<string, unknown> | null,
) {
  const candidates = await collectAdminCandidateTokens(request, body);
  if (candidates.length === 0) return null;

  try {
    const rows = await db
      .select()
      .from(adminSessions)
      .where(
        and(
          inArray(adminSessions.token, candidates),
          gt(adminSessions.expiresAt, new Date()),
        ),
      );
    if (rows.length === 0) return null;

    // Prefer the candidate matching the explicit order (body/query/header before older cookies)
    for (const token of candidates) {
      const found = rows.find((row) => row.token.toLowerCase() === token);
      if (found) return found;
    }
    return rows[0];
  } catch {
    return null;
  }
}

export async function destroyAdminSession(
  request?: Request,
  body?: Record<string, unknown> | null,
) {
  const candidates = await collectAdminCandidateTokens(request, body);
  if (candidates.length === 0) return;
  try {
    await db.delete(adminSessions).where(inArray(adminSessions.token, candidates));
  } catch {
    // ignore
  }
}

const VALID_TONES = new Set<AnnouncementTone>(["ember", "emerald", "amber", "crimson"]);
const VALID_ACCENTS = new Set<SiteConfigState["defaultAccent"]>([
  "ember",
  "sunset",
  "amber",
  "mono",
]);

function parseDisabledSlugs(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.length > 0)
      .slice(0, 150);
  } catch {
    return [];
  }
}

export function serializeSiteConfig(row?: typeof siteConfig.$inferSelect | null): SiteConfigState {
  if (!row) return DEFAULT_SITE_CONFIG;
  const tone = VALID_TONES.has(row.announcementTone as AnnouncementTone)
    ? (row.announcementTone as AnnouncementTone)
    : "ember";
  const accent = VALID_ACCENTS.has(row.defaultAccent as SiteConfigState["defaultAccent"])
    ? (row.defaultAccent as SiteConfigState["defaultAccent"])
    : "ember";

  return {
    siteTitle: row.siteTitle || DEFAULT_SITE_CONFIG.siteTitle,
    siteTagline: row.siteTagline || DEFAULT_SITE_CONFIG.siteTagline,
    announcement: row.announcement ?? "",
    announcementTone: tone,
    maintenanceMode: Boolean(row.maintenanceMode),
    maintenanceMessage: row.maintenanceMessage || DEFAULT_SITE_CONFIG.maintenanceMessage,
    chatLocked: Boolean(row.chatLocked),
    voiceLocked: Boolean(row.voiceLocked),
    signupsEnabled: row.signupsEnabled !== false,
    defaultAccent: accent,
    forcePanicSignal: Number(row.forcePanicSignal ?? 0),
    forcePanicUrl: row.forcePanicUrl || DEFAULT_SITE_CONFIG.forcePanicUrl,
    disabledSlugs: parseDisabledSlugs(row.disabledSlugs),
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : new Date().toISOString(),
  };
}

export async function readSiteConfig(): Promise<SiteConfigState> {
  try {
    const [existing] = await db.select().from(siteConfig).where(eq(siteConfig.id, 1)).limit(1);
    if (existing) return serializeSiteConfig(existing);

    const [created] = await db
      .insert(siteConfig)
      .values({ id: 1 })
      .onConflictDoNothing()
      .returning();
    return serializeSiteConfig(created ?? null);
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}
