"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  Compass,
  Film,
  Link2,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  Upload,
  X,
} from "lucide-react";
import {
  readFavoriteGifs,
  toggleFavoriteGif,
} from "@/components/chat-message-body";
import { useSettings } from "@/components/providers";
import { normalizeTarget } from "@/lib/settings";

type GifItem = {
  id: string;
  url: string;
  previewUrl: string;
  title: string;
};

type UploadedMediaRow = {
  id: string;
  mime: string;
  kind: string;
  name: string;
};

const GIF_CATEGORIES = [
  { id: "trending", label: "🔥 Trending" },
  { id: "reactions", label: "😂 Reactions" },
  { id: "stickers", label: "🎃 Stickers" },
  { id: "laugh", label: "🤣 Laugh" },
  { id: "hype", label: "🎉 Hype" },
  { id: "dance", label: "💃 Dance" },
  { id: "cool", label: "😎 Cool" },
  { id: "spooky", label: "👻 Spooky" },
  { id: "animals", label: "🐾 Animals" },
  { id: "starred", label: "⭐ Starred" },
  { id: "uploads", label: "📤 Uploads" },
] as const;

export function ChatComposer({
  value,
  onChange,
  onSend,
  placeholder,
  maxLength = 800,
  sending = false,
  disabled = false,
  showCount = false,
  prefixBadge,
  ariaLabel = "Message",
}: {
  value: string;
  onChange: (next: string) => void;
  onSend: (overrideBody?: string) => Promise<void> | void;
  placeholder: string;
  maxLength?: number;
  sending?: boolean;
  disabled?: boolean;
  showCount?: boolean;
  prefixBadge?: ReactNode;
  ariaLabel?: string;
}) {
  const { notify } = useSettings();
  const [tray, setTray] = useState<"none" | "gif" | "link">("none");
  const [draggingFile, setDraggingFile] = useState(false);

  // Link composer state
  const [linkUrl, setLinkUrl] = useState("");
  const [linkCaption, setLinkCaption] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  // GIF picker state
  const [gifQuery, setGifQuery] = useState("");
  const [gifCategory, setGifCategory] = useState<string>("trending");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [uploads, setUploads] = useState<UploadedMediaRow[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [uploadingGif, setUploadingGif] = useState(false);
  const [customGifUrl, setCustomGifUrl] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFavorites(readFavoriteGifs());
    const sync = () => setFavorites(readFavoriteGifs());
    window.addEventListener("pumpkin:fav-gifs-changed", sync);
    return () => window.removeEventListener("pumpkin:fav-gifs-changed", sync);
  }, []);

  const loadUploads = useCallback(async () => {
    try {
      const res = await fetch("/api/media", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { uploads?: UploadedMediaRow[] };
      setUploads((data.uploads ?? []).filter((item) => item.kind === "image"));
    } catch {
      // optional
    }
  }, []);

  const fetchGifs = useCallback(
    async (category: string, query: string) => {
      if (!query.trim() && category === "uploads") {
        await loadUploads();
        return;
      }
      if (!query.trim() && category === "starred") {
        setFavorites(readFavoriteGifs());
        return;
      }

      setGifLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        else params.set("category", category);

        const res = await fetch(`/api/gifs?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { gifs?: GifItem[] };
        setGifs(data.gifs ?? []);
      } catch {
        // ignore transient error
      } finally {
        setGifLoading(false);
      }
    },
    [loadUploads],
  );

  useEffect(() => {
    if (tray !== "gif") return;
    const timer = setTimeout(
      () => {
        void fetchGifs(gifCategory, gifQuery);
      },
      gifQuery.trim() ? 220 : 0,
    );
    return () => clearTimeout(timer);
  }, [fetchGifs, gifCategory, gifQuery, tray]);

  const sendGifUrl = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    setTray("none");
    setCustomGifUrl("");
    await onSend(`[gif](${trimmed})`);
  };

  const uploadAndSendImage = useCallback(
    async (file: File) => {
      setUploadingGif(true);
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/media", { method: "POST", body: form });
        const data = (await res.json()) as {
          media?: { id: string; url: string };
          error?: string;
        };
        if (!res.ok || !data.media) {
          notify(data.error ?? "GIF upload failed");
          return;
        }
        await loadUploads();
        setTray("none");
        await onSend(`[gif](${data.media.url})`);
      } catch {
        notify("GIF upload failed");
      } finally {
        setUploadingGif(false);
      }
    },
    [loadUploads, notify, onSend],
  );

  const submitLink = async (mode: "send" | "insert") => {
    const normalized = normalizeTarget(linkUrl);
    if (!normalized) {
      setLinkError("Enter a valid link (e.g. wikipedia.org or https://example.com)");
      return;
    }
    const caption = linkCaption.trim();
    const formatted = caption ? `${caption} ${normalized}` : normalized;

    setLinkError(null);
    setLinkUrl("");
    setLinkCaption("");
    setTray("none");

    if (mode === "insert") {
      onChange(value.trim() ? `${value.trim()} ${formatted}` : formatted);
    } else {
      await onSend(formatted);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void uploadAndSendImage(file);
          return;
        }
      }
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingFile(false);
    const file = event.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      void uploadAndSendImage(file);
    }
  };

  const showingUploads = gifCategory === "uploads" && !gifQuery.trim();
  const showingStarred = gifCategory === "starred" && !gifQuery.trim();

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingFile(true);
      }}
      onDragLeave={() => setDraggingFile(false)}
      onDrop={handleDrop}
      className={`border-t border-white/10 bg-black/30 transition ${
        draggingFile ? "ring-2 ring-inset ring-[var(--accent)]" : ""
      }`}
    >
      {/* INLINE EXPANDABLE GIF DRAWER */}
      {tray === "gif" ? (
        <div
          role="region"
          aria-label="Animated GIF picker"
          className="animate-rise border-b border-white/10 bg-[#120b07]/95 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-pumpkin-50">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                Send an Animated GIF
              </span>
              <span className="hidden text-[0.62rem] text-pumpkin-50/40 sm:inline">
                Click any GIF to post instantly
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={uploadingGif}
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[0.65rem] font-semibold text-pumpkin-50/90 hover:border-[var(--accent-line)] hover:text-pumpkin-50 disabled:opacity-50"
              >
                {uploadingGif ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3 text-[var(--accent)]" />
                )}
                Upload GIF
              </button>
              <button
                type="button"
                onClick={() => setTray("none")}
                aria-label="Close GIF picker"
                className="rounded-lg p-1 text-pumpkin-50/50 hover:bg-white/10 hover:text-pumpkin-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Search + Direct GIF URL */}
          <div className="mt-2.5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/55 px-3 py-1.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-pumpkin-50/40" />
              <input
                value={gifQuery}
                onChange={(event) => setGifQuery(event.target.value.slice(0, 60))}
                placeholder="Search 900+ GIFs (laugh, fire, skull, dance, cat, pumpkin…)"
                aria-label="Search GIFs"
                autoFocus
                className="min-w-0 flex-1 bg-transparent text-xs text-pumpkin-50 outline-none placeholder:text-pumpkin-50/35"
              />
              {gifQuery ? (
                <button
                  type="button"
                  onClick={() => setGifQuery("")}
                  aria-label="Clear search"
                  className="text-pumpkin-50/40 hover:text-pumpkin-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-1">
              <input
                value={customGifUrl}
                onChange={(event) => setCustomGifUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (/^https?:\/\//i.test(customGifUrl.trim())) {
                      void sendGifUrl(
                        `/api/gifs/image?url=${encodeURIComponent(customGifUrl.trim())}`,
                      );
                    } else {
                      notify("Paste an https:// GIF link");
                    }
                  }
                }}
                placeholder="Paste https://….gif URL"
                aria-label="Paste GIF URL"
                className="field py-1.5 font-mono text-[0.68rem]"
              />
              {customGifUrl.trim() ? (
                <button
                  type="button"
                  onClick={() => {
                    if (/^https?:\/\//i.test(customGifUrl.trim())) {
                      void sendGifUrl(
                        `/api/gifs/image?url=${encodeURIComponent(customGifUrl.trim())}`,
                      );
                    } else {
                      notify("Paste an https:// GIF link");
                    }
                  }}
                  className="btn-accent shrink-0 rounded-xl px-2.5 py-1.5 text-[0.68rem] font-bold"
                >
                  Send
                </button>
              ) : null}
            </div>
          </div>

          {/* Category Tabs */}
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {GIF_CATEGORIES.map((cat) => {
              const active = !gifQuery.trim() && gifCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setGifQuery("");
                    setGifCategory(cat.id);
                  }}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[0.65rem] font-semibold transition ${
                    active
                      ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
                      : "border-white/10 bg-white/[0.04] text-pumpkin-50/60 hover:text-pumpkin-50"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Responsive GIF Grid */}
          <div className="mt-2 h-52 overflow-y-auto pr-1 sm:h-56">
            {gifLoading ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-pumpkin-50/45">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                Loading animated GIFs…
              </div>
            ) : showingUploads ? (
              uploads.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-pumpkin-50/45">
                  <p>No uploaded GIFs yet — upload from your device or paste an image.</p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-accent mt-2.5 rounded-xl px-3.5 py-1.5 text-xs font-bold"
                  >
                    Choose GIF / Image
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {uploads.map((row) => {
                    const url = `/api/media/${row.id}`;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => void sendGifUrl(url)}
                        title={row.name}
                        className="group relative h-24 overflow-hidden rounded-xl border border-white/10 bg-black/55 transition hover:border-[var(--accent-line)]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={row.name}
                          loading="lazy"
                          className="h-full w-full object-contain p-1 transition duration-200 group-hover:scale-105"
                        />
                      </button>
                    );
                  })}
                </div>
              )
            ) : showingStarred ? (
              favorites.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-pumpkin-50/45">
                  <Star className="mb-1.5 h-5 w-5 text-amber-300/60" />
                  <p>Star any GIF in the picker or in chat to save it here for 1-click access.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {favorites.map((favUrl) => (
                    <div
                      key={favUrl}
                      className="group relative h-24 overflow-hidden rounded-xl border border-white/10 bg-black/55 transition hover:border-[var(--accent-line)]"
                    >
                      <button
                        type="button"
                        onClick={() => void sendGifUrl(favUrl)}
                        className="h-full w-full"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={favUrl}
                          alt="Starred GIF"
                          loading="lazy"
                          className="h-full w-full object-contain p-1 transition duration-200 group-hover:scale-105"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFavorites(toggleFavoriteGif(favUrl))}
                        title="Remove from Starred"
                        aria-label="Unstar GIF"
                        className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-md bg-black/70 text-amber-300"
                      >
                        <Star className="h-3 w-3 fill-current" />
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : gifs.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-pumpkin-50/45">
                No GIFs matched “{gifQuery}” — try another word or paste a GIF link.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {gifs.map((gif) => {
                  const isStarred = favorites.includes(gif.url);
                  const isSticker = gif.url.includes("fonts.gstatic.com");
                  return (
                    <div
                      key={gif.id}
                      className="group relative h-24 overflow-hidden rounded-xl border border-white/10 bg-black/55 transition hover:border-[var(--accent-line)]"
                    >
                      <button
                        type="button"
                        onClick={() => void sendGifUrl(gif.url)}
                        title={`Send ${gif.title}`}
                        className="h-full w-full"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={gif.previewUrl}
                          alt={gif.title}
                          loading="lazy"
                          className={`h-full w-full transition duration-200 group-hover:scale-105 ${
                            isSticker ? "object-contain p-2" : "object-cover"
                          }`}
                        />
                        <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 via-black/35 to-transparent px-2 py-1 text-left text-[0.58rem] font-semibold text-white/90">
                          {gif.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFavorites(toggleFavoriteGif(gif.url));
                        }}
                        title={isStarred ? "Unstar GIF" : "Star GIF"}
                        aria-label={isStarred ? "Unstar GIF" : "Star GIF"}
                        className={`absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-md backdrop-blur transition ${
                          isStarred
                            ? "bg-amber-400/25 text-amber-300 opacity-100"
                            : "bg-black/65 text-white/70 opacity-0 group-hover:opacity-100 hover:text-amber-200"
                        }`}
                      >
                        <Star className={`h-3 w-3 ${isStarred ? "fill-current" : ""}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* INLINE EXPANDABLE LINK SENDER DRAWER */}
      {tray === "link" ? (
        <div
          role="region"
          aria-label="Share a link"
          className="animate-rise border-b border-white/10 bg-[#120b07]/95 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-bold text-pumpkin-50">
              <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
              Send a Link (Opens in Pumpkin Browser)
            </p>
            <button
              type="button"
              onClick={() => setTray("none")}
              aria-label="Close link sender"
              className="rounded-lg p-1 text-pumpkin-50/50 hover:bg-white/10 hover:text-pumpkin-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <input
              value={linkUrl}
              onChange={(event) => {
                setLinkError(null);
                setLinkUrl(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void submitLink("send");
                }
              }}
              placeholder="https://wikipedia.org or youtube.com"
              aria-label="Website URL"
              autoFocus
              className="field py-2 font-mono text-xs"
            />
            <input
              value={linkCaption}
              onChange={(event) => setLinkCaption(event.target.value.slice(0, 140))}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void submitLink("send");
                }
              }}
              placeholder="Optional note (e.g. check this out)"
              aria-label="Link caption"
              className="field py-2 text-xs"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void submitLink("send")}
                className="btn-accent flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold sm:flex-initial"
              >
                <Send className="h-3 w-3" /> Send Link
              </button>
              <button
                type="button"
                onClick={() => void submitLink("insert")}
                className="btn-ghost flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-pumpkin-50/80"
              >
                <Plus className="h-3 w-3" /> Insert
              </button>
            </div>
          </div>

          {linkError ? (
            <p className="mt-2 rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1.5 text-[0.66rem] text-red-200">
              {linkError}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Hidden File Input for GIF Upload / Paste */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/gif,image/webp,image/png,image/jpeg"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void uploadAndSendImage(file);
          event.target.value = "";
        }}
      />

      {/* MESSAGE COMPOSER BAR */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSend();
        }}
        className="flex items-center gap-1.5 px-3 py-2.5 sm:gap-2"
      >
        <button
          type="button"
          disabled={disabled || sending}
          onClick={() => setTray((prev) => (prev === "gif" ? "none" : "gif"))}
          title="Open Animated GIF Picker"
          aria-label="Open GIF picker"
          aria-expanded={tray === "gif"}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold tracking-wide transition disabled:opacity-40 ${
            tray === "gif"
              ? "border-[var(--accent-line)] bg-[var(--accent)] text-[#1b0c02] shadow"
              : "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50 hover:brightness-110"
          }`}
        >
          <Film className="h-3.5 w-3.5" />
          <span>GIF</span>
        </button>

        <button
          type="button"
          disabled={disabled || sending}
          onClick={() => {
            setLinkError(null);
            setTray((prev) => (prev === "link" ? "none" : "link"));
          }}
          title="Send a link that opens in Pumpkin Browser"
          aria-label="Send a link"
          aria-expanded={tray === "link"}
          className={`flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition disabled:opacity-40 ${
            tray === "link"
              ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
              : "border-white/12 bg-white/[0.05] text-pumpkin-50/75 hover:border-white/25 hover:text-pumpkin-50"
          }`}
        >
          <Link2 className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="hidden sm:inline">Link</span>
        </button>

        {prefixBadge}

        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onPaste={handlePaste}
          placeholder={placeholder}
          maxLength={maxLength}
          aria-label={ariaLabel}
          disabled={disabled}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/45 px-3 py-2.5 text-xs text-pumpkin-50 outline-none transition placeholder:text-pumpkin-50/30 focus:border-[var(--accent-line)]"
        />

        {showCount ? (
          <span className="hidden text-[0.6rem] text-pumpkin-50/25 md:block">
            {value.length}/{maxLength}
          </span>
        ) : null}

        <button
          type="submit"
          disabled={disabled || sending || !value.trim()}
          className="btn-accent flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold disabled:opacity-50"
        >
          {sending || uploadingGif ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          Send
        </button>
      </form>
    </div>
  );
}
