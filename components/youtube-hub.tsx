"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  Radio,
  Search,
  Tv,
  X,
} from "lucide-react";
import { useSettings } from "@/components/providers";
import {
  YOUTUBE_URL,
  extractYouTubeVideoId,
  toYouTubeEmbedUrl,
} from "@/lib/constants";
import type { Bookmark as BookmarkItem } from "@/lib/types";

type VideoItem = {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  published: string;
  thumbnail: string;
};

const YOUTUBE_CATEGORIES = [
  { id: "trending", label: "🔥 Trending" },
  { id: "lofi", label: "🎧 Lo-Fi" },
  { id: "music", label: "🎵 Music" },
  { id: "comedy", label: "😂 Comedy" },
  { id: "sports", label: "🏀 Sports" },
  { id: "tech", label: "💻 Tech" },
  { id: "science", label: "🚀 Science" },
] as const;

function extractMirrorCode(pathname: string): string | null {
  const m = pathname.match(/^\/m\/([^/]+)/);
  return m ? m[1] : null;
}

export function YouTubeHub({ initialVideoId }: { initialVideoId?: string | null }) {
  const pathname = usePathname();
  const { notify } = useSettings();
  const mirrorCode = extractMirrorCode(pathname);

  const [input, setInput] = useState("");
  const [category, setCategory] = useState<string>("trending");
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [wide, setWide] = useState(false);

  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(() =>
    initialVideoId
      ? {
          id: initialVideoId,
          title: "YouTube Video",
          channel: "YouTube",
          duration: "HD",
          views: "",
          published: "",
          thumbnail: `https://i.ytimg.com/vi/${initialVideoId}/hqdefault.jpg`,
        }
      : null,
  );
  const [autoplay, setAutoplay] = useState(Boolean(initialVideoId));
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/bookmarks", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { bookmarks?: BookmarkItem[] };
        if (!cancelled && data.bookmarks) setBookmarks(data.bookmarks);
      } catch {
        // optional
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadVideos = useCallback(
    async (opts: { q?: string; cat?: string }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (opts.q?.trim()) {
          params.set("q", opts.q.trim());
        } else {
          params.set("category", opts.cat ?? "trending");
        }
        const res = await fetch(`/api/youtube?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { videos?: VideoItem[] };
        const list = data.videos ?? [];
        setVideos(list);
        setActiveVideo((current) => current ?? list[0] ?? null);
      } catch {
        // keep current list
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadVideos({ cat: category });
  }, [category, loadVideos]);

  const handleSearchOrPaste = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      void loadVideos({ cat: category });
      return;
    }

    const directId = extractYouTubeVideoId(trimmed);
    if (directId) {
      const existing = videos.find((v) => v.id === directId);
      setActiveVideo(
        existing ?? {
          id: directId,
          title: "Direct YouTube Video",
          channel: "YouTube",
          duration: "HD",
          views: "",
          published: "",
          thumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
        },
      );
      setAutoplay(true);
      notify("Loaded YouTube video in player");
      return;
    }

    void loadVideos({ q: trimmed });
  };

  const watchUrl = activeVideo
    ? `https://www.youtube.com/watch?v=${activeVideo.id}`
    : YOUTUBE_URL;

  const pumpkinBrowserHref = mirrorCode
    ? `/m/${encodeURIComponent(mirrorCode)}?url=${encodeURIComponent(watchUrl)}`
    : `/browse?url=${encodeURIComponent(watchUrl)}`;

  const youtubeHomeBrowserHref = mirrorCode
    ? `/m/${encodeURIComponent(mirrorCode)}?url=${encodeURIComponent(YOUTUBE_URL)}`
    : `/browse?url=${encodeURIComponent(YOUTUBE_URL)}`;

  const activeBookmark = useMemo(
    () => bookmarks.find((item) => item.url === watchUrl) ?? null,
    [bookmarks, watchUrl],
  );

  const toggleBookmark = async () => {
    if (!activeVideo) return;
    if (activeBookmark) {
      setBookmarks((prev) => prev.filter((b) => b.id !== activeBookmark.id));
      try {
        await fetch(`/api/bookmarks?id=${activeBookmark.id}`, { method: "DELETE" });
        notify("Removed from favorites");
      } catch {
        notify("Could not remove favorite");
      }
      return;
    }

    try {
      const res = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: watchUrl,
          label: `▶ ${activeVideo.title}`.slice(0, 60),
        }),
      });
      const data = (await res.json()) as { bookmark?: BookmarkItem; error?: string };
      if (!res.ok || !data.bookmark) {
        notify(data.error ?? "Already in favorites");
        return;
      }
      setBookmarks((prev) => [...prev, data.bookmark as BookmarkItem]);
      notify("Saved video to favorites");
    } catch {
      notify("Could not save favorite");
    }
  };

  const copyWatchLink = async () => {
    try {
      await navigator.clipboard.writeText(watchUrl);
      notify("YouTube link copied — paste it in chat or browser");
    } catch {
      notify("Could not copy link");
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Search Bar */}
      <section className="glass relative overflow-hidden rounded-[26px] p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-red-500/20 blur-[85px]" />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400/35 bg-red-500/15 px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.18em] text-red-200">
              <Tv className="h-3 w-3 text-red-400" /> unblocked youtube
            </span>
            <h2 className="mt-3 text-2xl font-black tracking-tight text-pumpkin-50 sm:text-3xl">
              YouTube inside pumpkin
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-pumpkin-50/55">
              Search any video, music stream, or channel—or paste any{" "}
              <code className="font-mono text-pumpkin-50/80">youtube.com</code> /{" "}
              <code className="font-mono text-pumpkin-50/80">youtu.be</code> link to watch directly
              in the privacy-enhanced player with your panic key armed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={youtubeHomeBrowserHref}
              className="btn-ghost flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-pumpkin-50/85"
            >
              <Compass className="h-4 w-4 text-[var(--accent)]" />
              Open in Pumpkin Browser
            </Link>
            <a
              href={YOUTUBE_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="btn-ghost flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-pumpkin-50/70"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              youtube.com
            </a>
          </div>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleSearchOrPaste(input);
          }}
          className="relative mt-4 flex flex-col gap-2 sm:flex-row"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/12 bg-black/50 px-3.5 py-2.5 focus-within:border-[var(--accent-line)]">
            <Search className="h-4 w-4 shrink-0 text-pumpkin-50/40" />
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Search YouTube or paste a youtube.com / youtu.be link…"
              aria-label="Search YouTube or paste video URL"
              className="min-w-0 flex-1 bg-transparent text-sm text-pumpkin-50 outline-none placeholder:text-pumpkin-50/35"
            />
            {input ? (
              <button
                type="button"
                onClick={() => setInput("")}
                aria-label="Clear search"
                className="text-pumpkin-50/40 hover:text-pumpkin-50"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-accent flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
            Search / Play
          </button>
        </form>

        <div className="relative mt-3 flex flex-wrap gap-1.5">
          {YOUTUBE_CATEGORIES.map((item) => {
            const active = !input.trim() && category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setInput("");
                  setCategory(item.id);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
                    : "border-white/10 bg-white/[0.04] text-pumpkin-50/60 hover:text-pumpkin-50"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Unblocked YouTube Theater Player */}
      {activeVideo ? (
        <section className="glass overflow-hidden rounded-2xl border border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/45 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-500/15 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-red-200">
                <Radio className="h-3 w-3 text-red-400" />
                playing
              </span>
              <p className="truncate text-xs font-bold text-pumpkin-50 sm:text-sm">
                {activeVideo.title}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void toggleBookmark()}
                title={activeBookmark ? "Remove from favorites" : "Save video to favorites"}
                className={`grid h-8 w-8 place-items-center rounded-lg border transition ${
                  activeBookmark
                    ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-white/10 bg-white/[0.04] text-pumpkin-50/65 hover:text-pumpkin-50"
                }`}
              >
                {activeBookmark ? (
                  <BookmarkCheck className="h-3.5 w-3.5" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void copyWatchLink()}
                title="Copy YouTube link"
                className="btn-ghost flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[0.68rem] font-semibold text-pumpkin-50/80"
              >
                <Copy className="h-3 w-3" /> Copy
              </button>
              <Link
                href={pumpkinBrowserHref}
                title="Open this video inside Pumpkin Browser"
                className="btn-ghost hidden items-center gap-1 rounded-lg px-2.5 py-1.5 text-[0.68rem] font-semibold text-pumpkin-50/80 sm:flex"
              >
                <Compass className="h-3 w-3 text-[var(--accent)]" /> Browser Tab
              </Link>
              <button
                type="button"
                onClick={() => setWide((prev) => !prev)}
                title={wide ? "Standard size" : "Theater size"}
                aria-label="Toggle theater size"
                className="hidden h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-pumpkin-50/65 transition hover:text-pumpkin-50 sm:grid"
              >
                {wide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div
            className={`relative w-full bg-black ${
              wide ? "aspect-video max-h-[740px]" : "aspect-video max-h-[520px]"
            }`}
          >
            <iframe
              key={`${activeVideo.id}-${autoplay ? "1" : "0"}`}
              src={toYouTubeEmbedUrl(activeVideo.id, autoplay)}
              title={activeVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/35 px-4 py-2.5 text-xs text-pumpkin-50/55">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-pumpkin-50/85">{activeVideo.channel}</span>
              {activeVideo.views ? <span>· {activeVideo.views}</span> : null}
              {activeVideo.published ? <span>· {activeVideo.published}</span> : null}
            </div>
            <a
              href={watchUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 text-[0.7rem] font-semibold text-[var(--accent)] hover:underline"
            >
              Watch on YouTube <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </section>
      ) : null}

      {/* Video Results Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <p className="section-label">
            {input.trim() ? `results for “${input.trim()}”` : `${category} videos`}
          </p>
          <span className="text-[0.68rem] text-pumpkin-50/40">{videos.length} videos</span>
        </div>

        {loading && videos.length === 0 ? (
          <div className="glass flex items-center justify-center gap-2 rounded-2xl py-16 text-xs text-pumpkin-50/45">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
            Loading YouTube videos…
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {videos.map((video) => {
              const selected = activeVideo?.id === video.id;
              return (
                <button
                  key={video.id}
                  type="button"
                  onClick={() => {
                    setActiveVideo(video);
                    setAutoplay(true);
                    window.scrollTo({ top: 180, behavior: "smooth" });
                  }}
                  className={`glass panel-hover group flex flex-col overflow-hidden rounded-2xl text-left transition ${
                    selected ? "border-[var(--accent-line)] ring-1 ring-[var(--accent-line)]" : ""
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-black/60">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={video.thumbnail}
                      alt={video.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <span
                      className={`absolute bottom-2 right-2 rounded-md px-1.5 py-0.5 font-mono text-[0.6rem] font-bold ${
                        video.duration.toUpperCase() === "LIVE"
                          ? "bg-red-600 text-white"
                          : "bg-black/80 text-white/90"
                      }`}
                    >
                      {video.duration}
                    </span>
                    <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100">
                      <span className="grid h-10 w-10 place-items-center rounded-full bg-red-600 text-white shadow-xl">
                        <Play className="h-4 w-4 fill-current" />
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-3">
                    <h3 className="line-clamp-2 text-xs font-bold leading-snug text-pumpkin-50">
                      {video.title}
                    </h3>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[0.65rem] text-pumpkin-50/45">
                      <span className="truncate font-medium text-pumpkin-50/65">
                        {video.channel}
                      </span>
                      {video.views ? <span className="shrink-0">{video.views}</span> : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
