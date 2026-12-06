import {
  collectAdminCandidateTokens,
  getAdminSession,
  readSiteConfig,
} from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const [config, candidates, adminSession] = await Promise.all([
    readSiteConfig(),
    collectAdminCandidateTokens(request),
    getAdminSession(request),
  ]);

  return Response.json(
    {
      config,
      admin: Boolean(adminSession),
      tokenProvided: candidates.length > 0,
      token: adminSession ? adminSession.token : undefined,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
