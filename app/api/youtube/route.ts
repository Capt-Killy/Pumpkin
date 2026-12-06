export const dynamic = "force-dynamic";

export type YouTubeVideoItem = {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  published: string;
  thumbnail: string;
};

type CachedSearch = {
  items: YouTubeVideoItem[];
  at: number;
};

const CACHE_TTL_MS = 10 * 60 * 1000;

const globalYtCache = globalThis as typeof globalThis & {
  __pumpkinYoutubeCache?: Map<string, CachedSearch>;
};

const ytCache = globalYtCache.__pumpkinYoutubeCache ?? new Map<string, CachedSearch>();
globalYtCache.__pumpkinYoutubeCache = ytCache;

const CATEGORY_QUERIES: Record<string, string> = {
  trending: "popular music videos viral 2026",
  lofi: "lofi hip hop radio beats to relax study",
  music: "top hits music video official",
  comedy: "stand up comedy sketch funny",
  sports: "sports highlights best plays",
  tech: "cool technology gadgets review",
  science: "kurzgesagt veritasium space science",
};

const CURATED_FALLBACKS: YouTubeVideoItem[] = [
  {
    id: "jfKfPfyJRdk",
    title: "lofi hip hop radio 📚 beats to relax/study to",
    channel: "Lofi Girl",
    duration: "LIVE",
    views: "Live stream",
    published: "24/7",
    thumbnail: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg",
  },
  {
    id: "4xDzrJKXOOY",
    title: "synthwave radio 🌌 chill synth / retro beats",
    channel: "Lofi Girl",
    duration: "LIVE",
    views: "Live stream",
    published: "24/7",
    thumbnail: "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg",
  },
  {
    id: "5yx6BWlEVcY",
    title: "Chillhop Radio - jazzy & lofi hip hop beats 🐾",
    channel: "Chillhop Music",
    duration: "LIVE",
    views: "Live stream",
    published: "24/7",
    thumbnail: "https://i.ytimg.com/vi/5yx6BWlEVcY/hqdefault.jpg",
  },
  {
    id: "dQw4w9WgXcQ",
    title: "Rick Astley - Never Gonna Give You Up (Official Video)",
    channel: "Rick Astley",
    duration: "3:33",
    views: "1.6B views",
    published: "Classic",
    thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  },
  {
    id: "fJ9rUzIMcZQ",
    title: "Queen – Bohemian Rhapsody (Official Video Remastered)",
    channel: "Queen Official",
    duration: "5:59",
    views: "1.8B views",
    published: "Classic",
    thumbnail: "https://i.ytimg.com/vi/fJ9rUzIMcZQ/hqdefault.jpg",
  },
  {
    id: "uD4izuDMUQA",
    title: "TIMELAPSE OF THE FUTURE: A Journey to the End of Time",
    channel: "melodysheep",
    duration: "29:21",
    views: "102M views",
    published: "Featured",
    thumbnail: "https://i.ytimg.com/vi/uD4izuDMUQA/hqdefault.jpg",
  },
];

type RawRuns = { runs?: { text?: string }[]; simpleText?: string };

function readText(field?: RawRuns | null): string {
  if (!field) return "";
  if (typeof field.simpleText === "string") return field.simpleText;
  if (Array.isArray(field.runs)) {
    return field.runs.map((r) => r.text ?? "").join("");
  }
  return "";
}

function collectVideoRenderers(node: unknown, out: YouTubeVideoItem[], seen: Set<string>) {
  if (!node || typeof node !== "object" || out.length >= 24) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, out, seen);
      if (out.length >= 24) return;
    }
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.videoRenderer && typeof record.videoRenderer === "object") {
    const vr = record.videoRenderer as {
      videoId?: string;
      title?: RawRuns;
      ownerText?: RawRuns;
      longBylineText?: RawRuns;
      lengthText?: RawRuns;
      shortViewCountText?: RawRuns;
      viewCountText?: RawRuns;
      publishedTimeText?: RawRuns;
    };

    const id = typeof vr.videoId === "string" ? vr.videoId : "";
    const title = readText(vr.title).trim();
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id) && title && !seen.has(id)) {
      seen.add(id);
      const channel = (readText(vr.ownerText) || readText(vr.longBylineText) || "YouTube").trim();
      const duration = readText(vr.lengthText).trim() || "LIVE";
      const views =
        (readText(vr.shortViewCountText) || readText(vr.viewCountText) || "").trim();
      const published = readText(vr.publishedTimeText).trim();

      out.push({
        id,
        title: title.slice(0, 120),
        channel: channel.slice(0, 60),
        duration: duration.slice(0, 16),
        views: views.slice(0, 32),
        published: published.slice(0, 32),
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      });
    }
    return;
  }

  for (const value of Object.values(record)) {
    collectVideoRenderers(value, out, seen);
    if (out.length >= 24) return;
  }
}

async function searchYouTubeHtml(query: string): Promise<YouTubeVideoItem[]> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (apiKey) {
    try {
      const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=18&q=${encodeURIComponent(
        query,
      )}&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const data = (await res.json()) as {
          items?: {
            id?: { videoId?: string };
            snippet?: {
              title?: string;
              channelTitle?: string;
              publishedAt?: string;
            };
          }[];
        };
        const mapped = (data.items ?? [])
          .map((item) => {
            const vid = item.id?.videoId ?? "";
            if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return null;
            return {
              id: vid,
              title: item.snippet?.title ?? "YouTube Video",
              channel: item.snippet?.channelTitle ?? "YouTube",
              duration: "HD",
              views: "",
              published: item.snippet?.publishedAt
                ? new Date(item.snippet.publishedAt).toLocaleDateString()
                : "",
              thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            };
          })
          .filter((v): v is YouTubeVideoItem => v !== null);
        if (mapped.length > 0) return mapped;
      }
    } catch {
      // Fall through to HTML search
    }
  }

  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      query,
    )}&hl=en`;
    const res = await fetch(searchUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
    if (!match) return [];

    const parsed = JSON.parse(match[1]) as unknown;
    const out: YouTubeVideoItem[] = [];
    collectVideoRenderers(parsed, out, new Set<string>());
    return out;
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const rawQuery = (sp.get("q") ?? "").trim().slice(0, 100);
  const category = (sp.get("category") ?? "trending").trim().toLowerCase();

  const effectiveQuery =
    rawQuery || CATEGORY_QUERIES[category] || CATEGORY_QUERIES.trending;

  const cacheKey = effectiveQuery.toLowerCase();
  const cached = ytCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS && cached.items.length > 0) {
    return Response.json(
      { videos: cached.items },
      { headers: { "Cache-Control": "public, max-age=180" } },
    );
  }

  const found = await searchYouTubeHtml(effectiveQuery);
  const videos = found.length > 0 ? found : CURATED_FALLBACKS;

  if (found.length > 0) {
    if (ytCache.size > 60) {
      const oldest = ytCache.keys().next().value;
      if (oldest) ytCache.delete(oldest);
    }
    ytCache.set(cacheKey, { items: videos, at: Date.now() });
  }

  return Response.json(
    { videos },
    { headers: { "Cache-Control": "public, max-age=180" } },
  );
}
