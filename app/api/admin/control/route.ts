import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  chatMessages,
  groups,
  mirrors,
  presence,
  siteConfig,
  users,
  voiceCallRings,
  voiceParticipants,
} from "@/db/schema";
import { getAdminSession, readSiteConfig, serializeSiteConfig } from "@/lib/admin";
import { hashPassword, isTrustedOrigin, revokeAllSessions } from "@/lib/auth";
import { evictMirrorCache } from "@/lib/mirror-server";
import { isSafeHttpUrl } from "@/lib/settings";
import { DEFAULT_SITE_CONFIG, type AnnouncementTone } from "@/lib/site-types";
import type { ChatRoomId } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_TONES = new Set<AnnouncementTone>(["ember", "emerald", "amber", "crimson"]);
const ALLOWED_ACCENTS = new Set(["ember", "sunset", "amber", "mono"]);
const CHAT_ROOMS_SET = new Set<ChatRoomId>(["main", "gaming", "dev"]);
const MIRROR_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

function makeMirrorCode(length = 7) {
  const bytes = randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += MIRROR_ALPHABET[bytes[i] % MIRROR_ALPHABET.length];
  }
  return code;
}

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const admin = await getAdminSession(request, body);
  if (!admin) {
    return Response.json({ error: "Administrator access required." }, { status: 401 });
  }

  try {
    const action = typeof body.action === "string" ? body.action : "";

    await readSiteConfig();

    if (action === "announce") {
      const current = await readSiteConfig();
      const text = typeof body.announcement === "string" ? body.announcement.trim().slice(0, 280) : "";
      const tone =
        typeof body.announcementTone === "string" &&
        ALLOWED_TONES.has(body.announcementTone as AnnouncementTone)
          ? (body.announcementTone as AnnouncementTone)
          : current.announcementTone;
      const postToChat = Boolean(body.postToChat);

      const [updated] = await db
        .update(siteConfig)
        .set({
          announcement: text,
          announcementTone: tone,
          updatedAt: new Date(),
        })
        .where(eq(siteConfig.id, 1))
        .returning();

      if (text && postToChat) {
        await db.insert(chatMessages).values(
          (["main", "gaming", "dev"] as ChatRoomId[]).map((room) => ({
            room,
            author: "pumpkin [ADMIN]",
            body: `📢 ${text}`,
          })),
        );
      }

      return Response.json({
        ok: true,
        message: text
          ? postToChat
            ? "Announcement pinned live & posted to all chatrooms."
            : "Announcement banner pinned live for everyone."
          : "Announcement banner cleared.",
        config: serializeSiteConfig(updated),
      });
    }

    if (action === "update_site") {
      const current = await readSiteConfig();
      const siteTitle =
        typeof body.siteTitle === "string" && body.siteTitle.trim()
          ? body.siteTitle.trim().slice(0, 40)
          : current.siteTitle;
      const siteTagline =
        typeof body.siteTagline === "string" && body.siteTagline.trim()
          ? body.siteTagline.trim().slice(0, 320)
          : current.siteTagline;
      const announcement =
        typeof body.announcement === "string"
          ? body.announcement.trim().slice(0, 280)
          : current.announcement;
      const announcementTone =
        typeof body.announcementTone === "string" &&
        ALLOWED_TONES.has(body.announcementTone as AnnouncementTone)
          ? (body.announcementTone as AnnouncementTone)
          : current.announcementTone;
      const maintenanceMode =
        typeof body.maintenanceMode === "boolean" ? body.maintenanceMode : current.maintenanceMode;
      const maintenanceMessage =
        typeof body.maintenanceMessage === "string" && body.maintenanceMessage.trim()
          ? body.maintenanceMessage.trim().slice(0, 240)
          : current.maintenanceMessage;
      const chatLocked =
        typeof body.chatLocked === "boolean" ? body.chatLocked : current.chatLocked;
      const voiceLocked =
        typeof body.voiceLocked === "boolean" ? body.voiceLocked : current.voiceLocked;
      const signupsEnabled =
        typeof body.signupsEnabled === "boolean" ? body.signupsEnabled : current.signupsEnabled;
      const defaultAccent =
        typeof body.defaultAccent === "string" && ALLOWED_ACCENTS.has(body.defaultAccent)
          ? body.defaultAccent
          : current.defaultAccent;
      const forcePanicUrl =
        typeof body.forcePanicUrl === "string" && isSafeHttpUrl(body.forcePanicUrl.trim())
          ? body.forcePanicUrl.trim().slice(0, 500)
          : current.forcePanicUrl;

      let disabledSlugs = current.disabledSlugs;
      if (Array.isArray(body.disabledSlugs)) {
        disabledSlugs = body.disabledSlugs
          .filter((item): item is string => typeof item === "string" && item.length > 0)
          .slice(0, 150);
      }

      const [updated] = await db
        .update(siteConfig)
        .set({
          siteTitle,
          siteTagline,
          announcement,
          announcementTone,
          maintenanceMode,
          maintenanceMessage,
          chatLocked,
          voiceLocked,
          signupsEnabled,
          defaultAccent,
          forcePanicUrl,
          disabledSlugs: JSON.stringify(disabledSlugs),
          updatedAt: new Date(),
        })
        .where(eq(siteConfig.id, 1))
        .returning();

      return Response.json({
        ok: true,
        message: "Site settings updated live.",
        config: serializeSiteConfig(updated),
      });
    }

    if (action === "reset_site") {
      const [updated] = await db
        .update(siteConfig)
        .set({
          siteTitle: DEFAULT_SITE_CONFIG.siteTitle,
          siteTagline: DEFAULT_SITE_CONFIG.siteTagline,
          announcement: "",
          announcementTone: "ember",
          maintenanceMode: false,
          maintenanceMessage: DEFAULT_SITE_CONFIG.maintenanceMessage,
          chatLocked: false,
          voiceLocked: false,
          signupsEnabled: true,
          defaultAccent: "ember",
          forcePanicUrl: DEFAULT_SITE_CONFIG.forcePanicUrl,
          disabledSlugs: "[]",
          updatedAt: new Date(),
        })
        .where(eq(siteConfig.id, 1))
        .returning();

      return Response.json({
        ok: true,
        message: "Site controls reset to defaults.",
        config: serializeSiteConfig(updated),
      });
    }

    if (action === "trigger_mass_panic") {
      const current = await readSiteConfig();
      const targetUrl =
        typeof body.url === "string" && isSafeHttpUrl(body.url.trim())
          ? body.url.trim().slice(0, 500)
          : current.forcePanicUrl;

      const [updated] = await db
        .update(siteConfig)
        .set({
          forcePanicUrl: targetUrl,
          forcePanicSignal: sql`${siteConfig.forcePanicSignal} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(siteConfig.id, 1))
        .returning();

      return Response.json({
        ok: true,
        message: "Emergency redirect broadcast to all active visitors.",
        config: serializeSiteConfig(updated),
      });
    }

    if (action === "broadcast_chat") {
      const text = typeof body.body === "string" ? body.body.trim().slice(0, 600) : "";
      const targetRoom = typeof body.room === "string" ? body.room : "all";
      if (!text) {
        return Response.json({ error: "Write an announcement message first." }, { status: 400 });
      }

      const rooms: ChatRoomId[] =
        targetRoom === "all"
          ? ["main", "gaming", "dev"]
          : CHAT_ROOMS_SET.has(targetRoom as ChatRoomId)
            ? [targetRoom as ChatRoomId]
            : ["main"];

      await db.insert(chatMessages).values(
        rooms.map((room) => ({
          room,
          author: "pumpkin [ADMIN]",
          body: text,
        })),
      );

      return Response.json({
        ok: true,
        message:
          targetRoom === "all"
            ? "Broadcast posted to all 3 chatrooms."
            : `Posted to #${rooms[0]}.`,
      });
    }

    if (action === "delete_chat_message") {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) {
        return Response.json({ error: "Invalid message id." }, { status: 400 });
      }
      await db.delete(chatMessages).where(eq(chatMessages.id, id));
      return Response.json({ ok: true, message: "Message deleted." });
    }

    if (action === "purge_chat_room") {
      const targetRoom = typeof body.room === "string" ? body.room : "";
      if (targetRoom === "all") {
        await db.delete(chatMessages);
        return Response.json({ ok: true, message: "All public chatrooms cleared." });
      }
      if (CHAT_ROOMS_SET.has(targetRoom as ChatRoomId)) {
        await db.delete(chatMessages).where(eq(chatMessages.room, targetRoom));
        return Response.json({ ok: true, message: `Cleared #${targetRoom}.` });
      }
      return Response.json({ error: "Unknown room." }, { status: 400 });
    }

    if (action === "rename_user") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      const displayName =
        typeof body.displayName === "string" ? body.displayName.trim().slice(0, 40) : "";
      if (!userId || !displayName) {
        return Response.json({ error: "Provide a user and new display name." }, { status: 400 });
      }
      await db.update(users).set({ displayName }).where(eq(users.id, userId));
      return Response.json({ ok: true, message: `Renamed user to ${displayName}.` });
    }

    if (action === "reset_user_password") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
      if (!userId || newPassword.length < 4) {
        return Response.json(
          { error: "Password must be at least 4 characters." },
          { status: 400 },
        );
      }
      await db
        .update(users)
        .set({ passwordHash: hashPassword(newPassword) })
        .where(eq(users.id, userId));
      await revokeAllSessions(userId);
      return Response.json({ ok: true, message: "Password reset and old sessions signed out." });
    }

    if (action === "kick_user_sessions") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      if (!userId) return Response.json({ error: "Missing userId." }, { status: 400 });
      await revokeAllSessions(userId);
      return Response.json({ ok: true, message: "Signed user out of all devices." });
    }

    if (action === "delete_user") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      if (!userId) return Response.json({ error: "Missing userId." }, { status: 400 });
      await db.delete(users).where(eq(users.id, userId));
      return Response.json({ ok: true, message: "Account deleted." });
    }

    if (action === "kick_visitor") {
      const visitorId = typeof body.visitorId === "string" ? body.visitorId : "";
      if (!visitorId) return Response.json({ error: "Missing visitorId." }, { status: 400 });
      await db.delete(presence).where(eq(presence.visitorId, visitorId));
      return Response.json({ ok: true, message: "Removed visitor from online list." });
    }

    if (action === "forge_mirror") {
      const label =
        typeof body.label === "string" && body.label.trim()
          ? body.label.trim().slice(0, 60)
          : "Admin mirror";
      const code = makeMirrorCode();
      const [created] = await db
        .insert(mirrors)
        .values({ code, label, target: "/activities" })
        .returning();
      return Response.json({
        ok: true,
        message: `Forged mirror /m/${created.code}.`,
      });
    }

    if (action === "delete_mirror") {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) {
        return Response.json({ error: "Invalid mirror id." }, { status: 400 });
      }
      await db.delete(mirrors).where(eq(mirrors.id, id));
      evictMirrorCache();
      return Response.json({ ok: true, message: "Mirror retired." });
    }

    if (action === "rotate_all_mirrors") {
      await db.delete(mirrors);
      evictMirrorCache();
      const code = makeMirrorCode();
      await db.insert(mirrors).values({
        code,
        label: "Fresh rotated mirror",
        target: "/activities",
      });
      return Response.json({
        ok: true,
        message: `All old mirrors retired — fresh mirror /m/${code} active.`,
      });
    }

    if (action === "delete_group") {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) {
        return Response.json({ error: "Invalid group id." }, { status: 400 });
      }
      await db.delete(groups).where(eq(groups.id, id));
      return Response.json({ ok: true, message: "Private group deleted." });
    }

    if (action === "kick_voice_peer") {
      const peerId = typeof body.peerId === "string" ? body.peerId : "";
      if (!peerId) return Response.json({ error: "Missing peerId." }, { status: 400 });
      await db.delete(voiceParticipants).where(eq(voiceParticipants.peerId, peerId));
      return Response.json({ ok: true, message: "Disconnected peer from voice call." });
    }

    if (action === "clear_all_voice") {
      await Promise.all([db.delete(voiceParticipants), db.delete(voiceCallRings)]);
      return Response.json({ ok: true, message: "Ended all active voice calls." });
    }

    return Response.json({ error: "Unknown administrator command." }, { status: 400 });
  } catch {
    return Response.json({ error: "Administrator command failed." }, { status: 500 });
  }
}
