import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  groupMembers,
  users,
  voiceCallRings,
  voiceParticipants,
  voiceSignals,
} from "@/db/schema";
import { parseAvatar, parseEffect } from "@/lib/avatars";
import { areFriends } from "@/lib/friends";
import { loadGroupForMember } from "@/lib/groups";
import {
  PUBLIC_VOICE_CHANNELS,
  dmVoiceRoomKey,
  groupVoiceRoomKey,
  type VoiceParticipant,
  type VoiceRoomInfo,
} from "@/lib/voice-types";

export const VOICE_STALE_SECONDS = 18;
export const RING_DURATION_SECONDS = 45;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PEER_RE = /^[A-Za-z0-9_-]{8,64}$/;

export function isValidPeerId(value: unknown): value is string {
  return typeof value === "string" && PEER_RE.test(value.trim());
}

export function activeCutoffDate() {
  return new Date(Date.now() - VOICE_STALE_SECONDS * 1000);
}

export async function pruneStaleVoiceData() {
  const stalePeerCutoff = activeCutoffDate();
  const staleSignalCutoff = new Date(Date.now() - 90 * 1000);
  const staleRingCutoff = new Date(Date.now() - 5 * 60 * 1000);

  await Promise.all([
    db.delete(voiceParticipants).where(lt(voiceParticipants.lastSeenAt, stalePeerCutoff)),
    db.delete(voiceSignals).where(lt(voiceSignals.createdAt, staleSignalCutoff)),
    db.delete(voiceCallRings).where(lt(voiceCallRings.expiresAt, staleRingCutoff)),
  ]);
}

export type AuthorizedVoiceRoom =
  | {
      ok: true;
      info: VoiceRoomInfo;
      partnerId?: string;
      groupId?: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export async function authorizeVoiceRoom(
  rawRoomKey: string,
  userId: string | null,
): Promise<AuthorizedVoiceRoom> {
  const trimmed = rawRoomKey.trim();
  if (!trimmed) {
    return { ok: false, status: 400, error: "Missing voice room." };
  }

  const publicChannel = PUBLIC_VOICE_CHANNELS.find((channel) => channel.roomKey === trimmed);
  if (publicChannel) {
    return {
      ok: true,
      info: {
        roomKey: publicChannel.roomKey,
        scope: "global",
        label: publicChannel.label,
        subtitle: publicChannel.subtitle,
      },
    };
  }

  if (trimmed.startsWith("group:")) {
    if (!userId) {
      return { ok: false, status: 401, error: "Sign in to join private group calls." };
    }
    const groupId = Number(trimmed.slice("group:".length));
    const access = await loadGroupForMember(groupId, userId);
    if (!access) {
      return { ok: false, status: 404, error: "Group not found." };
    }
    return {
      ok: true,
      groupId,
      info: {
        roomKey: groupVoiceRoomKey(groupId),
        scope: "group",
        label: access.group.name,
        subtitle: "Private group voice call",
      },
    };
  }

  if (trimmed.startsWith("dm:")) {
    if (!userId) {
      return { ok: false, status: 401, error: "Sign in to call friends." };
    }
    const parts = trimmed.split(":");
    if (parts.length !== 3 || !UUID_RE.test(parts[1]) || !UUID_RE.test(parts[2])) {
      return { ok: false, status: 400, error: "Invalid friend call room." };
    }
    const me = userId.toLowerCase();
    const u1 = parts[1].toLowerCase();
    const u2 = parts[2].toLowerCase();
    if (me !== u1 && me !== u2) {
      return { ok: false, status: 403, error: "You are not part of this private call." };
    }
    const partnerId = me === u1 ? u2 : u1;
    if (partnerId === me) {
      return { ok: false, status: 400, error: "Cannot start a private call with yourself." };
    }
    const friends = await areFriends(me, partnerId);
    if (!friends) {
      return { ok: false, status: 403, error: "You can only voice call accepted friends." };
    }

    const [partner] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.id, partnerId))
      .limit(1);

    if (!partner) {
      return { ok: false, status: 404, error: "Friend account not found." };
    }

    return {
      ok: true,
      partnerId: partner.id,
      info: {
        roomKey: dmVoiceRoomKey(me, partner.id),
        scope: "dm",
        label: partner.displayName,
        subtitle: `@${partner.username} · friend call`,
      },
    };
  }

  return { ok: false, status: 400, error: "Unknown voice channel." };
}

export async function resolveCallerIdentity(
  userId: string | null,
  fallbackName?: string,
): Promise<{ displayName: string; avatar: string; effect: string }> {
  if (userId) {
    const [row] = await db
      .select({
        displayName: users.displayName,
        avatar: users.avatar,
        avatarEffect: users.avatarEffect,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (row) {
      return {
        displayName: row.displayName.slice(0, 40),
        avatar: JSON.stringify(parseAvatar(row.avatar)),
        effect: parseEffect(row.avatarEffect),
      };
    }
  }

  const clean = (fallbackName ?? "").trim().slice(0, 28) || "Guest";
  return {
    displayName: clean,
    avatar: "",
    effect: "none",
  };
}

export function serializeParticipant(
  row: typeof voiceParticipants.$inferSelect,
): VoiceParticipant {
  return {
    peerId: row.peerId,
    userId: row.userId,
    displayName: row.displayName,
    avatar: row.avatar || null,
    effect: row.effect || "none",
    muted: row.muted,
    deafened: row.deafened,
    speaking: row.speaking,
    joinedAt: row.joinedAt.toISOString(),
  };
}

export async function listRoomParticipants(roomKey: string): Promise<VoiceParticipant[]> {
  const cutoff = activeCutoffDate();
  const rows = await db
    .select()
    .from(voiceParticipants)
    .where(and(eq(voiceParticipants.roomKey, roomKey), gte(voiceParticipants.lastSeenAt, cutoff)))
    .orderBy(asc(voiceParticipants.joinedAt));

  return rows.map(serializeParticipant);
}

export async function currentMaxSignalId(roomKey: string): Promise<number> {
  const [row] = await db
    .select({ id: voiceSignals.id })
    .from(voiceSignals)
    .where(eq(voiceSignals.roomKey, roomKey))
    .orderBy(desc(voiceSignals.id))
    .limit(1);
  return row?.id ?? 0;
}

export async function emitCallRings({
  roomKey,
  scope,
  callerId,
  label,
  partnerId,
  groupId,
}: {
  roomKey: string;
  scope: "dm" | "group";
  callerId: string;
  label: string;
  partnerId?: string;
  groupId?: number;
}) {
  let targetIds: string[] = [];

  if (scope === "dm" && partnerId) {
    targetIds = [partnerId];
  } else if (scope === "group" && groupId) {
    const members = await db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));
    targetIds = members.map((m) => m.userId).filter((id) => id !== callerId);
  }

  if (targetIds.length === 0) return;

  const cutoff = activeCutoffDate();
  const alreadyInCall = await db
    .select({ userId: voiceParticipants.userId })
    .from(voiceParticipants)
    .where(
      and(
        eq(voiceParticipants.roomKey, roomKey),
        gte(voiceParticipants.lastSeenAt, cutoff),
        inArray(voiceParticipants.userId, targetIds),
      ),
    );
  const inCallSet = new Set(alreadyInCall.map((r) => r.userId).filter(Boolean));

  const now = new Date();
  const activeRings = await db
    .select({ targetUserId: voiceCallRings.targetUserId })
    .from(voiceCallRings)
    .where(
      and(
        eq(voiceCallRings.roomKey, roomKey),
        inArray(voiceCallRings.targetUserId, targetIds),
        gte(voiceCallRings.expiresAt, now),
      ),
    );
  const recentlyRungSet = new Set(activeRings.map((r) => r.targetUserId));

  const toRing = targetIds.filter((id) => !inCallSet.has(id) && !recentlyRungSet.has(id));
  if (toRing.length === 0) return;

  const expiresAt = new Date(Date.now() + RING_DURATION_SECONDS * 1000);
  await db.insert(voiceCallRings).values(
    toRing.map((targetUserId) => ({
      roomKey,
      scope,
      callerId,
      targetUserId,
      label: label.slice(0, 80),
      status: "ringing",
      expiresAt,
    })),
  );
}

export async function clearRoomRingsIfEmpty(roomKey: string) {
  const cutoff = activeCutoffDate();
  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(voiceParticipants)
    .where(and(eq(voiceParticipants.roomKey, roomKey), gte(voiceParticipants.lastSeenAt, cutoff)));

  if (Number(countRow?.total ?? 0) === 0) {
    await db.delete(voiceCallRings).where(eq(voiceCallRings.roomKey, roomKey));
  }
}
