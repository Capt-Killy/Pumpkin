import { desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  chatMessages,
  groupMembers,
  groups,
  mirrors,
  presence,
  sessions,
  users,
  voiceParticipants,
} from "@/db/schema";
import { getAdminSession, readSiteConfig } from "@/lib/admin";
import { parseAvatar, parseEffect } from "@/lib/avatars";
import { activeCutoffDate } from "@/lib/voice";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const admin = await getAdminSession(request);
  if (!admin) {
    return Response.json(
      { error: "Administrator access required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const onlineCutoff = new Date(Date.now() - 75 * 1000);
    const voiceCutoff = activeCutoffDate();

    const [
      config,
      userRows,
      sessionCounts,
      onlineRows,
      mirrorRows,
      groupRows,
      groupMemberCounts,
      voiceRows,
      messageRows,
    ] = await Promise.all([
      readSiteConfig(),
      db.select().from(users).orderBy(desc(users.createdAt)).limit(100),
      db
        .select({
          userId: sessions.userId,
          count: sql<number>`count(*)`,
        })
        .from(sessions)
        .where(gte(sessions.expiresAt, new Date()))
        .groupBy(sessions.userId),
      db
        .select({
          visitorId: presence.visitorId,
          displayName: presence.displayName,
          path: presence.path,
          lastSeenAt: presence.lastSeenAt,
          userId: presence.userId,
          username: users.username,
        })
        .from(presence)
        .leftJoin(users, eq(presence.userId, users.id))
        .where(gte(presence.lastSeenAt, onlineCutoff))
        .orderBy(desc(presence.lastSeenAt))
        .limit(80),
      db.select().from(mirrors).orderBy(desc(mirrors.id)).limit(60),
      db
        .select({
          id: groups.id,
          name: groups.name,
          createdAt: groups.createdAt,
          creatorUsername: users.username,
        })
        .from(groups)
        .leftJoin(users, eq(groups.createdBy, users.id))
        .orderBy(desc(groups.id))
        .limit(60),
      db
        .select({
          groupId: groupMembers.groupId,
          count: sql<number>`count(*)`,
        })
        .from(groupMembers)
        .groupBy(groupMembers.groupId),
      db
        .select()
        .from(voiceParticipants)
        .where(gte(voiceParticipants.lastSeenAt, voiceCutoff))
        .orderBy(desc(voiceParticipants.joinedAt)),
      db.select().from(chatMessages).orderBy(desc(chatMessages.id)).limit(50),
    ]);

    const sessionsByUser = new Map(sessionCounts.map((s) => [s.userId, Number(s.count)]));
    const membersByGroup = new Map(groupMemberCounts.map((g) => [g.groupId, Number(g.count)]));

    return Response.json(
      {
        ok: true,
        config,
        stats: {
          users: userRows.length,
          online: onlineRows.length,
          mirrors: mirrorRows.length,
          groups: groupRows.length,
          voiceActive: voiceRows.length,
          recentMessages: messageRows.length,
        },
        users: userRows.map((u) => ({
          id: u.id,
          username: u.username,
          displayName: u.displayName,
          avatar: JSON.stringify(parseAvatar(u.avatar)),
          effect: parseEffect(u.avatarEffect),
          activeSessions: sessionsByUser.get(u.id) ?? 0,
          createdAt: u.createdAt.toISOString(),
          lastSeenAt: u.lastSeenAt.toISOString(),
        })),
        online: onlineRows.map((o) => ({
          visitorId: o.visitorId,
          name: o.username ? `@${o.username}` : o.displayName || "guest",
          member: Boolean(o.userId),
          path: o.path,
          lastSeenAt: o.lastSeenAt.toISOString(),
        })),
        mirrors: mirrorRows.map((m) => ({
          id: m.id,
          code: m.code,
          label: m.label,
          target: m.target,
          visits: m.visits,
          createdAt: m.createdAt.toISOString(),
        })),
        groups: groupRows.map((g) => ({
          id: g.id,
          name: g.name,
          creator: g.creatorUsername ? `@${g.creatorUsername}` : "unknown",
          members: membersByGroup.get(g.id) ?? 0,
          createdAt: g.createdAt.toISOString(),
        })),
        voicePeers: voiceRows.map((v) => ({
          peerId: v.peerId,
          roomKey: v.roomKey,
          scope: v.scope,
          displayName: v.displayName,
          muted: v.muted,
          speaking: v.speaking,
        })),
        messages: messageRows.map((m) => ({
          id: m.id,
          room: m.room,
          author: m.author,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Could not load administrator dashboard." }, { status: 500 });
  }
}
