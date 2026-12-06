export const dynamic = "force-dynamic";

const BLOCKED_HOST =
  /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|0x7f)/i;

const MAX_GIF_BYTES = 10 * 1024 * 1024;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

type CachedGifBytes = {
  bytes: Uint8Array;
  contentType: string;
  at: number;
};

const globalImgCache = globalThis as typeof globalThis & {
  __pumpkinGifByteCache?: Map<string, CachedGifBytes>;
};

const byteCache = globalImgCache.__pumpkinGifByteCache ?? new Map<string, CachedGifBytes>();
globalImgCache.__pumpkinGifByteCache = byteCache;

function looksLikeImageBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 6) return null;
  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return "image/gif";
  }
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url")?.trim() ?? "";
  if (!raw) {
    return new Response("Missing url", { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new Response("Invalid url", { status: 400 });
  }

  if (target.protocol !== "https:" && target.protocol !== "http:") {
    return new Response("Unsupported protocol", { status: 400 });
  }

  if (BLOCKED_HOST.test(target.hostname) || target.hostname.endsWith(".local")) {
    return new Response("Blocked host", { status: 403 });
  }

  const key = target.toString();
  const cached = byteCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return new Response(Buffer.from(cached.bytes), {
      headers: {
        "Content-Type": cached.contentType,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  }

  try {
    const upstream = await fetch(target, {
      redirect: "follow",
      signal: AbortSignal.timeout(9000),
      headers: {
        "User-Agent": "PumpkinBrowser/1.0 (https://pumpkin.local; support@pumpkin.local)",
        Accept: "image/gif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
    });

    if (!upstream.ok) {
      return new Response("Upstream image unavailable", { status: upstream.status });
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_GIF_BYTES) {
      return new Response("Image size out of bounds", { status: 413 });
    }

    const bytes = new Uint8Array(buffer);
    const headerMime = (upstream.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const sniffed = looksLikeImageBytes(bytes);
    const contentType = headerMime.startsWith("image/") ? headerMime : sniffed;

    if (!contentType) {
      return new Response("Not an image", { status: 415 });
    }

    if (byteCache.size > 80) {
      const oldest = byteCache.keys().next().value;
      if (oldest) byteCache.delete(oldest);
    }
    byteCache.set(key, { bytes, contentType, at: Date.now() });

    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return new Response("Failed to fetch GIF", { status: 502 });
  }
}
