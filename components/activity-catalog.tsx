"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import {
  ArrowRight,
  Dices,
  Flame,
  Loader2,
  Play,
  Search,
  Sparkles,
  Waypoints,
  X,
} from "lucide-react";
import {
  ACTIVITIES,
  ACTIVITY_CATEGORIES,
  FEATURED_ACTIVITIES,
  activityThumbPath,
} from "@/lib/activities";
import { useSiteAdmin } from "@/components/site-admin-provider";
import { ensureActiveMirror, readStoredMirror, writeStoredMirror } from "@/lib/mirror-client";
import type { MirrorRecord } from "@/lib/types";

export function ActivityCatalog({
  mirrorCode,
  defaultMirrorCode,
}: {
  mirrorCode?: string;
  defaultMirrorCode?: string;
}) {
  const router = useRouter();
  const { siteConfig } = useSiteAdmin();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof ACTIVITY_CATEGORIES)[number]>("All");
  const [storedCode, setStoredCode] = useState<string | null>(
    mirrorCode ?? defaultMirrorCode ?? null,
  );
  const [launchingSlug, setLaunchingSlug] = useState<string | null>(null);

  useEffect(() => {
    if (mirrorCode) {
      setStoredCode(mirrorCode);
      return;
    }

    let cancelled = false;
    (async () => {
      const saved = readStoredMirror();
      try {
        const res = await fetch("/api/mirrors", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { mirrors?: MirrorRecord[] };
        if (cancelled) return;
        const list = data.mirrors ?? [];
        if (saved && list.some((item) => item.code === saved.code)) {
          setStoredCode(saved.code);
          return;
        }
        if (list.length > 0) {
          writeStoredMirror({ code: list[0].code, label: list[0].label });
          setStoredCode(list[0].code);
          return;
        }
        writeStoredMirror(null);
        setStoredCode(defaultMirrorCode ?? null);
      } catch {
        if (!cancelled && saved) setStoredCode(saved.code);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [defaultMirrorCode, mirrorCode]);

  const effectiveCode = mirrorCode || storedCode || defaultMirrorCode || null;

  const disabledSet = useMemo(
    () => new Set(siteConfig.disabledSlugs),
    [siteConfig.disabledSlugs],
  );

  const visibleActivities = useMemo(
    () => ACTIVITIES.filter((item) => !disabledSet.has(item.slug)),
    [disabledSet],
  );

  const visibleFeatured = useMemo(
    () => FEATURED_ACTIVITIES.filter((item) => !disabledSet.has(item.slug)),
    [disabledSet],
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return visibleActivities.filter((activity) => {
      const inCategory =
        category === "All"
          ? true
          : category === "Popular"
            ? Boolean(activity.featured)
            : category === "Originals"
              ? Boolean(activity.builtin)
              : activity.category === category;
      const inSearch =
        !term ||
        activity.name.toLowerCase().includes(term) ||
        activity.tagline.toLowerCase().includes(term) ||
        activity.description.toLowerCase().includes(term) ||
        activity.category.toLowerCase().includes(term);
      return inCategory && inSearch;
    });
  }, [category, query, visibleActivities]);

  const hrefFor = (slug: string) =>
    effectiveCode ? `/m/${effectiveCode}/activities/${slug}` : `/activities/${slug}`;

  const launchThroughMirror = async (slug: string, event?: MouseEvent) => {
    if (effectiveCode) return; // Already points directly at a verified /m/[code]/activities/[slug] URL
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)) {
      return;
    }
    event?.preventDefault();
    setLaunchingSlug(slug);
    try {
      const resolved = await ensureActiveMirror("/activities");
      if (resolved) {
        setStoredCode(resolved.code);
        router.push(`/m/${resolved.code}/activities/${slug}`);
        return;
      }
      router.push(`/activities/${slug}`);
    } catch {
      router.push(`/activities/${slug}`);
    }
  };

  const launchRandom = async () => {
    const pool = filtered.length > 0 ? filtered : ACTIVITIES;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    if (effectiveCode) {
      router.push(`/m/${effectiveCode}/activities/${pick.slug}`);
      return;
    }
    await launchThroughMirror(pick.slug);
  };

  const showFeaturedShelf = category === "All" && !query.trim();

  return (
    <div className="space-y-5">
      <div className="glass rounded-2xl p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-2 lg:max-w-md">
            <Search className="h-3.5 w-3.5 shrink-0 text-pumpkin-50/40" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${ACTIVITIES.length} titles (Slope, Retro Bowl, Tetris, Cuphead…)`}
              aria-label="Search library"
              className="w-full bg-transparent text-xs text-pumpkin-50 outline-none placeholder:text-pumpkin-50/35"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="text-pumpkin-50/40 hover:text-pumpkin-50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[0.68rem] text-pumpkin-50/45">
              Showing <strong className="text-pumpkin-50">{filtered.length}</strong> of{" "}
              {visibleActivities.length}
            </span>
            <button
              type="button"
              onClick={() => void launchRandom()}
              disabled={launchingSlug !== null}
              className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-60"
            >
              <Dices className="h-3.5 w-3.5" />
              Random via mirror
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {ACTIVITY_CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={`rounded-full border px-3 py-1 text-[0.7rem] font-semibold transition ${
                category === item
                  ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
                  : "border-white/10 bg-white/[0.03] text-pumpkin-50/55 hover:text-pumpkin-50"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {showFeaturedShelf ? (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <p className="section-label flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-[var(--accent)]" /> most played hits
            </p>
            <button
              type="button"
              onClick={() => setCategory("Popular")}
              className="text-[0.68rem] font-semibold text-[var(--accent)] hover:underline"
            >
              View all {FEATURED_ACTIVITIES.length} popular →
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {FEATURED_ACTIVITIES.slice(0, 12).map((activity) => {
              const thumb = activityThumbPath(activity);
              const isLaunching = launchingSlug === activity.slug;
              return (
                <Link
                  key={activity.slug}
                  href={hrefFor(activity.slug)}
                  onClick={(event) => void launchThroughMirror(activity.slug, event)}
                  className="glass panel-hover group relative flex flex-col overflow-hidden rounded-2xl"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-black/50">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt={activity.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-3xl">
                        {activity.emoji}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                    <span
                      className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[0.55rem] font-bold uppercase tracking-wider backdrop-blur-md"
                      style={{ background: "rgba(10,7,5,0.72)", color: activity.accent }}
                    >
                      {activity.category}
                    </span>
                    <span className="absolute bottom-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-[var(--accent)] text-[#1b0c02] opacity-90 shadow-lg transition group-hover:scale-110">
                      {isLaunching ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      )}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <h3 className="truncate text-xs font-bold text-pumpkin-50">{activity.name}</h3>
                    <p className="mt-0.5 truncate text-[0.65rem] text-pumpkin-50/45">
                      {activity.tagline}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((activity) => {
          const thumb = activityThumbPath(activity);
          const isLaunching = launchingSlug === activity.slug;
          return (
            <Link
              key={activity.slug}
              href={hrefFor(activity.slug)}
              onClick={(event) => void launchThroughMirror(activity.slug, event)}
              className="glass panel-hover group relative flex flex-col justify-between overflow-hidden rounded-2xl p-3.5"
            >
              <div
                className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full opacity-20 blur-2xl transition group-hover:opacity-40"
                style={{ background: activity.accent }}
              />
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb}
                      alt={activity.name}
                      loading="lazy"
                      className="h-14 w-14 shrink-0 rounded-xl border border-white/15 bg-black/40 object-cover shadow-md transition duration-200 group-hover:scale-105"
                    />
                  ) : (
                    <span
                      className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border text-2xl"
                      style={{
                        borderColor: `${activity.accent}55`,
                        background: `${activity.accent}1f`,
                      }}
                    >
                      {activity.emoji}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-pumpkin-50">{activity.name}</h3>
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[0.55rem] font-bold uppercase tracking-wider"
                        style={{ background: `${activity.accent}22`, color: activity.accent }}
                      >
                        {activity.category}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[0.72rem] leading-relaxed text-pumpkin-50/50">
                      {activity.tagline}
                    </p>
                  </div>
                </div>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-black/30 text-pumpkin-50/40 transition group-hover:border-[var(--accent-line)] group-hover:text-[var(--accent)]">
                  {isLaunching ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                </span>
              </div>

              <div className="relative mt-3 flex items-center justify-between border-t border-white/[0.07] pt-2.5 text-[0.62rem] text-pumpkin-50/40">
                <span className="flex items-center gap-1.5">
                  {activity.builtin ? (
                    <>
                      <Sparkles className="h-3 w-3 text-[var(--accent)]" /> original · mirror only
                    </>
                  ) : (
                    <>
                      <Waypoints className="h-3 w-3 text-[var(--accent)]" /> mirror only ·{" "}
                      {effectiveCode ? `/m/${effectiveCode}` : "auto-mirror"}
                    </>
                  )}
                </span>
                <span className="flex items-center gap-1 font-semibold text-pumpkin-50/60 transition group-hover:text-[var(--accent)]">
                  Open in mirror <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="glass rounded-2xl px-4 py-10 text-center text-sm text-pumpkin-50/45">
          Nothing matched “{query}”. Try clearing the filter or hit Random via mirror.
        </div>
      ) : null}
    </div>
  );
}
