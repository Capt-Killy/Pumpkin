import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { voiceCallRings } from "@/db/schema";
import { getSessionUser, isTrustedOrigin } from "@/lib/auth";
import { authorizeVoiceRoom, emitCallRings, resolveCallerIdentity } from "@/lib/voice";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }

  const session = await getSessionUser();
  if (!session) {
    return Response.json({ error: "Sign in first." }, { status: 401 });
  }
  const me = session.user.id;

  try {
    const body = (await request.json()) as {
      action?: unknown;
      roomKey?: unknown;
    };
    const action = typeof body.action === "string" ? body.action : "";
    const rawRoomKey = typeof body.roomKey === "string" ? body.roomKey.trim() : "";

    if (!rawRoomKey) {
      return Response.json({ error: "Missing room key." }, { status: 400 });
    }

    if (action === "decline") {
      await db
        .update(voiceCallRings)
        .set({ status: "declined" })
        .where(
          and(
            eq(voiceCallRings.roomKey, rawRoomKey),
            eq(voiceCallRings.targetUserId, me),
            eq(voiceCallRings.status, "ringing"),
          ),
        );
      return Response.json({ ok: true });
    }

    if (action === "ring") {
      const auth = await authorizeVoiceRoom(rawRoomKey, me);
      if (!auth.ok) {
        return Response.json({ error: auth.error }, { status: auth.status });
      }
      if (auth.info.scope === "dm" || auth.info.scope === "group") {
        const identity = await resolveCallerIdentity(me);
        const label =
          auth.info.scope === "dm"
            ? `${identity.displayName} is calling you`
            : `${auth.info.label} group call`;
        await emitCallRings({
          roomKey: auth.info.roomKey,
          scope: auth.info.scope,
          callerId: me,
          label,
          partnerId: auth.partnerId,
          groupId: auth.groupId,
        });
      }
      return Response.json({ ok: true });
    }

    return Response.json({ error: "Unknown ring action." }, { status: 400 });
  } catch {
    return Response.json({ error: "Could not update call ring." }, { status: 500 });
  }
}
