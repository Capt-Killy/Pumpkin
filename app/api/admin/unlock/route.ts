import {
  adminCookie,
  createAdminSession,
  readSiteConfig,
  verifyAdminPasscode,
} from "@/lib/admin";
import { cookiePolicy, getSessionUser, isTrustedOrigin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return Response.json({ error: "Blocked cross-site request." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { code?: unknown };
    const code = typeof body.code === "string" ? body.code : "";

    if (!verifyAdminPasscode(code)) {
      return Response.json(
        { ok: false, error: "Invalid administrator code." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const userSession = await getSessionUser();
    const [adminSession, config] = await Promise.all([
      createAdminSession(userSession?.user.id ?? null),
      readSiteConfig(),
    ]);
    const policy = cookiePolicy(request);

    const response = Response.json(
      {
        ok: true,
        admin: true,
        token: adminSession.token,
        expiresAt: adminSession.expiresAt.toISOString(),
        config,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.headers.append("Set-Cookie", adminCookie(adminSession.token, policy));
    return response;
  } catch {
    return Response.json({ error: "Could not unlock administrator mode." }, { status: 500 });
  }
}
