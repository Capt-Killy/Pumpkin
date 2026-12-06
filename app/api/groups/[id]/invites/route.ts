import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { groupInvites } from "@/db/schema";
import { getSessionUser, isTrustedOrigin } from "@/lib/auth";
import { loadGroupForMember } from "@/lib/groups";

export const dynamic = "force-dynamic";

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function makeCode(length = 9) {
  const bytes = randomBytes(length);
  let code = "";
  for (let index = 0; index < length; index += 1) code += ALPHABET[bytes[index] % ALPHABET.length];
  return code;
}

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }
  const session = await getSessionUser();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });

  const { id } = await params;
  const groupId = Number(id);
  const access = await loadGroupForMember(groupId, session.user.id);
  if (!access) return Response.json({ error: "Group not found." }, { status: 404 });

  try {
    const existing = await db
      .select()
      .from(groupInvites)
      .where(and(eq(groupInvites.groupId, groupId), eq(groupInvites.createdBy, session.user.id)))
      .limit(1);

    if (existing[0]) {
      return Response.json({ code: existing[0].code, uses: existing[0].uses, reused: true });
    }

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = makeCode();
      try {
        const [created] = await db
          .insert(groupInvites)
          .values({ code, groupId, createdBy: session.user.id })
          .returning();
        return Response.json({ code: created.code, uses: created.uses, reused: false });
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!message.includes("duplicate key")) throw error;
      }
    }
    return Response.json({ error: "Could not create an invite link." }, { status: 500 });
  } catch {
    return Response.json({ error: "Could not create an invite link." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }
  const session = await getSessionUser();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });

  const { id } = await params;
  const groupId = Number(id);
  const access = await loadGroupForMember(groupId, session.user.id);
  if (!access) return Response.json({ error: "Group not found." }, { status: 404 });

  try {
    await db
      .delete(groupInvites)
      .where(and(eq(groupInvites.groupId, groupId), eq(groupInvites.createdBy, session.user.id)));
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Could not revoke the invite." }, { status: 500 });
  }
}

export async function GET(_request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) return Response.json({ invites: [] });
  const { id } = await params;
  const groupId = Number(id);
  const access = await loadGroupForMember(groupId, session.user.id);
  if (!access) return Response.json({ invites: [] });

  const rows = await db.select().from(groupInvites).where(eq(groupInvites.groupId, groupId));
  return Response.json({
    invites: rows.map((row) => ({ code: row.code, uses: row.uses, mine: row.createdBy === session.user.id })),
  });
}
