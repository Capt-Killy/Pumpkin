import { and, eq, gte, ne } from "drizzle-orm";
import { db } from "@/db";
import { voiceParticipants, voiceSignals } from "@/db/schema";
import { isTrustedOrigin } from "@/lib/auth";
import {
  activeCutoffDate,
  clearRoomRingsIfEmpty,
  isValidPeerId,
} from "@/lib/voice";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { peerId?: unknown; roomKey?: unknown };
    if (!isValidPeerId(body.peerId)) {
      return Response.json({ error: "Invalid peer identifier." }, { status: 400 });
    }
    const peerId = body.peerId.trim();

    const [existing] = await db
      .select({ roomKey: voiceParticipants.roomKey })
      .from(voiceParticipants)
      .where(eq(voiceParticipants.peerId, peerId))
      .limit(1);

    const roomKey =
      existing?.roomKey ?? (typeof body.roomKey === "string" ? body.roomKey.trim() : "");

    await db.delete(voiceParticipants).where(eq(voiceParticipants.peerId, peerId));

    if (roomKey) {
      const cutoff = activeCutoffDate();
      const remaining = await db
        .select({ peerId: voiceParticipants.peerId })
        .from(voiceParticipants)
        .where(
          and(
            eq(voiceParticipants.roomKey, roomKey),
            ne(voiceParticipants.peerId, peerId),
            gte(voiceParticipants.lastSeenAt, cutoff),
          ),
        );

      if (remaining.length > 0) {
        await db.insert(voiceSignals).values(
          remaining.map((peer) => ({
            roomKey,
            fromPeer: peerId,
            toPeer: peer.peerId,
            kind: "bye",
            payload: "{}",
          })),
        );
      }

      await clearRoomRingsIfEmpty(roomKey);
    }

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
