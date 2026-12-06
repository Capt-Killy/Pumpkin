"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Compass, Globe, Sparkles, Star } from "lucide-react";
import { faviconFor, prettyHost } from "@/lib/settings";

export const FAVORITE_GIFS_KEY = "pumpkin.favoriteGifs.v1";

export function readFavoriteGifs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FAVORITE_GIFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteGif(url: string): string[] {
  const current = readFavoriteGifs();
  const next = current.includes(url)
    ? current.filter((item) => item !== url)
    : [url, ...current].slice(0, 40);
  try {
    window.localStorage.setItem(FAVORITE_GIFS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("pumpkin:fav-gifs-changed"));
  } catch {
    // ignore storage errors
  }
  return next;
}

const GIF_TAG_RE = /\[gif\]\(((?:https?:\/\/|\/api\/(?:media|gifs\/image))[^)\s]+)\)/gi;

const TOKEN_RE =
  /(\[gif\]\((?:https?:\/\/|\/api\/(?:media|gifs\/image))[^)\s]+\)|https?:\/\/[^\s<>]+|\/api\/media\/[0-9a-f-]{36}|\/api\/gifs\/image\?url=[^\s<>]+|(?<![@\w/])(?:www\.|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)(?:com|org|net|edu|gov|io|co|gg|tv|me|app|site|dev|xyz|info|uk|ca|au|de|fr|jp)(?:\/[^\s<>]*)?)/gi;

const DIRECT_GIF_URL_RE =
  /(?:\.(?:gif)(?:[?#].*)?$|^https?:\/\/(?:media\d*\.giphy\.com|i\.giphy\.com|media\.tenor\.com|c\.tenor\.com|cdn\.otakugifs\.xyz|fonts\.gstatic\.com\/s\/e\/notoemoji)\/)/i;
const LOCAL_GIF_PATH_RE = /^\/api\/(?:media\/[0-9a-f-]{36}|gifs\/image\?url=.+)$/i;

export type ParsedSegment =
  | { kind: "text"; text: string }
  | { kind: "link"; display: string; url: string }
  | { kind: "gif"; url: string };

function trimTrailingPunctuation(raw: string): { core: string; trailing: string } {
  let core = raw;
  let trailing = "";

  while (core.length > 0) {
    const last = core[core.length - 1];
    if (/[.,!?;:'"]/.test(last)) {
      trailing = last + trailing;
      core = core.slice(0, -1);
      continue;
    }
    if (last === ")") {
      const opens = (core.match(/\(/g) ?? []).length;
      const closes = (core.match(/\)/g) ?? []).length;
      if (closes > opens) {
        trailing = last + trailing;
        core = core.slice(0, -1);
        continue;
      }
    }
    break;
  }

  return { core, trailing };
}

function isAllowedGifUrl(url: string): boolean {
  if (LOCAL_GIF_PATH_RE.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeWebLink(raw: string): string | null {
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
    } catch {
      return null;
    }
  }
  try {
    const u = new URL(`https://${raw}`);
    return u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

export function parseRichMessage(body: string): {
  segments: ParsedSegment[];
  gifs: string[];
  links: string[];
} {
  const segments: ParsedSegment[] = [];
  const gifs: string[] = [];
  const links: string[] = [];

  let cursor = 0;
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_RE.exec(body)) !== null) {
    const start = match.index;
    const full = match[0];

    if (start > cursor) {
      segments.push({ kind: "text", text: body.slice(cursor, start) });
    }

    if (full.toLowerCase().startsWith("[gif](") && full.endsWith(")")) {
      const inner = full.slice(6, -1).trim();
      if (isAllowedGifUrl(inner)) {
        segments.push({ kind: "gif", url: inner });
        if (!gifs.includes(inner)) gifs.push(inner);
      } else {
        segments.push({ kind: "text", text: full });
      }
      cursor = start + full.length;
      continue;
    }

    const { core, trailing } = trimTrailingPunctuation(full);

    if (LOCAL_GIF_PATH_RE.test(core)) {
      segments.push({ kind: "gif", url: core });
      if (!gifs.includes(core)) gifs.push(core);
      if (trailing) segments.push({ kind: "text", text: trailing });
      cursor = start + full.length;
      continue;
    }

    const normalized = normalizeWebLink(core);
    if (!normalized) {
      segments.push({ kind: "text", text: full });
      cursor = start + full.length;
      continue;
    }

    if (DIRECT_GIF_URL_RE.test(normalized)) {
      segments.push({ kind: "gif", url: normalized });
      if (!gifs.includes(normalized)) gifs.push(normalized);
    } else {
      segments.push({ kind: "link", display: core, url: normalized });
      if (!links.includes(normalized)) links.push(normalized);
    }

    if (trailing) {
      segments.push({ kind: "text", text: trailing });
    }
    cursor = start + full.length;
  }

  if (cursor < body.length) {
    segments.push({ kind: "text", text: body.slice(cursor) });
  }

  return { segments, gifs, links };
}

export function summarizeChatPreview(body: string): string {
  const withoutGifs = body.replace(GIF_TAG_RE, "").trim();
  const hadGif = GIF_TAG_RE.test(body) || DIRECT_GIF_URL_RE.test(body.trim());
  GIF_TAG_RE.lastIndex = 0;

  if (hadGif && !withoutGifs) {
    return "🎞️ Sent a GIF";
  }
  if (hadGif && withoutGifs) {
    return `🎞️ ${withoutGifs}`;
  }
  return body;
}

function extractMirrorCode(pathname: string): string | null {
  const m = pathname.match(/^\/m\/([^/]+)/);
  return m ? m[1] : null;
}

function resolvePumpkinDestination(targetUrl: string, pathname: string): {
  href: string;
  isInternalRoute: boolean;
} {
  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.origin === window.location.origin) {
        return {
          href: `${parsed.pathname}${parsed.search}${parsed.hash}` || "/",
          isInternalRoute: true,
        };
      }
    } catch {
      // external
    }
  }

  const mirrorCode = extractMirrorCode(pathname);
  if (mirrorCode) {
    return {
      href: `/m/${encodeURIComponent(mirrorCode)}?url=${encodeURIComponent(targetUrl)}`,
      isInternalRoute: false,
    };
  }

  return {
    href: `/browse?url=${encodeURIComponent(targetUrl)}`,
    isInternalRoute: false,
  };
}

function InlineGifItem({ url }: { url: string }) {
  const [src, setSrc] = useState(url);
  const [retriedProxy, setRetriedProxy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [starred, setStarred] = useState(false);

  useEffect(() => {
    setSrc(url);
    setRetriedProxy(false);
    setFailed(false);
    setStarred(readFavoriteGifs().includes(url));

    const sync = () => setStarred(readFavoriteGifs().includes(url));
    window.addEventListener("pumpkin:fav-gifs-changed", sync);
    return () => window.removeEventListener("pumpkin:fav-gifs-changed", sync);
  }, [url]);

  if (failed) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-[0.68rem] text-pumpkin-50/55">
        <Sparkles className="h-3 w-3 text-[var(--accent)]" /> GIF unavailable
      </span>
    );
  }

  return (
    <div className="group/gif relative my-1 inline-block overflow-hidden rounded-xl border border-white/12 bg-black/50 shadow-lg">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="Animated GIF"
        loading="lazy"
        onError={() => {
          if (!retriedProxy && /^https?:\/\//i.test(src)) {
            setRetriedProxy(true);
            setSrc(`/api/gifs/image?url=${encodeURIComponent(src)}`);
            return;
          }
          setFailed(true);
        }}
        className="block max-h-56 min-h-[72px] w-auto max-w-full object-contain sm:max-h-64"
      />
      <button
        type="button"
        onClick={() => {
          const next = toggleFavoriteGif(url);
          setStarred(next.includes(url));
        }}
        title={starred ? "Remove GIF from Starred" : "Star GIF for quick reuse"}
        aria-label={starred ? "Unstar GIF" : "Star GIF"}
        className={`absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-lg border backdrop-blur-md transition ${
          starred
            ? "border-amber-300/60 bg-amber-400/25 text-amber-300 opacity-100"
            : "border-white/15 bg-black/65 text-white/75 opacity-0 group-hover/gif:opacity-100 hover:text-amber-200"
        }`}
      >
        <Star className={`h-3.5 w-3.5 ${starred ? "fill-current" : ""}`} />
      </button>
    </div>
  );
}

function BrowserLinkCard({
  url,
  pathname,
}: {
  url: string;
  pathname: string;
}) {
  const [iconBroken, setIconBroken] = useState(false);
  const { href, isInternalRoute } = resolvePumpkinDestination(url, pathname);
  const host = prettyHost(url);
  const favicon = faviconFor(url);

  return (
    <Link
      href={href}
      title={`Open ${url} inside Pumpkin Browser`}
      className="group/card mt-1.5 flex items-center gap-2.5 rounded-xl border border-[var(--accent-line)] bg-black/45 px-2.5 py-2 text-left transition hover:bg-[var(--accent-soft)]"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-black/50 text-[var(--accent)]">
        {!iconBroken && favicon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={favicon}
            alt=""
            onError={() => setIconBroken(true)}
            className="h-4 w-4 object-contain"
          />
        ) : (
          <Globe className="h-4 w-4" />
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[0.72rem] font-bold text-pumpkin-50">
          <span className="truncate">{isInternalRoute ? "Pumpkin Link" : host}</span>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--accent-line)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[0.54rem] font-bold uppercase tracking-wider text-[var(--accent)]">
            <Compass className="h-2.5 w-2.5" />
            {isInternalRoute ? "open" : "pumpkin browser"}
          </span>
        </span>
        <span className="block truncate font-mono text-[0.6rem] text-pumpkin-50/45">{url}</span>
      </span>

      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-pumpkin-50/40 transition group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5 group-hover/card:text-[var(--accent)]" />
    </Link>
  );
}

export function ChatMessageBody({ body }: { body: string }) {
  const pathname = usePathname();
  const parsed = useMemo(() => parseRichMessage(body), [body]);

  const hasVisibleTextOrInlineLink = parsed.segments.some(
    (seg) => (seg.kind === "text" && seg.text.trim().length > 0) || seg.kind === "link",
  );

  return (
    <div className="space-y-1 text-left">
      {hasVisibleTextOrInlineLink ? (
        <p className="whitespace-pre-wrap break-words text-[0.78rem] leading-relaxed">
          {parsed.segments.map((seg, idx) => {
            if (seg.kind === "gif") return null;
            if (seg.kind === "text") {
              return <span key={idx}>{seg.text}</span>;
            }
            const { href } = resolvePumpkinDestination(seg.url, pathname);
            return (
              <Link
                key={idx}
                href={href}
                title="Click to open inside Pumpkin Browser"
                className="inline-flex items-baseline gap-0.5 font-semibold text-[var(--accent)] underline decoration-[var(--accent-line)] underline-offset-2 transition hover:brightness-125"
              >
                <span className="break-all">{seg.display}</span>
              </Link>
            );
          })}
        </p>
      ) : null}

      {parsed.gifs.map((gifUrl) => (
        <InlineGifItem key={gifUrl} url={gifUrl} />
      ))}

      {parsed.links.slice(0, 3).map((linkUrl) => (
        <BrowserLinkCard key={linkUrl} url={linkUrl} pathname={pathname} />
      ))}
    </div>
  );
}
