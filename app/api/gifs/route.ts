export const dynamic = "force-dynamic";

export type GifResult = {
  id: string;
  url: string;
  previewUrl: string;
  title: string;
};

type CachedGifPack = {
  items: GifResult[];
  at: number;
};

type NotoIconEntry = {
  codepoint: string;
  popularity?: number;
  categories?: string[];
  tags?: string[];
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const NOTO_TTL_MS = 12 * 60 * 60 * 1000;

const globalGifCache = globalThis as typeof globalThis & {
  __pumpkinGifCache?: Map<string, CachedGifPack>;
  __pumpkinNotoCatalog?: { items: NotoIconEntry[]; at: number };
};

const gifCache = globalGifCache.__pumpkinGifCache ?? new Map<string, CachedGifPack>();
globalGifCache.__pumpkinGifCache = gifCache;

function notoGif(codepoint: string, title: string): GifResult {
  const url = `https://fonts.gstatic.com/s/e/notoemoji/latest/${codepoint}/512.gif`;
  return {
    id: `noto-${codepoint}`,
    url,
    previewUrl: url,
    title,
  };
}

function proxiedGifUrl(rawUrl: string): string {
  return `/api/gifs/image?url=${encodeURIComponent(rawUrl)}`;
}

const INSTANT_STICKERS: Record<string, GifResult[]> = {
  trending: [
    notoGif("1f383", "Jack-O-Lantern"),
    notoGif("1f525", "Fire"),
    notoGif("1f602", "Tears of Joy"),
    notoGif("1f923", "ROFL"),
    notoGif("1f480", "Skull"),
    notoGif("1f389", "Party"),
    notoGif("1f60e", "Sunglasses"),
    notoGif("1f92f", "Mind Blown"),
    notoGif("1f4af", "100"),
    notoGif("1f440", "Eyes"),
    notoGif("1f47b", "Ghost"),
    notoGif("1f680", "Rocket"),
  ],
  stickers: [
    notoGif("1f383", "Jack-O-Lantern"),
    notoGif("1f525", "Fire"),
    notoGif("1f480", "Skull"),
    notoGif("1f47b", "Ghost"),
    notoGif("1f973", "Party Face"),
    notoGif("1f929", "Star Struck"),
    notoGif("1f62d", "Sobbing"),
    notoGif("1f921", "Clown"),
    notoGif("1f47d", "Alien"),
    notoGif("1f916", "Robot"),
    notoGif("1f3c6", "Trophy"),
    notoGif("26a1", "Lightning"),
    notoGif("1f451", "Crown"),
    notoGif("1f44f", "Clapping"),
    notoGif("1f64f", "Thank You"),
    notoGif("1f4a5", "Boom"),
    notoGif("1f31f", "Glowing Star"),
    notoGif("2764_fe0f_200d_1f525", "Heart on Fire"),
  ],
  spooky: [
    notoGif("1f383", "Jack-O-Lantern"),
    notoGif("1f47b", "Ghost"),
    notoGif("1f480", "Skull"),
    notoGif("1f987", "Bat"),
    notoGif("1f577_fe0f", "Spider"),
    notoGif("1f578_fe0f", "Spider Web"),
    notoGif("1f9db", "Vampire"),
    notoGif("1f9df", "Zombie"),
    notoGif("1f52e", "Crystal Ball"),
    notoGif("1f319", "Crescent Moon"),
  ],
  animals: [
    notoGif("1f638", "Grinning Cat"),
    notoGif("1f639", "Laughing Cat"),
    notoGif("1f63b", "Heart-Eyes Cat"),
    notoGif("1f63c", "Smirk Cat"),
    notoGif("1f640", "Shocked Cat"),
    notoGif("1f436", "Dog"),
    notoGif("1f98a", "Fox"),
    notoGif("1f43c", "Panda"),
    notoGif("1f427", "Penguin"),
    notoGif("1f984", "Unicorn"),
    notoGif("1f438", "Frog"),
    notoGif("1f989", "Owl"),
  ],
};

const REACTION_PACKS: Record<string, string[]> = {
  trending: ["laugh", "celebrate", "thumbsup", "dance", "wave", "cool", "woah", "yay"],
  reactions: ["thumbsup", "clap", "cheers", "brofist", "wink", "smug", "shrug", "facepalm", "woah", "yes"],
  laugh: ["laugh", "evillaugh", "smile", "smug"],
  hype: ["celebrate", "yay", "cheers", "clap", "headbang", "happy"],
  dance: ["dance", "headbang", "celebrate", "yay"],
  cool: ["cool", "smug", "wink", "brofist", "thumbsup"],
  spooky: ["scared", "evillaugh", "peek", "stare"],
};

const ALL_OTAKU_REACTIONS = [
  "airkiss", "angrystare", "bleh", "blush", "brofist", "celebrate", "cheers", "clap",
  "confused", "cool", "cry", "cuddle", "dance", "evillaugh", "facepalm", "happy",
  "headbang", "hug", "huh", "laugh", "love", "mad", "nervous", "no", "nom", "pat",
  "peek", "poke", "pout", "roll", "run", "sad", "scared", "shout", "shrug", "shy",
  "sigh", "sip", "sleep", "slowclap", "smile", "smug", "sorry", "stare", "stop",
  "surprised", "sweat", "thumbsup", "tired", "wave", "wink", "woah", "yawn", "yay", "yes",
];

async function getNotoCatalog(): Promise<NotoIconEntry[]> {
  const cached = globalGifCache.__pumpkinNotoCatalog;
  if (cached && Date.now() - cached.at < NOTO_TTL_MS && cached.items.length > 0) {
    return cached.items;
  }
  try {
    const res = await fetch("https://googlefonts.github.io/noto-emoji-animation/data/api.json", {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "PumpkinBrowser/1.0" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { icons?: NotoIconEntry[] };
    const items = (data.icons ?? []).sort((a, b) => (a.popularity ?? 9999) - (b.popularity ?? 9999));
    globalGifCache.__pumpkinNotoCatalog = { items, at: Date.now() };
    return items;
  } catch {
    return [];
  }
}

async function searchNotoGifs(query: string, limit = 14): Promise<GifResult[]> {
  const catalog = await getNotoCatalog();
  if (catalog.length === 0) return [];
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9_-]/g, ""))
    .filter(Boolean);
  if (terms.length === 0) return [];

  const scored: { score: number; item: GifResult }[] = [];

  for (const icon of catalog) {
    const rawTags = (icon.tags ?? []).map((t) => t.replace(/^:|:$/g, "").toLowerCase());
    const catText = (icon.categories ?? []).join(" ").toLowerCase();
    let score = 0;

    for (const term of terms) {
      if (rawTags.some((tag) => tag === term)) score += 10;
      else if (rawTags.some((tag) => tag.includes(term))) score += 5;
      else if (catText.includes(term)) score += 2;
    }

    if (score > 0) {
      const label = (rawTags[0] ?? "Sticker")
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      scored.push({
        score,
        item: notoGif(icon.codepoint, label),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}

async function fetchOtakuReactions(reactions: string[], perReaction = 3): Promise<GifResult[]> {
  const tasks: Promise<GifResult | null>[] = [];

  for (const reaction of reactions) {
    if (!ALL_OTAKU_REACTIONS.includes(reaction)) continue;
    for (let i = 0; i < perReaction; i += 1) {
      tasks.push(
        (async () => {
          try {
            const res = await fetch(
              `https://api.otakugifs.xyz/gif?reaction=${encodeURIComponent(reaction)}&format=gif`,
              {
                signal: AbortSignal.timeout(4000),
                headers: { "User-Agent": "PumpkinBrowser/1.0" },
                cache: "no-store",
              },
            );
            if (!res.ok) return null;
            const data = (await res.json()) as { url?: string };
            if (!data.url || !data.url.startsWith("https://")) return null;
            const proxied = proxiedGifUrl(data.url);
            return {
              id: `otk-${data.url.split("/").pop() ?? Math.random().toString(36).slice(2)}`,
              url: proxied,
              previewUrl: proxied,
              title: reaction.charAt(0).toUpperCase() + reaction.slice(1),
            };
          } catch {
            return null;
          }
        })(),
      );
    }
  }

  const settled = await Promise.all(tasks);
  const seen = new Set<string>();
  const out: GifResult[] = [];
  for (const item of settled) {
    if (!item || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

async function fetchWikimediaAnimatedGifs(query: string, limit = 12): Promise<GifResult[]> {
  try {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      generator: "search",
      gsrsearch: `incategory:"Animated_GIF_files" ${query}`,
      gsrnamespace: "6",
      gsrlimit: String(limit),
      prop: "imageinfo",
      iiprop: "url|mime|dimensions|size",
    });

    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
      signal: AbortSignal.timeout(5000),
      headers: {
        "User-Agent": "PumpkinBrowser/1.0 (https://pumpkin.local; support@pumpkin.local)",
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid?: number;
            title?: string;
            imageinfo?: {
              url?: string;
              mime?: string;
              size?: number;
              width?: number;
              height?: number;
            }[];
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    const out: GifResult[] = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info?.url || info.mime !== "image/gif") continue;
      if ((info.size ?? 0) > 6_500_000) continue;
      if ((info.width ?? 200) < 64 || (info.height ?? 200) < 64) continue;

      const cleanUrl = info.url.split("?")[0];
      const proxied = proxiedGifUrl(cleanUrl);
      const cleanTitle = (page.title ?? "GIF")
        .replace(/^File:/i, "")
        .replace(/\.gif$/i, "")
        .replace(/[_-]+/g, " ")
        .slice(0, 42);

      out.push({
        id: `wiki-${page.pageid ?? cleanTitle}`,
        url: proxied,
        previewUrl: proxied,
        title: cleanTitle,
      });
    }

    return out;
  } catch {
    return [];
  }
}

async function fetchTenorOrGiphyIfConfigured(query: string): Promise<GifResult[]> {
  const giphyKey = process.env.GIPHY_API_KEY?.trim();
  if (giphyKey) {
    try {
      const endpoint = query
        ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(query)}&limit=20&rating=pg-13`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=20&rating=pg-13`;
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: {
            id: string;
            title?: string;
            images?: {
              fixed_height?: { url?: string };
              downsized_medium?: { url?: string };
            };
          }[];
        };
        const mapped = (json.data ?? [])
          .map((item) => {
            const url = item.images?.downsized_medium?.url || item.images?.fixed_height?.url;
            const previewUrl = item.images?.fixed_height?.url || url;
            if (!url || !previewUrl) return null;
            return {
              id: `giphy-${item.id}`,
              url: proxiedGifUrl(url),
              previewUrl: proxiedGifUrl(previewUrl),
              title: item.title || "GIF",
            };
          })
          .filter((x): x is GifResult => x !== null);
        if (mapped.length > 0) return mapped;
      }
    } catch {
      // fall through
    }
  }

  const tenorKey = process.env.TENOR_API_KEY?.trim();
  if (tenorKey) {
    try {
      const endpoint = query
        ? `https://tenor.googleapis.com/v2/search?key=${encodeURIComponent(tenorKey)}&q=${encodeURIComponent(query)}&limit=20&media_filter=gif,tinygif`
        : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=20&media_filter=gif,tinygif`;
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: {
            id: string;
            content_description?: string;
            media_formats?: {
              gif?: { url?: string };
              tinygif?: { url?: string };
            };
          }[];
        };
        const mapped = (json.results ?? [])
          .map((item) => {
            const url = item.media_formats?.gif?.url || item.media_formats?.tinygif?.url;
            const previewUrl = item.media_formats?.tinygif?.url || url;
            if (!url || !previewUrl) return null;
            return {
              id: `tenor-${item.id}`,
              url: proxiedGifUrl(url),
              previewUrl: proxiedGifUrl(previewUrl),
              title: item.content_description || "GIF",
            };
          })
          .filter((x): x is GifResult => x !== null);
        if (mapped.length > 0) return mapped;
      }
    } catch {
      // fall through
    }
  }

  return [];
}

function dedupeGifs(lists: GifResult[][], max = 28): GifResult[] {
  const seen = new Set<string>();
  const merged: GifResult[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (!item.url || seen.has(item.url)) continue;
      seen.add(item.url);
      merged.push(item);
      if (merged.length >= max) return merged;
    }
  }
  return merged;
}

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const query = (sp.get("q") ?? "").trim().slice(0, 60);
  const category = (sp.get("category") ?? "trending").trim().toLowerCase();

  const cacheKey = `${category}::${query.toLowerCase()}`;
  const cached = gifCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS && cached.items.length > 0) {
    return Response.json(
      { gifs: cached.items },
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  }

  const configuredResults = await fetchTenorOrGiphyIfConfigured(
    query || (category !== "trending" ? category : ""),
  );
  if (configuredResults.length > 0) {
    gifCache.set(cacheKey, { items: configuredResults, at: Date.now() });
    return Response.json({ gifs: configuredResults });
  }

  let results: GifResult[] = [];

  if (query) {
    const lower = query.toLowerCase();
    const SLANG_SYNONYMS: Record<string, { noto: string; reactions: string[] }> = {
      lol: { noto: "joy rofl laugh", reactions: ["laugh", "evillaugh", "smile"] },
      lmao: { noto: "rofl joy skull", reactions: ["laugh", "evillaugh"] },
      gg: { noto: "trophy crown clap party", reactions: ["celebrate", "cheers", "brofist", "clap"] },
      rip: { noto: "skull ghost coffin", reactions: ["cry", "sad", "sigh"] },
      pumpkin: { noto: "jack_o_lantern ghost skull bat", reactions: ["scared", "evillaugh"] },
      halloween: { noto: "jack_o_lantern ghost skull spider", reactions: ["scared", "evillaugh", "peek"] },
      w: { noto: "crown trophy fire 100", reactions: ["celebrate", "cool", "thumbsup"] },
      goat: { noto: "goat crown trophy fire", reactions: ["cool", "celebrate"] },
      hi: { noto: "wave smile", reactions: ["wave", "smile", "happy"] },
      hello: { noto: "wave smile", reactions: ["wave", "smile", "happy"] },
      lit: { noto: "fire boom party", reactions: ["celebrate", "dance", "headbang"] },
    };

    const slang = SLANG_SYNONYMS[lower];
    const directReactions = ALL_OTAKU_REACTIONS.filter(
      (r) => r.includes(lower) || lower.includes(r),
    );
    const matchedReactions = [
      ...(slang?.reactions ?? []),
      ...directReactions,
    ].slice(0, 4);

    const notoQuery = slang ? `${query} ${slang.noto}` : query;

    const [notoMatches, reactionGifs, wikiGifs] = await Promise.all([
      searchNotoGifs(notoQuery, 14),
      matchedReactions.length > 0 ? fetchOtakuReactions(matchedReactions, 3) : Promise.resolve([]),
      fetchWikimediaAnimatedGifs(query, 10),
    ]);

    results = dedupeGifs([reactionGifs, notoMatches, wikiGifs]);
  } else if (category === "stickers") {
    results = INSTANT_STICKERS.stickers;
  } else if (category === "animals") {
    const [animalWiki] = await Promise.all([
      fetchWikimediaAnimatedGifs("cat OR dog OR animal funny", 10),
    ]);
    results = dedupeGifs([INSTANT_STICKERS.animals, animalWiki]);
  } else if (category === "spooky") {
    const [spookyReactions, spookyWiki] = await Promise.all([
      fetchOtakuReactions(REACTION_PACKS.spooky, 2),
      fetchWikimediaAnimatedGifs("halloween OR pumpkin", 8),
    ]);
    results = dedupeGifs([INSTANT_STICKERS.spooky, spookyReactions, spookyWiki]);
  } else if (category === "trending") {
    const reactionGifs = await fetchOtakuReactions(REACTION_PACKS.trending, 2);
    results = dedupeGifs([reactionGifs, INSTANT_STICKERS.trending]);
  } else {
    const reactions = REACTION_PACKS[category] ?? REACTION_PACKS.reactions;
    const reactionGifs = await fetchOtakuReactions(reactions, 3);
    results = dedupeGifs([reactionGifs, INSTANT_STICKERS.trending.slice(0, 6)]);
  }

  if (results.length === 0) {
    results = INSTANT_STICKERS.trending;
  }

  if (gifCache.size > 80) {
    const oldest = gifCache.keys().next().value;
    if (oldest) gifCache.delete(oldest);
  }
  gifCache.set(cacheKey, { items: results, at: Date.now() });

  return Response.json(
    { gifs: results },
    { headers: { "Cache-Control": "public, max-age=180" } },
  );
}
