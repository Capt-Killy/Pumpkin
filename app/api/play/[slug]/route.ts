import { activityBySlug } from "@/lib/activities";
import { getAdminSession, readSiteConfig } from "@/lib/admin";
import { resolveMirror } from "@/lib/mirror-server";
import { loadUpstreamEntry, renderDirectCdnMirrorHtml } from "@/lib/mirror-tunnel";

export const dynamic = "force-dynamic";

type CachedThumb = { bytes: Uint8Array; contentType: string; at: number };

const THUMB_TTL_MS = 6 * 60 * 60 * 1000;

const globalCache = globalThis as typeof globalThis & {
  __pumpkinPlayThumbCache?: Map<string, CachedThumb>;
};

const thumbCache = globalCache.__pumpkinPlayThumbCache ?? new Map<string, CachedThumb>();
globalCache.__pumpkinPlayThumbCache = thumbCache;

function fallbackThumbSvg(emoji: string, accent: string, title: string) {
  const safeTitle = title.replace(/[<>&"]/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#170e0a"/>
        <stop offset="100%" stop-color="#090605"/>
      </linearGradient>
    </defs>
    <rect width="320" height="200" fill="url(#bg)"/>
    <circle cx="260" cy="40" r="90" fill="${accent}" opacity="0.22"/>
    <text x="160" y="102" font-size="56" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
    <text x="160" y="164" font-size="15" font-weight="700" fill="#fde9d4" font-family="system-ui, sans-serif" text-anchor="middle">${safeTitle}</text>
  </svg>`;
}

function mirrorRequiredHtml(name: string, slug: string) {
  const safeName = name.replace(/[<>&]/g, "");
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, "");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mirror required — ${safeName}</title>
<style>
  :root{color-scheme:dark}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0705;color:#f7ede4;font-family:system-ui,sans-serif;padding:24px;text-align:center}
  .box{max-width:440px;border:1px solid rgba(255,122,24,.36);background:rgba(255,255,255,.04);border-radius:20px;padding:28px}
  h1{margin:0 0 8px;font-size:20px}
  p{margin:0 0 18px;font-size:13px;line-height:1.6;color:rgba(247,237,228,.65)}
  a{display:inline-block;background:linear-gradient(180deg,#ff963f,#ff7a18);color:#1b0c02;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:12px;font-size:13px}
</style></head><body><div class="box">
<h1>Mirror link required</h1>
<p>${safeName} runs exclusively through an active Pumpkin mirror (/m/…).</p>
<a href="/activities/${safeSlug}" target="_top">Launch via Mirror</a>
</div></body></html>`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const activity = activityBySlug(slug);
  if (!activity) {
    return new Response("Not found", { status: 404 });
  }

  const searchParams = new URL(request.url).searchParams;
  if (searchParams.get("thumb") === "1") {
    const cachedThumb = thumbCache.get(slug);
    if (cachedThumb && Date.now() - cachedThumb.at < THUMB_TTL_MS) {
      return new Response(Buffer.from(cachedThumb.bytes), {
        headers: {
          "Content-Type": cachedThumb.contentType,
          "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        },
      });
    }

    if (activity.thumbUrl) {
      try {
        const upstream = await fetch(activity.thumbUrl, {
          signal: AbortSignal.timeout(9000),
          headers: { "User-Agent": "Mozilla/5.0" },
        });
        if (upstream.ok) {
          const contentType = upstream.headers.get("content-type") ?? "image/png";
          const bytes = new Uint8Array(await upstream.arrayBuffer());
          if (thumbCache.size > 140) {
            const oldest = thumbCache.keys().next().value;
            if (oldest) thumbCache.delete(oldest);
          }
          thumbCache.set(slug, { bytes, contentType, at: Date.now() });
          return new Response(Buffer.from(bytes), {
            headers: {
              "Content-Type": contentType,
              "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
            },
          });
        }
      } catch {
        // Fall through to SVG badge
      }
    }

    return new Response(fallbackThumbSvg(activity.emoji, activity.accent, activity.name), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
    });
  }

  const [siteCfg, adminSession] = await Promise.all([
    readSiteConfig(),
    getAdminSession(request),
  ]);
  const wantsJson = searchParams.get("mode") === "json";

  if (siteCfg.disabledSlugs.includes(slug) && !adminSession) {
    if (wantsJson) {
      return Response.json(
        { ok: false, error: "This title has been disabled by the administrator." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return new Response("Disabled by administrator", { status: 403 });
  }

  const mirrorCode = searchParams.get("m")?.trim() ?? "";
  const mirror = await resolveMirror(mirrorCode, false);

  if (!mirror) {
    if (wantsJson) {
      return Response.json(
        { ok: false, error: "Mirror link required", code: "mirror_required" },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return new Response(mirrorRequiredHtml(activity.name, activity.slug), {
      status: 403,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  if (wantsJson) {
    if (activity.builtin) {
      return Response.json(
        { ok: true, builtin: true, mirrorCode: mirror.code },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const entry = await loadUpstreamEntry(activity);
    if (!entry) {
      return Response.json(
        { ok: false, error: "Upstream mirror entry unavailable" },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }
    const html = renderDirectCdnMirrorHtml(entry);
    return Response.json(
      { ok: true, mirrorCode: mirror.code, html },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  if (activity.builtin) {
    return Response.redirect(new URL(`/m/${mirror.code}/activities/${activity.slug}`, request.url));
  }

  return Response.redirect(
    new URL(`/m/${mirror.code}/v/a/${activity.slug}/index.html`, request.url),
  );
}
