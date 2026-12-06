import { activityBySlug, type ActivityMeta } from "@/lib/activities";

const ALLOWED_UPSTREAM_HOSTS = new Set([
  "cdn.jsdelivr.net",
  "ubghyper.github.io",
  "freeonlinewebtools.github.io",
  "grubbyplaya.github.io",
]);

const ENTRY_TTL_MS = 60 * 60 * 1000;

export type CachedEntry = {
  rawHtml: string;
  upstreamBase: string;
  at: number;
};

const globalTunnel = globalThis as typeof globalThis & {
  __pumpkinEntryCache?: Map<string, CachedEntry>;
  __pumpkinSlugBaseMap?: Map<string, string>;
};

const entryCache = globalTunnel.__pumpkinEntryCache ?? new Map<string, CachedEntry>();
const slugBaseMap = globalTunnel.__pumpkinSlugBaseMap ?? new Map<string, string>();
globalTunnel.__pumpkinEntryCache = entryCache;
globalTunnel.__pumpkinSlugBaseMap = slugBaseMap;

export const POKI_STUB_JS = `(function(){
  if (!window.pokiKeysChanged) window.pokiKeysChanged = { set: function(){}, get: function(){}, delete: function(){} };
  try { if (window.parent && window.parent !== window && !window.parent.pokiKeysChanged) window.parent.pokiKeysChanged = window.pokiKeysChanged; } catch(e){}
  if (!window.PokiSDK) {
    window.PokiSDK = new Proxy({
      init: function(){ return Promise.resolve(); },
      initWithVideoHB: function(){ return Promise.resolve(); },
      commercialBreak: function(cb){ if (typeof cb === "function") { try { cb(); } catch(e){} } return Promise.resolve(); },
      rewardedBreak: function(cb){ if (typeof cb === "function") { try { cb(); } catch(e){} } return Promise.resolve(false); },
      displayAd: function(){},
      destroyAd: function(){},
      getLeaderboard: function(){ return Promise.resolve({}); },
      getSharableURL: function(){ return Promise.resolve(window.location.href); },
      getURLParam: function(){ return ""; }
    }, {
      get: function(target, key) {
        return key in target ? target[key] : function(){ return Promise.resolve(); };
      }
    });
  }
})();`;

const MIME_MAP: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".swf": "application/x-shockwave-flash",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".tsv": "text/tab-separated-values; charset=utf-8",
};

export function inferMimeType(pathname: string, fallback?: string | null): string {
  const clean = pathname.split("?")[0].toLowerCase();
  const dot = clean.lastIndexOf(".");
  if (dot !== -1) {
    const ext = clean.slice(dot);
    if (MIME_MAP[ext]) return MIME_MAP[ext];
  }
  if (fallback && !fallback.includes("text/plain")) return fallback;
  return "application/octet-stream";
}

export function encodeHexPrefix(urlPrefix: string): string {
  return Buffer.from(urlPrefix, "utf8").toString("hex");
}

export function decodeHexPrefix(hex: string): string | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0 || hex.length > 600) return null;
  try {
    const decoded = Buffer.from(hex, "hex").toString("utf8");
    const parsed = new URL(decoded);
    if (parsed.protocol !== "https:") return null;
    if (!ALLOWED_UPSTREAM_HOSTS.has(parsed.hostname)) return null;
    return decoded.endsWith("/") ? decoded : `${decoded}/`;
  } catch {
    return null;
  }
}

export function isAllowedUpstreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && ALLOWED_UPSTREAM_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function directoryOfUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.pathname.endsWith("/")) return parsed.toString();
    parsed.pathname = parsed.pathname.replace(/[^/]+$/, "");
    return parsed.toString();
  } catch {
    return "";
  }
}

const COMMON_SHIM_BODY = `
  try {
    function memStore() {
      var data = Object.create(null);
      return {
        get length() { return Object.keys(data).length; },
        key: function(i) { return Object.keys(data)[i] || null; },
        getItem: function(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
        setItem: function(k, v) { data[String(k)] = String(v); },
        removeItem: function(k) { delete data[k]; },
        clear: function() { data = Object.create(null); }
      };
    }
    try {
      var k = "__pmk_ls__";
      window.localStorage.setItem(k, k);
      window.localStorage.removeItem(k);
    } catch (err) {
      var fallbackLs = memStore();
      try { Object.defineProperty(window, "localStorage", { get: function(){ return fallbackLs; }, configurable: true }); } catch (_) {}
    }
    try {
      var k2 = "__pmk_ss__";
      window.sessionStorage.setItem(k2, k2);
      window.sessionStorage.removeItem(k2);
    } catch (err) {
      var fallbackSs = memStore();
      try { Object.defineProperty(window, "sessionStorage", { get: function(){ return fallbackSs; }, configurable: true }); } catch (_) {}
    }
  } catch (e) {}

  try {
    var nativeAtob = window.atob.bind(window);
    window.atob = function(input) {
      var s = String(input || "").trim();
      if (s === "bG9jYWxob3N0") return String(window.location.hostname || "");
      if (s === "aHR0cHM6Ly9wb2tpLmNvbS9zaXRlbG9jaw==") return "javascript:void(0)";
      return nativeAtob(input);
    };
  } catch (e) {}

  ${POKI_STUB_JS}

  try {
    var sw = navigator.serviceWorker;
    if (sw) {
      sw.register = function() {
        return Promise.reject(new Error("sw disabled in mirror"));
      };
    }
  } catch (e) {}

  try {
    var NativeWorker = window.Worker;
    if (typeof NativeWorker === "function") {
      window.Worker = function(scriptURL, options) {
        try {
          var resolved = new URL(String(scriptURL), document.baseURI).href;
          if (new URL(resolved).origin !== window.location.origin && (!options || options.type !== "module")) {
            var wBlob = new Blob(["importScripts(" + JSON.stringify(resolved) + ");"], { type: "application/javascript" });
            return new NativeWorker(URL.createObjectURL(wBlob), options);
          }
        } catch (err) {}
        return new NativeWorker(scriptURL, options);
      };
      window.Worker.prototype = NativeWorker.prototype;
    }
  } catch (e) {}

  window.addEventListener("keydown", function(e) {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].indexOf(e.key) !== -1) {
      var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
      if (tag !== "input" && tag !== "textarea") e.preventDefault();
    }
  }, { passive: false });
`;

function buildDirectCdnShim(): string {
  return `<script>(function(){
  ${COMMON_SHIM_BODY}

  try {
    window.adsbygoogle = window.adsbygoogle || [];
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function(){};
    window.ga = window.ga || function(){};

    var AD_OR_POKI_RE = /(?:^|\\/)(?:poki-sdk(?:-[^/?#]*)?\\.js)|gamemonetize\\.com|imasdk\\.googleapis\\.com|google-analytics\\.com|googletagmanager\\.com|doubleclick\\.net|pubfuture|gameads\\.io|serve\\.app\\.playsaurus\\.com|onesignal\\.com|adinplay\\.com|cloudflareinsights\\.com|a\\.poki\\.com|game-cdn\\.poki\\.com/i;
    var stubBlobUrl = null;
    function getStubScriptUrl() {
      if (!stubBlobUrl) {
        stubBlobUrl = URL.createObjectURL(new Blob([${JSON.stringify(POKI_STUB_JS)}], { type: "application/javascript" }));
      }
      return stubBlobUrl;
    }

    var scriptDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
    if (scriptDesc && scriptDesc.set && scriptDesc.get) {
      Object.defineProperty(HTMLScriptElement.prototype, "src", {
        configurable: true,
        enumerable: scriptDesc.enumerable,
        get: function() { return scriptDesc.get.call(this); },
        set: function(val) {
          var s = String(val || "");
          if (s.indexOf("//") === 0) s = "https:" + s;
          if (AD_OR_POKI_RE.test(s)) {
            scriptDesc.set.call(this, getStubScriptUrl());
          } else {
            scriptDesc.set.call(this, s);
          }
        }
      });
    }
    var origSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, val) {
      if (this instanceof HTMLScriptElement && String(name).toLowerCase() === "src") {
        var s = String(val || "");
        if (s.indexOf("//") === 0) s = "https:" + s;
        if (AD_OR_POKI_RE.test(s)) {
          return origSetAttr.call(this, name, getStubScriptUrl());
        }
        return origSetAttr.call(this, name, s);
      }
      return origSetAttr.call(this, name, val);
    };
  } catch (e) {}
})();</script>`;
}

function buildTunnelRuntimeShim(mirrorCode: string): string {
  const mirrorRoot = `/m/${encodeURIComponent(mirrorCode)}/v/r/`;
  return `<script>(function(){
  ${COMMON_SHIM_BODY}

  try {
    window.adsbygoogle = window.adsbygoogle || [];
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function(){};
    window.ga = window.ga || function(){};

    function toHex(str) {
      var bytes = new TextEncoder().encode(str);
      var out = "";
      for (var i = 0; i < bytes.length; i++) {
        out += ("0" + bytes[i].toString(16)).slice(-2);
      }
      return out;
    }

    var UPSTREAM_RE = /^(https:\\/\\/(?:cdn\\.jsdelivr\\.net\\/gh\\/[^/]+\\/[^/]+\\/(?:(?:GameList|gamelist\\d+)\\.github\\.io\\/)?|ubghyper\\.github\\.io\\/[^/]+\\/|freeonlinewebtools\\.github\\.io\\/[^/]+\\/|grubbyplaya\\.github\\.io\\/[^/]+\\/))(.*)$/i;
    var AD_RE = /gamemonetize\\.com|imasdk\\.googleapis\\.com|google-analytics\\.com|googletagmanager\\.com|doubleclick\\.net|pubfuture|gameads\\.io|serve\\.app\\.playsaurus\\.com|onesignal\\.com|adinplay\\.com|cloudflareinsights\\.com|a\\.poki\\.com|game-cdn\\.poki\\.com/i;

    function rewriteUrl(raw) {
      if (typeof raw !== "string") return raw;
      if (AD_RE.test(raw)) return "";
      var m = raw.match(UPSTREAM_RE);
      if (m) {
        return window.location.origin + ${JSON.stringify(mirrorRoot)} + toHex(m[1]) + "/" + m[2];
      }
      return raw;
    }

    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        if (typeof input === "string") {
          if (AD_RE.test(input)) return Promise.resolve(new Response("", { status: 200 }));
          input = rewriteUrl(input);
        } else if (input && typeof input.url === "string") {
          if (AD_RE.test(input.url)) return Promise.resolve(new Response("", { status: 200 }));
          var rw = rewriteUrl(input.url);
          if (rw !== input.url) input = new Request(rw, input);
        }
      } catch (err) {}
      return origFetch(input, init);
    };

    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url) {
      try {
        if (typeof url === "string") {
          if (AD_RE.test(url)) {
            arguments[1] = "data:text/plain,";
          } else {
            arguments[1] = rewriteUrl(url);
          }
        }
      } catch (err) {}
      return origOpen.apply(this, arguments);
    };

    var scriptDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
    if (scriptDesc && scriptDesc.set && scriptDesc.get) {
      Object.defineProperty(HTMLScriptElement.prototype, "src", {
        configurable: true,
        enumerable: scriptDesc.enumerable,
        get: function() { return scriptDesc.get.call(this); },
        set: function(val) {
          var s = String(val || "");
          if (AD_RE.test(s)) {
            scriptDesc.set.call(this, "data:text/javascript,");
          } else {
            scriptDesc.set.call(this, rewriteUrl(s));
          }
        }
      });
    }
  } catch (e) {}
})();</script>`;
}

function sanitizeBaseHtml(rawHtml: string): string {
  return rawHtml
    .replace(/<base\s+[^>]*href=["'][^"']*["'][^>]*>/gi, "")
    .replace(/<meta[^>]+name=["']?referrer["']?[^>]*>/gi, "")
    .replace(
      /<script[^>]*src=["']\/(?:js\/(?:main|jqrg-cloud|jqrg-auth-ui|gg-detect)\.js|cloak\.js|beacon\.min\.js[^"']*|_vercel\/[^"']*)["'][^>]*>\s*<\/script>/gi,
      "",
    )
    .replace(
      /<script[^>]*src=["'](?:https?:)?\/\/(?:static\.cloudflareinsights\.com|cdn\.onesignal\.com|www\.googletagmanager\.com|api\.adinplay\.com|cdnjs\.cloudflare\.com\/ajax\/libs\/cookieconsent2)[^"']*["'][^>]*>\s*<\/script>/gi,
      "",
    )
    .replace(/<link[^>]*href=["']\/css\/(?:footer|header|index)\.css["'][^>]*>/gi, "")
    .replace(/<meta[^>]+http-equiv=["']?(?:content-security-policy|x-frame-options)["']?[^>]*>/gi, "")
    .replace(
      /<iframe[^>]+src=["']https?:\/\/serve\.app\.playsaurus\.com[^"']*["'][^>]*>\s*<\/iframe>/gi,
      "",
    )
    .replace(/url\(\/cf-fonts\/[^)]+\)/gi, "local('Georgia')")
    .replace(/(src|href)=["']\/\/([a-zA-Z0-9.-]+[^"']*)["']/gi, '$1="https://$2"')
    .replace(/src=["']\/poki-sdk\.js["']/gi, 'src="poki-sdk.js"');
}

export async function loadUpstreamEntry(activity: ActivityMeta): Promise<CachedEntry | null> {
  const existing = entryCache.get(activity.slug);
  if (existing && Date.now() - existing.at < ENTRY_TTL_MS) {
    slugBaseMap.set(activity.slug, existing.upstreamBase);
    return existing;
  }

  const sources = [
    activity.shellUrl,
    activity.cdnBase ? `${activity.cdnBase}index.html` : undefined,
    activity.directUrl,
  ].filter((item): item is string => Boolean(item));

  for (const source of sources) {
    try {
      const upstream = await fetch(source, {
        redirect: "follow",
        signal: AbortSignal.timeout(12_000),
        headers: {
          "User-Agent": "Mozilla/5.0",
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        },
      });
      if (!upstream.ok) continue;
      let rawHtml = (await upstream.text()).replace(/^\uFEFF/, "");
      if (rawHtml.length < 60) continue;

      const baseMatch = rawHtml.match(/<base\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
      let upstreamBase = baseMatch
        ? baseMatch[1]
        : activity.cdnBase || directoryOfUrl(upstream.url || source);

      if (upstreamBase && !upstreamBase.endsWith("/")) {
        upstreamBase = `${upstreamBase}/`;
      }

      if (rawHtml.length < 2400 && upstreamBase) {
        const relFrame = rawHtml.match(/<iframe[^>]+src=["']([^"':/]+\.html)["']/i);
        if (relFrame) {
          const innerRes = await fetch(`${upstreamBase}${relFrame[1]}`, {
            signal: AbortSignal.timeout(9000),
            headers: { "User-Agent": "Mozilla/5.0" },
          });
          if (innerRes.ok) {
            const innerHtml = (await innerRes.text()).replace(/^\uFEFF/, "");
            if (innerHtml.length > 80) {
              rawHtml = innerHtml;
            }
          }
        }
      }

      const entry: CachedEntry = { rawHtml, upstreamBase, at: Date.now() };
      if (entryCache.size > 130) {
        const oldest = entryCache.keys().next().value;
        if (oldest) entryCache.delete(oldest);
      }
      entryCache.set(activity.slug, entry);
      slugBaseMap.set(activity.slug, upstreamBase);
      return entry;
    } catch {
      continue;
    }
  }

  return null;
}

export async function resolveUpstreamBaseForSlug(slug: string): Promise<string | null> {
  const known = slugBaseMap.get(slug);
  if (known) return known;

  const activity = activityBySlug(slug);
  if (!activity) return null;

  if (activity.shellUrl) {
    const entry = await loadUpstreamEntry(activity);
    if (entry?.upstreamBase) return entry.upstreamBase;
  }

  const fallback = activity.cdnBase || (activity.directUrl ? directoryOfUrl(activity.directUrl) : "");
  if (fallback) {
    const normalized = fallback.endsWith("/") ? fallback : `${fallback}/`;
    slugBaseMap.set(slug, normalized);
    return normalized;
  }

  return null;
}

/**
 * Primary mirror shell: rendered inside a same-origin Blob document so the browser
 * never makes an iframe navigation request to *.arena.site (completely eliminating
 * Arena's "Preview Unavailable — This preview is only available on arena.ai" gate)
 * while streaming all game binaries directly from pinned jsDelivr CDN mirrors.
 */
export function renderDirectCdnMirrorHtml(entry: CachedEntry): string {
  const html = sanitizeBaseHtml(entry.rawHtml);
  const safeBase = entry.upstreamBase.replace(/"/g, "&quot;");
  const headInjection = `<base href="${safeBase}">${buildDirectCdnShim()}`;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}${headInjection}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (match) => `${match}<head>${headInjection}</head>`);
  }
  return `<!doctype html><html><head>${headInjection}</head><body>${html}</body></html>`;
}

/**
 * Backup same-origin tunnel shell: routes assets through /m/[code]/v/... while
 * keeping strict-origin-when-cross-origin Referer headers intact for *.arena.site.
 */
export function renderMirrorShellHtml(
  entry: CachedEntry,
  mirrorCode: string,
  slug: string,
): string {
  const safeCode = encodeURIComponent(mirrorCode);
  const localBase = `/m/${safeCode}/v/a/${encodeURIComponent(slug)}/`;
  const repoTunnelRoot = `/m/${safeCode}/v/r/`;

  let html = sanitizeBaseHtml(entry.rawHtml);

  html = html.replace(
    /var\s+GAME="https:\/\/[^"]+",\s*PARTS="(https:\/\/[^"]+)"/g,
    (_full, partsUrl: string) => {
      const normalizedParts = partsUrl.endsWith("/") ? partsUrl : `${partsUrl}/`;
      const hexParts = encodeHexPrefix(normalizedParts);
      return `var GAME=new URL(${JSON.stringify(localBase)},location.origin).href,PARTS=new URL(${JSON.stringify(`${repoTunnelRoot}${hexParts}/`)},location.origin).href`;
    },
  );

  if (entry.upstreamBase) {
    html = html.split(entry.upstreamBase).join(localBase);
  }

  html = html.replace(
    /https:\/\/(?:cdn\.jsdelivr\.net\/gh\/[^/]+\/[^/"'\s<>)]+\/(?:(?:GameList|gamelist\d+)\.github\.io\/)?|ubghyper\.github\.io\/[^/"'\s<>)]+\/|freeonlinewebtools\.github\.io\/[^/"'\s<>)]+\/|grubbyplaya\.github\.io\/[^/"'\s<>)]+\/)/gi,
    (prefix) => `${repoTunnelRoot}${encodeHexPrefix(prefix)}/`,
  );

  const headInjection = `<meta name="referrer" content="strict-origin-when-cross-origin"><base href="${localBase}">${buildTunnelRuntimeShim(mirrorCode)}`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}${headInjection}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (match) => `${match}<head>${headInjection}</head>`);
  }
  return `${headInjection}${html}`;
}
