import { and, asc, desc, eq, gte, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import {
  friendships,
  groupMembers,
  users,
  voiceCallRings,
  voiceParticipants,
} from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { parseAvatar, parseEffect } from "@/lib/avatars";
import {
  activeCutoffDate,
  pruneStaleVoiceData,
  serializeParticipant,
} from "@/lib/voice";
import {
  PUBLIC_VOICE_CHANNELS,
  dmVoiceRoomKey,
  groupVoiceRoomKey,
  type IncomingVoiceRing,
  type VoiceParticipant,
} from "@/lib/voice-types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (Math.random() < 0.35) {
      await pruneStaleVoiceData();
    }

    const cutoff = activeCutoffDate();
    const session = await getSessionUser();
    const me = session?.user.id ?? null;

    const publicKeys = PUBLIC_VOICE_CHANNELS.map((c) => c.roomKey);
    const allowedPrivateKeys = new Set<string>();

    if (me) {
      const [friendRows, groupRows] = await Promise.all([
        db
          .select({
            requesterId: friendships.requesterId,
            addresseeId: friendships.addresseeId,
          })
          .from(friendships)
          .where(
            and(
              eq(friendships.status, "accepted"),
              or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me)),
            ),
          ),
        db
          .select({ groupId: groupMembers.groupId })
          .from(groupMembers)
          .where(eq(groupMembers.userId, me)),
      ]);

      for (const row of friendRows) {
        const other = row.requesterId === me ? row.addresseeId : row.requesterId;
        allowedPrivateKeys.add(dmVoiceRoomKey(me, other));
      }
      for (const row of groupRows) {
        allowedPrivateKeys.add(groupVoiceRoomKey(row.groupId));
      }
    }

    const allRoomKeys = [...publicKeys, ...allowedPrivateKeys];
    const participantRows =
      allRoomKeys.length > 0
        ? await db
            .select()
            .from(voiceParticipants)
            .where(
              and(
                inArray(voiceParticipants.roomKey, allRoomKeys),
                gte(voiceParticipants.lastSeenAt, cutoff),
              ),
            )
            .orderBy(asc(voiceParticipants.joinedAt))
        : [];

    const publicRooms: Record<string, VoiceParticipant[]> = {};
    for (const key of publicKeys) publicRooms[key] = [];

    const activeRooms: Record<string, VoiceParticipant[]> = {};

    for (const row of participantRows) {
      const serialized = serializeParticipant(row);
      if (row.roomKey in publicRooms) {
        publicRooms[row.roomKey].push(serialized);
      } else {
        if (!activeRooms[row.roomKey]) activeRooms[row.roomKey] = [];
        activeRooms[row.roomKey].push(serialized);
      }
    }

    const incoming: IncomingVoiceRing[] = [];

    if (me) {
      const now = new Date();
      const ringRows = await db
        .select({
          id: voiceCallRings.id,
          roomKey: voiceCallRings.roomKey,
          scope: voiceCallRings.scope,
          label: voiceCallRings.label,
          createdAt: voiceCallRings.createdAt,
          callerId: users.id,
          callerName: users.displayName,
          callerUsername: users.username,
          callerAvatar: users.avatar,
          callerEffect: users.avatarEffect,
        })
        .from(voiceCallRings)
        .innerJoin(users, eq(voiceCallRings.callerId, users.id))
        .where(
          and(
            eq(voiceCallRings.targetUserId, me),
            eq(voiceCallRings.status, "ringing"),
            gte(voiceCallRings.expiresAt, now),
          ),
        )
        .orderBy(desc(voiceCallRings.id))
        .limit(8);

      const seenRoom = new Set<string>();
      for (const ring of ringRows) {
        if (seenRoom.has(ring.roomKey)) continue;
        const activeInRoom = activeRooms[ring.roomKey] ?? [];
        const iAmAlreadyInRoom = activeInRoom.some((p) => p.userId === me);
        if (activeInRoom.length === 0 || iAmAlreadyInRoom) continue;

        seenRoom.add(ring.roomKey);
        incoming.push({
          id: ring.id,
          roomKey: ring.roomKey,
          scope: ring.scope === "group" ? "group" : "dm",
          label: ring.label,
          callerName: ring.callerName,
          callerUsername: ring.callerUsername,
          callerAvatar: JSON.stringify(parseAvatar(ring.callerAvatar)),
          callerEffect: parseEffect(ring.callerEffect),
          activeCount: activeInRoom.length,
          createdAt: ring.createdAt.toISOString(),
        });
      }
    }

    return Response.json(
      {
        publicRooms,
        activeRooms,
        incoming,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { publicRooms: {}, activeRooms: {}, incoming: [] },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
