import { and, asc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { voiceParticipants, voiceSignals } from "@/db/schema";
import { getSessionUser, isTrustedOrigin } from "@/lib/auth";
import {
  authorizeVoiceRoom,
  isValidPeerId,
  listRoomParticipants,
  pruneStaleVoiceData,
  resolveCallerIdentity,
} from "@/lib/voice";
import type { VoiceSignalKind } from "@/lib/voice-types";

export const dynamic = "force-dynamic";

const ALLOWED_KINDS = new Set<VoiceSignalKind>(["offer", "answer", "ice", "bye"]);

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
      speaking?: unknown;
      lastSignalId?: unknown;
      signals?: unknown;
    };

    const rawRoomKey = typeof body.roomKey === "string" ? body.roomKey : "";
    if (!isValidPeerId(body.peerId)) {
      return Response.json({ error: "Invalid peer identifier." }, { status: 400 });
    }
    const peerId = body.peerId.trim();

    const session = await getSessionUser();
    const userId = session?.user.id ?? null;

    const auth = await authorizeVoiceRoom(rawRoomKey, userId);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status });
    }
    const roomKey = auth.info.roomKey;

    const identity = await resolveCallerIdentity(
      userId,
      typeof body.guestName === "string" ? body.guestName : undefined,
    );

    const now = new Date();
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
        speaking: Boolean(body.speaking) && !Boolean(body.muted) && !Boolean(body.deafened),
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
          speaking: Boolean(body.speaking) && !Boolean(body.muted) && !Boolean(body.deafened),
          lastSeenAt: now,
        },
      });

    if (Array.isArray(body.signals) && body.signals.length > 0) {
      const validSignals: {
        roomKey: string;
        fromPeer: string;
        toPeer: string;
        kind: VoiceSignalKind;
        payload: string;
      }[] = [];

      for (const item of body.signals.slice(0, 40)) {
        if (!item || typeof item !== "object") continue;
        const raw = item as { toPeer?: unknown; kind?: unknown; payload?: unknown };
        if (!isValidPeerId(raw.toPeer)) continue;
        if (typeof raw.kind !== "string" || !ALLOWED_KINDS.has(raw.kind as VoiceSignalKind)) {
          continue;
        }
        const payload = typeof raw.payload === "string" ? raw.payload : "";
        if (!payload || payload.length > 48_000) continue;

        validSignals.push({
          roomKey,
          fromPeer: peerId,
          toPeer: raw.toPeer.trim(),
          kind: raw.kind as VoiceSignalKind,
          payload,
        });
      }

      if (validSignals.length > 0) {
        await db.insert(voiceSignals).values(validSignals);
      }
    }

    if (Math.random() < 0.25) {
      await pruneStaleVoiceData();
    }

    const sinceId =
      typeof body.lastSignalId === "number" && Number.isInteger(body.lastSignalId) && body.lastSignalId >= 0
        ? body.lastSignalId
        : 0;

    const [participants, incomingRows] = await Promise.all([
      listRoomParticipants(roomKey),
      db
        .select()
        .from(voiceSignals)
        .where(
          and(
            eq(voiceSignals.roomKey, roomKey),
            eq(voiceSignals.toPeer, peerId),
            gt(voiceSignals.id, sinceId),
          ),
        )
        .orderBy(asc(voiceSignals.id))
        .limit(80),
    ]);

    const maxId =
      incomingRows.length > 0 ? incomingRows[incomingRows.length - 1].id : sinceId;

    return Response.json(
      {
        ok: true,
        room: auth.info,
        participants,
        signals: incomingRows.map((row) => ({
          id: row.id,
          fromPeer: row.fromPeer,
          toPeer: row.toPeer,
          kind: row.kind as VoiceSignalKind,
          payload: row.payload,
        })),
        lastSignalId: maxId,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Voice sync error." }, { status: 500 });
  }
}
