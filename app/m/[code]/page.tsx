import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Compass, LayoutGrid, Waypoints } from "lucide-react";
import { BrowserWorkbench } from "@/components/browser-workbench";
import { ACTIVITIES } from "@/lib/activities";
import { resolveMirror } from "@/lib/mirror-server";
import { isSafeHttpUrl } from "@/lib/settings";

export const dynamic = "force-dynamic";

type MirrorSearchParams = { url?: string | string[] };

export default async function MirrorPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<MirrorSearchParams>;
}) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const mirror = await resolveMirror(code, true);
  if (!mirror) notFound();

  const rawUrl = Array.isArray(sp.url) ? sp.url[0] : sp.url;
  const initialUrl = rawUrl && isSafeHttpUrl(rawUrl) ? rawUrl : null;

  if (mirror.target === "/activities" && !initialUrl) {
    redirect(`/m/${mirror.code}/activities`);
  }
  if (mirror.target === "/youtube" && !initialUrl) {
    redirect(`/m/${mirror.code}/youtube`);
  }

  return (
    <div className="space-y-4">
      <section className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Waypoints className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-bold text-pumpkin-50">{mirror.label}</p>
            <p className="font-mono text-[0.66rem] text-pumpkin-50/40">
              /m/{mirror.code} · {mirror.visits + 1} visit{mirror.visits + 1 === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-line)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-[0.7rem] font-semibold text-pumpkin-50">
            <Compass className="h-3.5 w-3.5 text-[var(--accent)]" /> Browser
          </span>
          <Link
            href={`/m/${mirror.code}/activities`}
            className="btn-ghost flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.7rem] font-semibold text-pumpkin-50/80"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent)]" />
            Activities ({ACTIVITIES.length})
          </Link>
        </div>
      </section>

      <BrowserWorkbench
        initialUrl={initialUrl}
        mirror={{ code: mirror.code, label: mirror.label }}
      />
    </div>
  );
}
