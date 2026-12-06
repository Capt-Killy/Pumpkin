import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { voiceCallRings, voiceParticipants } from "@/db/schema";
import { getAdminSession, readSiteConfig } from "@/lib/admin";
import { getSessionUser, isTrustedOrigin } from "@/lib/auth";
import {
  authorizeVoiceRoom,
  currentMaxSignalId,
  emitCallRings,
  isValidPeerId,
  listRoomParticipants,
  pruneStaleVoiceData,
  resolveCallerIdentity,
} from "@/lib/voice";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      roomKey?: unknown;
      peerId?: unknown;
      guestName?: unknown;
      muted?: unknown;
      deafened?: unknown;
      ring?: unknown;
    };

    const rawRoomKey = typeof body.roomKey === "string" ? body.roomKey : "";
    if (!isValidPeerId(body.peerId)) {
      return Response.json({ error: "Invalid voice peer identifier." }, { status: 400 });
    }
    const peerId = body.peerId.trim();

    const session = await getSessionUser();
    const userId = session?.user.id ?? null;

    const auth = await authorizeVoiceRoom(rawRoomKey, userId);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status });
    }

    if (auth.info.scope === "global") {
      const [config, adminSession] = await Promise.all([
        readSiteConfig(),
        getAdminSession(request, body as Record<string, unknown>),
      ]);
      if (config.voiceLocked && !adminSession) {
        return Response.json(
          { error: "Public voice rooms are currently locked by the administrator." },
          { status: 403 },
        );
      }
    }

    await pruneStaleVoiceData();

    const identity = await resolveCallerIdentity(
      userId,
      typeof body.guestName === "string" ? body.guestName : undefined,
    );

    const now = new Date();
    const roomKey = auth.info.roomKey;

    await db
      .insert(voiceParticipants)
      .values({
        peerId,
        roomKey,
        scope: auth.info.scope,
        userId,
        displayName: identity.displayName,
        avatar: identity.avatar,
        effect: identity.effect,
        muted: Boolean(body.muted),
        deafened: Boolean(body.deafened),
        speaking: false,
        joinedAt: now,
        lastSeenAt: now,
      })
      .onConflictDoUpdate({
        target: voiceParticipants.peerId,
        set: {
          roomKey,
          scope: auth.info.scope,
          userId,
          displayName: identity.displayName,
          avatar: identity.avatar,
          effect: identity.effect,
          muted: Boolean(body.muted),
          deafened: Boolean(body.deafened),
          speaking: false,
          joinedAt: now,
          lastSeenAt: now,
        },
      });

    if (userId) {
      await db
        .update(voiceCallRings)
        .set({ status: "answered" })
        .where(
          and(
            eq(voiceCallRings.roomKey, roomKey),
            eq(voiceCallRings.targetUserId, userId),
            eq(voiceCallRings.status, "ringing"),
          ),
        );

      if (body.ring !== false && (auth.info.scope === "dm" || auth.info.scope === "group")) {
        const ringLabel =
          auth.info.scope === "dm"
            ? `${identity.displayName} is calling you`
            : `${auth.info.label} group call`;
        await emitCallRings({
          roomKey,
          scope: auth.info.scope,
          callerId: userId,
          label: ringLabel,
          partnerId: auth.partnerId,
          groupId: auth.groupId,
        });
      }
    }

    const [participants, lastSignalId] = await Promise.all([
      listRoomParticipants(roomKey),
      currentMaxSignalId(roomKey),
    ]);

    return Response.json(
      {
        ok: true,
        room: auth.info,
        selfPeerId: peerId,
        participants,
        lastSignalId,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Could not join that voice call." }, { status: 500 });
  }
}
