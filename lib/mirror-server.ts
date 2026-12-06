import { randomBytes } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { mirrors } from "@/db/schema";

const MIRROR_CODE_RE = /^[a-z0-9]{4,16}$/i;
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const CACHE_TTL_MS = 20_000;

type MirrorRow = typeof mirrors.$inferSelect;
type CachedMirror = { row: MirrorRow; expiresAt: number };

const globalMirrorCache = globalThis as typeof globalThis & {
  __pumpkinMirrorLookupCache?: Map<string, CachedMirror>;
};

const mirrorLookupCache =
  globalMirrorCache.__pumpkinMirrorLookupCache ?? new Map<string, CachedMirror>();
globalMirrorCache.__pumpkinMirrorLookupCache = mirrorLookupCache;

function makeMirrorCode(length = 7) {
  const bytes = randomBytes(length);
  let code = "";
  for (let index = 0; index < length; index += 1) {
    code += ALPHABET[bytes[index] % ALPHABET.length];
  }
  return code;
}

export function evictMirrorCache(code?: string) {
  if (code) {
    mirrorLookupCache.delete(code);
  } else {
    mirrorLookupCache.clear();
  }
}

export async function resolveMirror(code: string | null | undefined, bumpVisit = false) {
  if (!code || !MIRROR_CODE_RE.test(code)) return null;

  if (!bumpVisit) {
    const cached = mirrorLookupCache.get(code);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.row;
    }
  }

  try {
    const rows = await db.select().from(mirrors).where(eq(mirrors.code, code)).limit(1);
    const mirror = rows[0];
    if (!mirror) {
      mirrorLookupCache.delete(code);
      return null;
    }

    if (bumpVisit) {
      await db
        .update(mirrors)
        .set({ visits: sql`${mirrors.visits} + 1` })
        .where(eq(mirrors.id, mirror.id));
    }

    mirrorLookupCache.set(code, {
      row: mirror,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    return mirror;
  } catch {
    return null;
  }
}

export async function ensureServerMirror(): Promise<MirrorRow | null> {
  try {
    const existing = await db.select().from(mirrors).orderBy(desc(mirrors.id)).limit(1);
    if (existing[0]) {
      mirrorLookupCache.set(existing[0].code, {
        row: existing[0],
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return existing[0];
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = makeMirrorCode();
      try {
        const [created] = await db
          .insert(mirrors)
          .values({
            code,
            label: "Primary mirror",
            target: "/activities",
          })
          .returning();
        mirrorLookupCache.set(created.code, {
          row: created,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
        return created;
      } catch (error) {
        const msg = error instanceof Error ? error.message : "";
        if (!msg.includes("duplicate key")) throw error;
      }
    }
    return null;
  } catch {
    return null;
  }
}
