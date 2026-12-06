import Link from "next/link";
import { notFound } from "next/navigation";
import { Compass, Sparkles } from "lucide-react";
import { ActivityCatalog } from "@/components/activity-catalog";
import { MirrorCatalogBar } from "@/components/activities/mirror-gate";
import { ACTIVITIES } from "@/lib/activities";
import { resolveMirror } from "@/lib/mirror-server";

export const dynamic = "force-dynamic";

export default async function MirrorActivitiesPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const mirror = await resolveMirror(code, true);
  if (!mirror) notFound();

  const originalsCount = ACTIVITIES.filter((item) => item.builtin).length;
  const webHitsCount = ACTIVITIES.length - originalsCount;

  return (
    <div className="space-y-4">
      <MirrorCatalogBar activeMirror={{ code: mirror.code, label: mirror.label }} />

      <section className="glass relative overflow-hidden rounded-[26px] p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[var(--accent-glow)] opacity-25 blur-[80px]" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="accent-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.18em]">
              <Sparkles className="h-3 w-3" /> {webHitsCount} popular hits · {originalsCount} originals
            </span>
            <h2 className="mt-3 text-2xl font-black tracking-tight text-pumpkin-50 sm:text-3xl">
              Unlocked inside /m/{mirror.code}
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-pumpkin-50/50">
              All {ACTIVITIES.length} titles are unlocked on this mirror address. Pick any card or
              roll a random title to launch directly inside{" "}
              <code className="font-mono text-pumpkin-50/80">/m/{mirror.code}</code>.
            </p>
          </div>
          <Link
            href={`/m/${mirror.code}`}
            className="btn-ghost flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-pumpkin-50/80"
          >
            <Compass className="h-4 w-4 text-[var(--accent)]" />
            Mirror browser
          </Link>
        </div>
      </section>

      <ActivityCatalog mirrorCode={mirror.code} />
    </div>
  );
}
