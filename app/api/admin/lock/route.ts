import { clearAdminCookie, destroyAdminSession } from "@/lib/admin";
import { cookiePolicy, isTrustedOrigin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  await destroyAdminSession(request, body);
  const policy = cookiePolicy(request);
  const response = Response.json(
    { ok: true, admin: false },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.headers.append("Set-Cookie", clearAdminCookie(policy));
  return response;
}
