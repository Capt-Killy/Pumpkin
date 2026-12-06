import Link from "next/link";
import { ArrowLeft, ArrowRight, Bookmark, Clock, LayoutGrid, Waypoints } from "lucide-react";
import { ActivityPlayer } from "@/components/activities/activity-player";
import {
  ACTIVITIES,
  FEATURED_ACTIVITIES,
  activityThumbPath,
  type ActivityMeta,
} from "@/lib/activities";
import type { ActiveMirror } from "@/lib/mirror-client";

export function ActivityDetailView({
  activity,
  mirror,
}: {
  activity: ActivityMeta;
  mirror?: ActiveMirror | null;
}) {
  const sameCategory = ACTIVITIES.filter(
    (item) => item.slug !== activity.slug && item.category === activity.category,
  );
  const fallbackPool = FEATURED_ACTIVITIES.filter(
    (item) =>
      item.slug !== activity.slug && !sameCategory.some((existing) => existing.slug === item.slug),
  );
  const others = [...sameCategory, ...fallbackPool].slice(0, 8);
  const thumb = activityThumbPath(activity);

  const catalogHref = mirror ? `/m/${mirror.code}/activities` : "/activities";
  const itemHref = (slug: string) =>
    mirror ? `/m/${mirror.code}/activities/${slug}` : `/activities/${slug}`;

  return (
    <div className="space-y-4">
      <section className="glass relative overflow-hidden rounded-[26px] p-5 sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full opacity-25 blur-[80px]"
          style={{ background: activity.accent }}
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumb}
                alt={activity.name}
                className="h-14 w-14 shrink-0 rounded-2xl border border-white/15 bg-black/40 object-cover shadow-lg"
              />
            ) : (
              <span
                className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border text-3xl"
                style={{ borderColor: `${activity.accent}55`, background: `${activity.accent}1f` }}
              >
                {activity.emoji}
              </span>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-black tracking-tight text-pumpkin-50">
                  {activity.name}
                </h2>
                <span
                  className="rounded-full px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider"
                  style={{ background: `${activity.accent}22`, color: activity.accent }}
                >
                  {activity.category}
                </span>
                {mirror ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[0.58rem] font-semibold text-emerald-200">
                    <Waypoints className="h-2.5 w-2.5" /> /m/{mirror.code}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider text-amber-200">
                    mirror required
                  </span>
                )}
              </div>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-pumpkin-50/50">
                {activity.description}
              </p>
            </div>
          </div>
          <Link
            href={catalogHref}
            className="btn-ghost flex shrink-0 items-center gap-1.5 self-start rounded-lg px-2.5 py-1.5 text-[0.7rem] font-semibold text-pumpkin-50/70"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All {ACTIVITIES.length} titles
          </Link>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_270px]">
        <ActivityPlayer slug={activity.slug} mirror={mirror} />

        <aside className="space-y-3">
          <div className="glass rounded-2xl p-4">
            <p className="section-label flex items-center gap-1.5">
              <LayoutGrid className="h-3 w-3" /> controls
            </p>
            <p className="mt-2 text-[0.74rem] leading-relaxed text-pumpkin-50/60">
              {activity.controls}
            </p>
            <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-[0.66rem] text-pumpkin-50/40">
              <Waypoints className="h-3 w-3 shrink-0 text-[var(--accent)]" />
              Runs exclusively through /m/ mirrors
            </div>
            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-[0.66rem] text-pumpkin-50/40">
              <Clock className="h-3 w-3 shrink-0" />
              Progress &amp; high scores saved locally
            </div>
            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-[0.66rem] text-pumpkin-50/40">
              <Bookmark className="h-3 w-3 shrink-0" />
              Pin mirror link to favorites
            </div>
          </div>

          <div className="glass rounded-2xl p-4">
            <p className="section-label">more in {activity.category.toLowerCase()}</p>
            <ul className="mt-2.5 space-y-1.5">
              {others.map((item) => {
                const itemThumb = activityThumbPath(item);
                return (
                  <li key={item.slug}>
                    <Link
                      href={itemHref(item.slug)}
                      className="group flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[0.74rem] text-pumpkin-50/65 transition hover:bg-white/5 hover:text-pumpkin-50"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {itemThumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={itemThumb}
                            alt=""
                            loading="lazy"
                            className="h-6 w-6 shrink-0 rounded-md border border-white/10 object-cover"
                          />
                        ) : (
                          <span aria-hidden="true">{item.emoji}</span>
                        )}
                        <span className="truncate">{item.name}</span>
                      </span>
                      <ArrowRight className="h-3 w-3 shrink-0 text-pumpkin-50/25 transition group-hover:text-[var(--accent)]" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
