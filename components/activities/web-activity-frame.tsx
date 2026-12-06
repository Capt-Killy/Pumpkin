"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Copy,
  Expand,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Waypoints,
  Zap,
} from "lucide-react";
import { useSettings } from "@/components/providers";
import { activityPlayPath, activityThumbPath, type ActivityMeta } from "@/lib/activities";
import {
  mintFreshMirror,
  writeStoredMirror,
  type ActiveMirror,
} from "@/lib/mirror-client";
import type { Bookmark as BookmarkItem } from "@/lib/types";

type DeliveryMode = "direct" | "tunnel";

export function WebActivityFrame({
  activity,
  mirror,
}: {
  activity: ActivityMeta;
  mirror: ActiveMirror;
}) {
  const router = useRouter();
  const { notify } = useSettings();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [mode, setMode] = useState<DeliveryMode>("direct");
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [srcDocFallback, setSrcDocFallback] = useState<string | null>(null);
  const [shellError, setShellError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [rotating, setRotating] = useState(false);
  const [wide, setWide] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bookmarkedId, setBookmarkedId] = useState<number | null>(null);

  useEffect(() => {
    writeStoredMirror(mirror);
    const win = window as typeof window & { pokiKeysChanged?: Map<string, string> };
    if (!win.pokiKeysChanged) {
      win.pokiKeysChanged = new Map<string, string>();
    }
  }, [mirror]);

  const mirrorPageUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/m/${mirror.code}/activities/${activity.slug}`;
  }, [activity.slug, mirror.code]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/bookmarks", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { bookmarks?: BookmarkItem[] };
        if (cancelled || !data.bookmarks) return;
        const target = `${window.location.origin}/m/${mirror.code}/activities/${activity.slug}`;
        const found = data.bookmarks.find(
          (item) => item.url === target || item.url.endsWith(`/activities/${activity.slug}`),
        );
        setBookmarkedId(found ? found.id : null);
      } catch {
        // optional
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activity.slug, mirror.code]);

  // Load the mirror-verified HTML via JSON fetch and mount as a same-origin Blob document
  // so *.arena.site never sees an iframe navigation without an Arena referer.
  useEffect(() => {
    if (mode !== "direct") {
      setBlobUrl(null);
      setSrcDocFallback(null);
      setShellError(null);
      setLoading(true);
      const fallbackTimer = setTimeout(() => setLoading(false), 2600);
      return () => clearTimeout(fallbackTimer);
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setLoading(true);
    setShellError(null);

    const dismissTimer = setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, 2600);

    (async () => {
      try {
        const res = await fetch(
          `/api/play/${encodeURIComponent(activity.slug)}?m=${encodeURIComponent(mirror.code)}&mode=json`,
          { cache: "no-store" },
        );
        const data = (await res.json()) as {
          ok?: boolean;
          html?: string;
          error?: string;
        };
        if (cancelled) return;

        if (!res.ok || !data.ok || !data.html) {
          setShellError(data.error ?? "Could not unlock mirror shell");
          setLoading(false);
          return;
        }

        try {
          const blob = new Blob([data.html], { type: "text/html; charset=utf-8" });
          createdBlobUrl = URL.createObjectURL(blob);
          setSrcDocFallback(null);
          setBlobUrl(createdBlobUrl);
        } catch {
          setBlobUrl(null);
          setSrcDocFallback(data.html);
        }
      } catch {
        if (!cancelled) {
          setMode("tunnel");
        }
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(dismissTimer);
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [activity.slug, mirror.code, mode, reloadKey]);

  const tunnelSrc = useMemo(
    () => activityPlayPath(activity, mirror.code),
    [activity, mirror.code],
  );

  const toggleFullscreen = async () => {
    const node = containerRef.current;
    if (!node) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await node.requestFullscreen();
        setTimeout(() => iframeRef.current?.focus(), 150);
      }
    } catch {
      setWide((prev) => !prev);
    }
  };

  const rotateMirror = async () => {
    setRotating(true);
    try {
      const fresh = await mintFreshMirror(`${activity.name} mirror`, "/activities");
      if (!fresh) {
        notify("Could not spin up a new mirror");
        setRotating(false);
        return;
      }
      try {
        await navigator.clipboard.writeText(
          `${window.location.origin}/m/${fresh.code}/activities/${activity.slug}`,
        );
        notify(`Switched to mirror /m/${fresh.code} · copied`);
      } catch {
        notify(`Switched to mirror /m/${fresh.code}`);
      }
      router.push(`/m/${fresh.code}/activities/${activity.slug}`);
    } catch {
      setRotating(false);
    }
  };

  const copyMirrorLink = async () => {
    const url =
      mirrorPageUrl || `${window.location.origin}/m/${mirror.code}/activities/${activity.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      notify(`Mirror link /m/${mirror.code} copied`);
    } catch {
      notify("Clipboard unavailable");
    }
  };

  const toggleBookmark = async () => {
    const url =
      mirrorPageUrl || `${window.location.origin}/m/${mirror.code}/activities/${activity.slug}`;
    if (bookmarkedId !== null) {
      const id = bookmarkedId;
      setBookmarkedId(null);
      try {
        await fetch(`/api/bookmarks?id=${id}`, { method: "DELETE" });
        notify("Removed from favorites");
      } catch {
        notify("Could not update favorite");
      }
      return;
    }

    try {
      const response = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, label: `${activity.name} (mirror)` }),
      });
      const data = (await response.json()) as { bookmark?: BookmarkItem; error?: string };
      if (!response.ok || !data.bookmark) {
        notify(data.error ?? "Already in favorites");
        return;
      }
      setBookmarkedId(data.bookmark.id);
      notify(`${activity.name} mirror pinned to favorites`);
    } catch {
      notify("Could not save favorite");
    }
  };

  const thumb = activityThumbPath(activity);

  return (
    <div
      ref={containerRef}
      className={`glass flex flex-col overflow-hidden ${
        isFullscreen ? "h-screen w-screen rounded-none" : "rounded-2xl"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/45 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[0.68rem] font-semibold text-emerald-200">
            <Waypoints className="h-3.5 w-3.5 text-emerald-300" />
            Mirror · <code className="font-mono">/m/{mirror.code}</code>
          </span>
          <button
            type="button"
            onClick={() => setMode((prev) => (prev === "direct" ? "tunnel" : "direct"))}
            title="Switch between Direct Mirror Shell and Server Tunnel"
            className="btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[0.66rem] font-semibold text-pumpkin-50/80"
          >
            <Zap className="h-3 w-3 text-[var(--accent)]" />
            {mode === "direct" ? "Direct CDN" : "Server Tunnel"}
          </button>
          <button
            type="button"
            onClick={() => void copyMirrorLink()}
            className="btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[0.66rem] font-semibold text-pumpkin-50/75"
          >
            <Copy className="h-3 w-3" /> Copy
          </button>
          <button
            type="button"
            onClick={() => void rotateMirror()}
            disabled={rotating}
            title="Spin up a brand-new mirror link for this session"
            className="btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[0.66rem] font-semibold text-pumpkin-50/75 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${rotating ? "animate-spin" : ""}`} />
            New mirror
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleBookmark}
            title={bookmarkedId !== null ? "Remove from favorites" : "Pin mirror to favorites"}
            className={`grid h-8 w-8 place-items-center rounded-lg border transition ${
              bookmarkedId !== null
                ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-white/10 bg-white/[0.04] text-pumpkin-50/65 hover:text-pumpkin-50"
            }`}
          >
            {bookmarkedId !== null ? (
              <BookmarkCheck className="h-3.5 w-3.5" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setReloadKey((prev) => prev + 1)}
            title="Reload mirror session"
            aria-label="Reload mirror session"
            className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-pumpkin-50/65 transition hover:text-pumpkin-50"
          >
            <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          {!isFullscreen ? (
            <button
              type="button"
              onClick={() => setWide((prev) => !prev)}
              title={wide ? "Standard size" : "Theater size"}
              aria-label="Toggle theater size"
              className={`hidden h-8 w-8 place-items-center rounded-lg border transition sm:grid ${
                wide
                  ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-white/10 bg-white/[0.04] text-pumpkin-50/65 hover:text-pumpkin-50"
              }`}
            >
              {wide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          ) : null}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="btn-accent flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.68rem] font-bold"
          >
            <Expand className="h-3.5 w-3.5" />
            {isFullscreen ? "Exit" : "Fullscreen"}
          </button>
        </div>
      </div>

      <div
        onClick={() => {
          setLoading(false);
          iframeRef.current?.focus();
        }}
        className={`relative w-full bg-[#070504] ${
          isFullscreen
            ? "min-h-0 flex-1"
            : wide
              ? "h-[680px] sm:h-[740px]"
              : "h-[480px] sm:h-[580px]"
        }`}
      >
        {shellError ? (
          <div className="grid h-full place-items-center p-6 text-center">
            <div className="max-w-sm space-y-3 rounded-2xl border border-red-400/30 bg-black/50 p-5">
              <p className="text-sm font-bold text-pumpkin-50">{shellError}</p>
              <p className="text-xs text-pumpkin-50/55">
                This mirror link may have been retired. Spin up a fresh mirror to continue.
              </p>
              <button
                type="button"
                onClick={() => void rotateMirror()}
                className="btn-accent rounded-xl px-4 py-2 text-xs font-bold"
              >
                Forge fresh mirror
              </button>
            </div>
          </div>
        ) : mode === "direct" ? (
          blobUrl ? (
            <iframe
              ref={iframeRef}
              key={`blob-${blobUrl}`}
              src={blobUrl}
              title={activity.name}
              allow="fullscreen; autoplay; gamepad; pointer-lock; clipboard-read; clipboard-write"
              sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-modals allow-orientation-lock allow-downloads"
              allowFullScreen
              onLoad={() => {
                setLoading(false);
                iframeRef.current?.focus();
              }}
              className="h-full w-full border-0 bg-black"
            />
          ) : srcDocFallback ? (
            <iframe
              ref={iframeRef}
              key={`srcdoc-${reloadKey}`}
              srcDoc={srcDocFallback}
              title={activity.name}
              allow="fullscreen; autoplay; gamepad; pointer-lock; clipboard-read; clipboard-write"
              sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-modals allow-orientation-lock allow-downloads"
              allowFullScreen
              onLoad={() => {
                setLoading(false);
                iframeRef.current?.focus();
              }}
              className="h-full w-full border-0 bg-black"
            />
          ) : null
        ) : (
          <iframe
            ref={iframeRef}
            key={`tunnel-${tunnelSrc}-${reloadKey}`}
            src={tunnelSrc}
            title={activity.name}
            allow="fullscreen; autoplay; gamepad; pointer-lock; clipboard-read; clipboard-write"
            sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-modals allow-orientation-lock allow-downloads"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            onLoad={() => {
              setLoading(false);
              iframeRef.current?.focus();
            }}
            className="h-full w-full border-0 bg-black"
          />
        )}

        {loading && !shellError ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090605]/85 backdrop-blur-sm">
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumb}
                alt=""
                className="h-20 w-20 rounded-2xl border border-white/15 object-cover shadow-2xl"
              />
            ) : (
              <span className="text-4xl">{activity.emoji}</span>
            )}
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3.5 py-1.5 text-xs font-semibold text-pumpkin-50">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
              Loading {activity.name} via mirror /m/{mirror.code}…
            </div>
          </div>
        ) : null}
      </div>

      {!isFullscreen ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/35 px-3.5 py-2 text-[0.66rem] text-pumpkin-50/45">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Mirror-only shell (/m/{mirror.code} · {mode === "direct" ? "direct CDN" : "server tunnel"}) ·
            saves stay on your profile
          </span>
          <span className="truncate text-pumpkin-50/55">
            Click inside the screen if keyboard controls aren&apos;t focused
          </span>
        </div>
      ) : null}
    </div>
  );
}
