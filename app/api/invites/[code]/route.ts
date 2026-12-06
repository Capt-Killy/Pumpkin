import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { groupInvites, groupMembers, groups } from "@/db/schema";
import { getSessionUser, isTrustedOrigin } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };

async function preview(code: string) {
  const [row] = await db
    .select({
      inviteId: groupInvites.id,
      groupId: groups.id,
      name: groups.name,
      createdBy: groups.createdBy,
      members: sql<number>`(select count(*) from group_members gm where gm.group_id = ${groups.id})`,
    })
    .from(groupInvites)
    .innerJoin(groups, eq(groupInvites.groupId, groups.id))
    .where(eq(groupInvites.code, code))
    .limit(1);
  return row ?? null;
}

export async function GET(_request: Request, { params }: Params) {
  const { code } = await params;
  try {
    const row = await preview(code);
    if (!row) return Response.json({ valid: false }, { status: 404 });
    const session = await getSessionUser();
    let alreadyMember = false;
    if (session) {
      const [member] = await db
        .select({ id: groupMembers.id })
        .from(groupMembers)
        .where(sql`${groupMembers.groupId} = ${row.groupId} and ${groupMembers.userId} = ${session.user.id}`)
        .limit(1);
      alreadyMember = Boolean(member);
    }
    return Response.json({
      valid: true,
      group: { id: row.groupId, name: row.name, members: Number(row.members) },
      signedIn: Boolean(session),
      alreadyMember,
    });
  } catch {
    return Response.json({ valid: false }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Params) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }
  const session = await getSessionUser();
  if (!session) {
    return Response.json(
      { error: "Sign in or create an account to join this group.", needAccount: true },
      { status: 401 },
    );
  }

  const { code } = await params;
  try {
    const row = await preview(code);
    if (!row) return Response.json({ error: "That invite link is not valid." }, { status: 404 });

    const [existing] = await db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(
        sql`${groupMembers.groupId} = ${row.groupId} and ${groupMembers.userId} = ${session.user.id}`,
      )
      .limit(1);

    if (!existing) {
      await db.insert(groupMembers).values({ groupId: row.groupId, userId: session.user.id, role: "member" });
      await db
        .update(groupInvites)
        .set({ uses: sql`${groupInvites.uses} + 1` })
        .where(eq(groupInvites.id, row.inviteId));
    }

    return Response.json({ ok: true, groupId: row.groupId, name: row.name, alreadyMember: Boolean(existing) });
  } catch {
    return Response.json({ error: "Could not join that group." }, { status: 500 });
  }
}
