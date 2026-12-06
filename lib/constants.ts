export const YOUTUBE_URL = "https://www.youtube.com";
export const PANIC_FALLBACK = "https://classroom.google.com/";

export const ACCENT_DEFAULT = "#ff7a18";

/**
 * Extracts an 11-character YouTube video ID from watch URLs, youtu.be shortlinks,
 * /shorts/, /embed/, /live/, or a bare 11-char ID.
 */
export function extractYouTubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const v = parsed.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;

      const segments = parsed.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        ["shorts", "embed", "live", "v"].includes(segments[0].toLowerCase())
      ) {
        const candidate = segments[1];
        if (/^[A-Za-z0-9_-]{11}$/.test(candidate)) return candidate;
      }
    }
  } catch {
    // not a URL
  }

  return null;
}

export function toYouTubeEmbedUrl(videoId: string, autoplay = false): string {
  const clean = encodeURIComponent(videoId);
  return `https://www.youtube-nocookie.com/embed/${clean}?rel=0&modestbranding=1${
    autoplay ? "&autoplay=1" : ""
  }`;
}
