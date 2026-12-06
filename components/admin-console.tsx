"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Crown,
  Delete,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  MessagesSquare,
  MicOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Unlock,
  UserX,
  Users,
  Waypoints,
} from "lucide-react";
import { AvatarView } from "@/components/avatar-view";
import { useSettings } from "@/components/providers";
import { useSiteAdmin } from "@/components/site-admin-provider";
import { ACTIVITIES } from "@/lib/activities";
import { adminFetch } from "@/lib/session-client";
import { ACCENTS } from "@/lib/settings";
import type { AnnouncementTone, SiteConfigState } from "@/lib/site-types";

type AdminDashboardData = {
  config: SiteConfigState;
  stats: {
    users: number;
    online: number;
    mirrors: number;
    groups: number;
    voiceActive: number;
    recentMessages: number;
  };
  users: {
    id: string;
    username: string;
    displayName: string;
    avatar: string;
    effect: string;
    activeSessions: number;
    createdAt: string;
    lastSeenAt: string;
  }[];
  online: {
    visitorId: string;
    name: string;
    member: boolean;
    path: string;
    lastSeenAt: string;
  }[];
  mirrors: {
    id: number;
    code: string;
    label: string;
    target: string;
    visits: number;
    createdAt: string;
  }[];
  groups: {
    id: number;
    name: string;
    creator: string;
    members: number;
    createdAt: string;
  }[];
  voicePeers: {
    peerId: string;
    roomKey: string;
    scope: string;
    displayName: string;
    muted: boolean;
    speaking: boolean;
  }[];
  messages: {
    id: number;
    room: string;
    author: string;
    body: string;
    createdAt: string;
  }[];
};

type AdminTab = "site" | "users" | "chat" | "systems";

function SwitchRow({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-black/30 px-3.5 py-2.5">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-pumpkin-50">{label}</p>
        <p className="mt-0.5 text-[0.66rem] leading-relaxed text-pumpkin-50/45">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${
          checked ? "border-[var(--accent-line)] bg-[var(--accent)]" : "border-white/15 bg-white/10"
        }`}
      >
        <span
          className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${
            checked ? "left-[18px] bg-[#180d06]" : "left-0.5 bg-white/60"
          }`}
        />
      </button>
    </div>
  );
}

function AdminPinGate() {
  const { unlockAdmin } = useSiteAdmin();
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attemptUnlock = useCallback(
    async (candidate: string) => {
      const trimmed = candidate.trim();
      if (!trimmed || submitting) return;
      setSubmitting(true);
      setError(null);
      const res = await unlockAdmin(trimmed);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error ?? "Invalid administrator code.");
        setCode("");
      }
    },
    [submitting, unlockAdmin],
  );

  const pressDigit = (digit: string) => {
    setError(null);
    const next = `${code}${digit}`.slice(0, 8);
    setCode(next);
    if (next.length === 4) {
      void attemptUnlock(next);
    }
  };

  return (
    <section className="glass relative mx-auto max-w-md overflow-hidden rounded-[28px] border border-[var(--accent-line)] p-6 sm:p-8">
      <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-[var(--accent-glow)] opacity-25 blur-[80px]" />

      <div className="relative text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-lg">
          <Lock className="h-6 w-6" />
        </span>
        <p className="section-label mt-4">administrator access</p>
        <h2 className="mt-1 text-2xl font-black tracking-tight text-pumpkin-50">
          Unlock Admin Mode
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-pumpkin-50/50">
          Enter the administrator passcode. Unlocking grants direct site control{" "}
          <strong className="text-pumpkin-50/80">only on this browser</strong> — every other
          visitor stays standard.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void attemptUnlock(code);
          }}
          className="mt-5 space-y-3"
        >
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={code}
            onChange={(event) => {
              const next = event.target.value.slice(0, 12);
              setError(null);
              setCode(next);
              if (next.trim().length === 4) {
                void attemptUnlock(next);
              }
            }}
            placeholder="Enter admin passcode"
            aria-label="Administrator passcode"
            autoFocus
            className="field text-center font-mono text-lg font-bold tracking-[0.35em]"
          />

          {error ? (
            <p className="rounded-xl border border-red-400/30 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-200">
              {error}
            </p>
          ) : null}

          <div className="grid grid-cols-3 gap-2 pt-1">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => pressDigit(digit)}
                disabled={submitting}
                className="btn-ghost rounded-xl py-2.5 font-mono text-sm font-bold text-pumpkin-50 hover:text-[var(--accent)] disabled:opacity-50"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCode("");
                setError(null);
              }}
              disabled={submitting}
              className="btn-ghost flex items-center justify-center rounded-xl py-2.5 text-xs font-semibold text-pumpkin-50/65"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => pressDigit("0")}
              disabled={submitting}
              className="btn-ghost rounded-xl py-2.5 font-mono text-sm font-bold text-pumpkin-50 hover:text-[var(--accent)] disabled:opacity-50"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => setCode((prev) => prev.slice(0, -1))}
              disabled={submitting}
              aria-label="Backspace"
              className="btn-ghost flex items-center justify-center rounded-xl py-2.5 text-pumpkin-50/65"
            >
              <Delete className="h-4 w-4" />
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || !code.trim()}
            className="btn-accent flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Unlock className="h-4 w-4" />
            )}
            Unlock Administrator Console
          </button>
        </form>
      </div>
    </section>
  );
}

export function AdminConsole() {
  const {
    isAdmin,
    adminToken,
    siteConfig,
    lockAdmin,
    handleAdminUnauthorized,
    applySiteConfigLocal,
    refreshSiteState,
  } = useSiteAdmin();
  const { notify } = useSettings();

  const [tab, setTab] = useState<AdminTab>("site");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [draft, setDraft] = useState<SiteConfigState>(siteConfig);
  const draftDirtyRef = useRef(false);

  const [announceInput, setAnnounceInput] = useState<string>(siteConfig.announcement ?? "");
  const [announceTone, setAnnounceTone] = useState<AnnouncementTone>(
    siteConfig.announcementTone ?? "ember",
  );
  const [announceAlsoChat, setAnnounceAlsoChat] = useState(true);
  const announceDirtyRef = useRef(false);

  const [broadcastRoom, setBroadcastRoom] = useState<string>("all");
  const [broadcastBody, setBroadcastBody] = useState("");
  const [mirrorLabel, setMirrorLabel] = useState("");
  const [activitySearch, setActivitySearch] = useState("");
  const [editingUser, setEditingUser] = useState<{
    id: string;
    displayName: string;
    newPassword: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const response = await adminFetch(
        "/api/admin/dashboard",
        { cache: "no-store" },
        adminToken,
      );
      if (response.status === 401) {
        handleAdminUnauthorized();
        notify("Admin session expired — enter 8764 to continue");
        return;
      }
      if (!response.ok) return;
      const payload = (await response.json()) as AdminDashboardData;
      setData(payload);
      if (payload.config) {
        if (!draftDirtyRef.current) {
          setDraft(payload.config);
        }
        if (!announceDirtyRef.current) {
          setAnnounceInput(payload.config.announcement);
          setAnnounceTone(payload.config.announcementTone);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [adminToken, handleAdminUnauthorized, isAdmin, notify]);

  useEffect(() => {
    if (!isAdmin) {
      setData(null);
      draftDirtyRef.current = false;
      announceDirtyRef.current = false;
      return;
    }
    void loadDashboard();
    const timer = setInterval(() => void loadDashboard(), 8000);
    return () => clearInterval(timer);
  }, [isAdmin, loadDashboard]);

  const runCommand = useCallback(
    async (key: string, payload: Record<string, unknown>) => {
      setBusy(key);
      try {
        const response = await adminFetch(
          "/api/admin/control",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
          adminToken,
        );
        const result = (await response.json()) as {
          ok?: boolean;
          message?: string;
          error?: string;
          config?: SiteConfigState;
        };
        if (response.status === 401) {
          handleAdminUnauthorized();
          notify("Admin session expired — re-enter 8764");
          return false;
        }
        if (!response.ok || !result.ok) {
          notify(result.error ?? "Administrator command failed");
          return false;
        }
        if (result.config) {
          draftDirtyRef.current = false;
          announceDirtyRef.current = false;
          applySiteConfigLocal(result.config);
          setDraft(result.config);
          setAnnounceInput(result.config.announcement);
          setAnnounceTone(result.config.announcementTone);
        }
        if (result.message) notify(result.message);
        await Promise.all([loadDashboard(), refreshSiteState()]);
        return true;
      } catch {
        notify("Could not reach administrator endpoint");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [
      adminToken,
      applySiteConfigLocal,
      handleAdminUnauthorized,
      loadDashboard,
      notify,
      refreshSiteState,
    ],
  );

  const filteredActivities = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    if (!q) return ACTIVITIES;
    return ACTIVITIES.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [activitySearch]);

  if (!isAdmin) {
    return <AdminPinGate />;
  }

  const toggleActivitySlug = (slug: string) => {
    const disabled = new Set(draft.disabledSlugs);
    if (disabled.has(slug)) disabled.delete(slug);
    else disabled.add(slug);
    const nextList = [...disabled];
    setDraft((prev) => ({ ...prev, disabledSlugs: nextList }));
    void runCommand(`slug:${slug}`, { action: "update_site", disabledSlugs: nextList });
  };

  return (
    <div className="space-y-4">
      {/* Top Status & Session Lock Header */}
      <section className="glass relative overflow-hidden rounded-[26px] border border-[var(--accent-line)] p-5">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[var(--accent-glow)] opacity-25 blur-[80px]" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)]">
              <Crown className="h-6 w-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-black tracking-tight text-pumpkin-50 sm:text-2xl">
                  Administrator Control Center
                </h2>
                <span className="rounded-full border border-emerald-400/35 bg-emerald-400/12 px-2.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-emerald-200">
                  unlocked for you only
                </span>
              </div>
              <p className="mt-0.5 text-xs text-pumpkin-50/50">
                Changes made here update the live site directly for all visitors.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className="btn-ghost flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-pumpkin-50/80"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void lockAdmin()}
              className="flex items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 py-2 text-xs font-bold text-red-100 transition hover:bg-red-500/25"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock Admin
            </button>
          </div>
        </div>

        {/* Live Stat Strip */}
        <div className="relative mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Online Now", value: data?.stats.online ?? 0 },
            { label: "Accounts", value: data?.stats.users ?? 0 },
            { label: "Voice Peers", value: data?.stats.voiceActive ?? 0 },
            { label: "Live Mirrors", value: data?.stats.mirrors ?? 0 },
            { label: "Private Groups", value: data?.stats.groups ?? 0 },
            {
              label: "Enabled Titles",
              value: ACTIVITIES.length - draft.disabledSlugs.length,
            },
          ].map((stat) => (
            <div key={stat.label} className="glass-soft rounded-xl px-3 py-2.5">
              <p className="text-lg font-black text-pumpkin-50">{stat.value}</p>
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-pumpkin-50/40">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Instant Site-Wide Announcement Bar */}
      <section className="glass rounded-2xl border border-[var(--accent-line)] p-4">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void runCommand("announce_live", {
              action: "announce",
              announcement: announceInput,
              announcementTone: announceTone,
              postToChat: announceAlsoChat,
            });
          }}
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-[var(--accent)]" />
              <h3 className="text-sm font-bold text-pumpkin-50">Make a Live Announcement</h3>
              {siteConfig.announcement ? (
                <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-emerald-200">
                  banner active
                </span>
              ) : null}
            </div>

            {siteConfig.announcement ? (
              <button
                type="button"
                disabled={busy === "clear_announce"}
                onClick={() => {
                  announceDirtyRef.current = false;
                  setAnnounceInput("");
                  void runCommand("clear_announce", {
                    action: "announce",
                    announcement: "",
                    announcementTone: announceTone,
                    postToChat: false,
                  });
                }}
                className="rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 py-1 text-[0.65rem] font-bold text-red-200 hover:bg-red-500/25 disabled:opacity-50"
              >
                Clear Active Banner
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={announceInput}
              onChange={(event) => {
                announceDirtyRef.current = true;
                setAnnounceInput(event.target.value.slice(0, 280));
              }}
              maxLength={280}
              placeholder="Type an announcement for everyone on the site and press Announce Live…"
              aria-label="Live site announcement"
              className="field flex-1"
            />
            <button
              type="submit"
              disabled={busy === "announce_live" || !announceInput.trim()}
              className="btn-accent flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
            >
              {busy === "announce_live" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Megaphone className="h-4 w-4" />
              )}
              Announce Live
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.66rem] text-pumpkin-50/45">Style:</span>
              {(["ember", "emerald", "amber", "crimson"] as AnnouncementTone[]).map((tone) => (
                <button
                  key={tone}
                  type="button"
                  onClick={() => {
                    announceDirtyRef.current = true;
                    setAnnounceTone(tone);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-[0.62rem] font-bold uppercase transition ${
                    announceTone === tone
                      ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
                      : "border-white/10 bg-white/[0.04] text-pumpkin-50/50 hover:text-pumpkin-50"
                  }`}
                >
                  {tone}
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[0.7rem] text-pumpkin-50/75">
              <input
                type="checkbox"
                checked={announceAlsoChat}
                onChange={(event) => setAnnounceAlsoChat(event.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              Also post to all 3 public chatrooms
            </label>
          </div>
        </form>
      </section>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "site", label: "Site & Emergency", icon: SlidersHorizontal },
            { id: "users", label: "Users & Online", icon: Users },
            { id: "chat", label: "Chat & Groups", icon: MessagesSquare },
            { id: "systems", label: "Mirrors, Voice & Library", icon: Waypoints },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
                  : "border-white/10 bg-black/30 text-pumpkin-50/60 hover:text-pumpkin-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SITE & EMERGENCY CONTROLS */}
      {tab === "site" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <section className="glass space-y-3.5 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <p className="section-label flex items-center gap-1.5">
                <Megaphone className="h-3.5 w-3.5 text-[var(--accent)]" /> live branding &amp;
                announcement
              </p>
              <button
                type="button"
                onClick={() =>
                  void runCommand("save_site", {
                    action: "update_site",
                    ...draft,
                  })
                }
                disabled={busy === "save_site"}
                className="btn-accent flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold disabled:opacity-60"
              >
                {busy === "save_site" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Publish Live
              </button>
            </div>

            <label className="block">
              <span className="section-label">hero wordmark title</span>
              <input
                value={draft.siteTitle}
                onChange={(e) => setDraft((p) => ({ ...p, siteTitle: e.target.value }))}
                maxLength={40}
                placeholder="pumpkin"
                className="field mt-1.5 font-bold"
              />
            </label>

            <label className="block">
              <span className="section-label">hero subtitle tagline</span>
              <textarea
                rows={2}
                value={draft.siteTagline}
                onChange={(e) => setDraft((p) => ({ ...p, siteTagline: e.target.value }))}
                maxLength={320}
                className="field mt-1.5 resize-none text-xs leading-relaxed"
              />
            </label>

            <label className="block">
              <span className="section-label">global top announcement banner</span>
              <input
                value={draft.announcement}
                onChange={(e) => setDraft((p) => ({ ...p, announcement: e.target.value }))}
                maxLength={280}
                placeholder="Leave blank for no banner — or type a live alert for everyone"
                className="field mt-1.5"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[0.65rem] text-pumpkin-50/45">Banner style:</span>
                {(["ember", "emerald", "amber", "crimson"] as AnnouncementTone[]).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, announcementTone: tone }))}
                    className={`rounded-full border px-2.5 py-0.5 text-[0.62rem] font-bold uppercase transition ${
                      draft.announcementTone === tone
                        ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
                        : "border-white/10 bg-white/[0.04] text-pumpkin-50/50"
                    }`}
                  >
                    {tone}
                  </button>
                ))}
              </div>
              {draft.announcement ? (
                <button
                  type="button"
                  onClick={() => {
                    const cleared = { ...draft, announcement: "" };
                    setDraft(cleared);
                    void runCommand("clear_ann", { action: "update_site", announcement: "" });
                  }}
                  className="text-[0.66rem] font-semibold text-red-300 hover:underline"
                >
                  Clear banner
                </button>
              ) : null}
            </div>

            <div>
              <span className="section-label">default site accent theme</span>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {ACCENTS.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, defaultAccent: acc.id }))}
                    className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                      draft.defaultAccent === acc.id
                        ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50"
                        : "border-white/10 bg-black/30 text-pumpkin-50/60"
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ background: acc.swatch }}
                    />
                    <span className="truncate">{acc.name}</span>
                    {draft.defaultAccent === acc.id ? (
                      <Check className="ml-auto h-3 w-3 text-[var(--accent)]" />
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <div className="space-y-4">
            {/* Access & Lockdown Switches */}
            <section className="glass space-y-2.5 rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <p className="section-label flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent)]" /> live site switches
                </p>
                <button
                  type="button"
                  onClick={() => void runCommand("reset_site", { action: "reset_site" })}
                  disabled={busy === "reset_site"}
                  className="flex items-center gap-1 text-[0.65rem] font-semibold text-pumpkin-50/55 hover:text-pumpkin-50"
                >
                  <RotateCcw className="h-3 w-3" /> Reset defaults
                </button>
              </div>

              <SwitchRow
                checked={draft.maintenanceMode}
                onChange={(val) => {
                  setDraft((p) => ({ ...p, maintenanceMode: val }));
                  void runCommand("maint", {
                    action: "update_site",
                    maintenanceMode: val,
                    maintenanceMessage: draft.maintenanceMessage,
                  });
                }}
                label="Maintenance Lockdown"
                hint="Replaces the entire site with a lock screen for visitors. Your unlocked Admin browser stays inside."
              />

              {draft.maintenanceMode ? (
                <div className="flex gap-2">
                  <input
                    value={draft.maintenanceMessage}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, maintenanceMessage: e.target.value }))
                    }
                    placeholder="Lockdown message shown to visitors"
                    className="field text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void runCommand("maint_msg", {
                        action: "update_site",
                        maintenanceMessage: draft.maintenanceMessage,
                      })
                    }
                    className="btn-accent shrink-0 rounded-xl px-3 text-xs font-bold"
                  >
                    Save
                  </button>
                </div>
              ) : null}

              <SwitchRow
                checked={draft.chatLocked}
                onChange={(val) => {
                  setDraft((p) => ({ ...p, chatLocked: val }));
                  void runCommand("chat_lock", { action: "update_site", chatLocked: val });
                }}
                label="Freeze Public Chatrooms"
                hint="Stops non-admins from sending new messages in Main, Gaming, and Dev."
              />

              <SwitchRow
                checked={draft.voiceLocked}
                onChange={(val) => {
                  setDraft((p) => ({ ...p, voiceLocked: val }));
                  void runCommand("voice_lock", { action: "update_site", voiceLocked: val });
                }}
                label="Lock Public Voice Lounges"
                hint="Prevents non-admins from joining the open Everyone Online voice rooms."
              />

              <SwitchRow
                checked={draft.signupsEnabled}
                onChange={(val) => {
                  setDraft((p) => ({ ...p, signupsEnabled: val }));
                  void runCommand("signup_toggle", { action: "update_site", signupsEnabled: val });
                }}
                label="Allow New Account Registrations"
                hint="Turn off to make pumpkin invite-only for existing accounts."
              />
            </section>

            {/* Emergency Mass Panic Trigger */}
            <section className="glass rounded-2xl border border-red-400/30 bg-red-500/[0.05] p-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-300" />
                <p className="text-xs font-bold uppercase tracking-wider text-red-200">
                  Emergency Mass Panic Redirect
                </p>
              </div>
              <p className="mt-1 text-[0.7rem] leading-relaxed text-pumpkin-50/55">
                Instantly redirects every non-admin browser currently open on pumpkin to the safe
                educational URL below. Your admin session stays here.
              </p>

              <input
                value={draft.forcePanicUrl}
                onChange={(e) => setDraft((p) => ({ ...p, forcePanicUrl: e.target.value }))}
                placeholder="https://classroom.google.com/"
                className="field mt-2.5 font-mono text-xs"
              />

              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  { label: "Google Classroom", url: "https://classroom.google.com/" },
                  { label: "Canvas", url: "https://canvas.instructure.com/" },
                  { label: "Khan Academy", url: "https://www.khanacademy.org/" },
                  { label: "Wikipedia", url: "https://en.wikipedia.org/" },
                ].map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, forcePanicUrl: preset.url }))}
                    className="rounded-full border border-white/10 bg-black/35 px-2.5 py-0.5 text-[0.62rem] text-pumpkin-50/65 hover:border-red-300/40 hover:text-pumpkin-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  void runCommand("mass_panic", {
                    action: "trigger_mass_panic",
                    url: draft.forcePanicUrl,
                  })
                }
                disabled={busy === "mass_panic"}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/45 bg-red-500/25 px-4 py-2.5 text-xs font-bold text-red-100 transition hover:bg-red-500/35 disabled:opacity-50"
              >
                {busy === "mass_panic" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                Redirect All Visitors Now
              </button>
            </section>
          </div>
        </div>
      ) : null}

      {/* TAB 2: USERS & ONLINE VISITORS */}
      {tab === "users" ? (
        <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <section className="glass rounded-2xl p-4">
            <p className="section-label">online right now · {data?.online.length ?? 0}</p>
            <div className="mt-3 max-h-[480px] space-y-1.5 overflow-y-auto pr-0.5">
              {(data?.online ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-pumpkin-50/40">No active visitors.</p>
              ) : (
                (data?.online ?? []).map((visitor) => (
                  <div
                    key={visitor.visitorId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/30 px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-pumpkin-50">{visitor.name}</p>
                      <p className="truncate font-mono text-[0.6rem] text-pumpkin-50/45">
                        {visitor.member ? "member" : "guest"} · {visitor.path}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runCommand(`kick_vis:${visitor.visitorId}`, {
                          action: "kick_visitor",
                          visitorId: visitor.visitorId,
                        })
                      }
                      title="Remove from online presence"
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[0.62rem] font-semibold text-pumpkin-50/65 hover:border-red-400/40 hover:text-red-200"
                    >
                      Clear
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="glass rounded-2xl p-4">
            <p className="section-label">registered accounts · {data?.users.length ?? 0}</p>
            <div className="mt-3 space-y-2">
              {(data?.users ?? []).length === 0 ? (
                <p className="py-8 text-center text-xs text-pumpkin-50/40">
                  No registered accounts yet.
                </p>
              ) : (
                (data?.users ?? []).map((account) => {
                  const isEditing = editingUser?.id === account.id;
                  return (
                    <div
                      key={account.id}
                      className="rounded-xl border border-white/[0.07] bg-black/30 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AvatarView
                            avatar={account.avatar}
                            name={account.displayName}
                            size={34}
                            effect={account.effect}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-pumpkin-50">
                              {account.displayName}{" "}
                              <span className="font-normal text-pumpkin-50/45">
                                @{account.username}
                              </span>
                            </p>
                            <p className="text-[0.6rem] text-pumpkin-50/40">
                              {account.activeSessions} active session
                              {account.activeSessions === 1 ? "" : "s"} · joined{" "}
                              {new Date(account.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingUser(
                                isEditing
                                  ? null
                                  : {
                                      id: account.id,
                                      displayName: account.displayName,
                                      newPassword: "",
                                    },
                              )
                            }
                            className="btn-ghost flex items-center gap-1 rounded-lg px-2.5 py-1 text-[0.65rem] font-semibold text-pumpkin-50/80"
                          >
                            <KeyRound className="h-3 w-3" />
                            {isEditing ? "Close" : "Manage"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runCommand(`kick_u:${account.id}`, {
                                action: "kick_user_sessions",
                                userId: account.id,
                              })
                            }
                            title="Force sign-out on all devices"
                            className="btn-ghost flex items-center gap-1 rounded-lg px-2 py-1 text-[0.65rem] font-semibold text-amber-200/85"
                          >
                            <LogOut className="h-3 w-3" /> Sign out
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runCommand(`del_u:${account.id}`, {
                                action: "delete_user",
                                userId: account.id,
                              })
                            }
                            title="Delete account"
                            className="flex items-center gap-1 rounded-lg border border-red-400/30 bg-red-500/15 px-2 py-1 text-[0.65rem] font-semibold text-red-200 hover:bg-red-500/25"
                          >
                            <UserX className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </div>

                      {isEditing && editingUser ? (
                        <div className="mt-3 grid gap-2 border-t border-white/10 pt-3 sm:grid-cols-2">
                          <div className="flex gap-1.5">
                            <input
                              value={editingUser.displayName}
                              onChange={(e) =>
                                setEditingUser({ ...editingUser, displayName: e.target.value })
                              }
                              placeholder="New display name"
                              className="field py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await runCommand(`ren:${account.id}`, {
                                  action: "rename_user",
                                  userId: account.id,
                                  displayName: editingUser.displayName,
                                });
                                if (ok) setEditingUser(null);
                              }}
                              className="btn-accent shrink-0 rounded-xl px-3 text-xs font-bold"
                            >
                              Rename
                            </button>
                          </div>

                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={editingUser.newPassword}
                              onChange={(e) =>
                                setEditingUser({ ...editingUser, newPassword: e.target.value })
                              }
                              placeholder="Set new password"
                              className="field py-1.5 font-mono text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await runCommand(`pw:${account.id}`, {
                                  action: "reset_user_password",
                                  userId: account.id,
                                  newPassword: editingUser.newPassword,
                                });
                                if (ok) setEditingUser(null);
                              }}
                              className="btn-accent shrink-0 rounded-xl px-3 text-xs font-bold"
                            >
                              Set PW
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 3: CHAT & GROUPS MODERATION */}
      {tab === "chat" ? (
        <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="space-y-4">
            <section className="glass space-y-3 rounded-2xl p-4">
              <p className="section-label">official admin chat broadcast</p>
              <select
                value={broadcastRoom}
                onChange={(e) => setBroadcastRoom(e.target.value)}
                className="field text-xs"
              >
                <option value="all" className="bg-[#140d09]">
                  All 3 public rooms (Main + Gaming + Dev)
                </option>
                <option value="main" className="bg-[#140d09]">
                  #main only
                </option>
                <option value="gaming" className="bg-[#140d09]">
                  #gaming only
                </option>
                <option value="dev" className="bg-[#140d09]">
                  #dev only
                </option>
              </select>
              <textarea
                rows={3}
                value={broadcastBody}
                onChange={(e) => setBroadcastBody(e.target.value)}
                maxLength={600}
                placeholder="Post an official message as pumpkin [ADMIN]…"
                className="field resize-none text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  const ok = await runCommand("bcast", {
                    action: "broadcast_chat",
                    room: broadcastRoom,
                    body: broadcastBody,
                  });
                  if (ok) setBroadcastBody("");
                }}
                disabled={busy === "bcast" || !broadcastBody.trim()}
                className="btn-accent flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> Send Admin Broadcast
              </button>
            </section>

            <section className="glass space-y-2.5 rounded-2xl p-4">
              <p className="section-label">clear public chatrooms</p>
              <div className="grid grid-cols-2 gap-2">
                {(["main", "gaming", "dev", "all"] as const).map((room) => (
                  <button
                    key={room}
                    type="button"
                    onClick={() =>
                      void runCommand(`purge:${room}`, {
                        action: "purge_chat_room",
                        room,
                      })
                    }
                    className="rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20"
                  >
                    Clear {room === "all" ? "ALL rooms" : `#${room}`}
                  </button>
                ))}
              </div>
            </section>

            <section className="glass rounded-2xl p-4">
              <p className="section-label">private groups · {data?.groups.length ?? 0}</p>
              <div className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto">
                {(data?.groups ?? []).length === 0 ? (
                  <p className="py-4 text-center text-xs text-pumpkin-50/40">No private groups.</p>
                ) : (
                  (data?.groups ?? []).map((group) => (
                    <div
                      key={group.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/30 px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-pumpkin-50">{group.name}</p>
                        <p className="text-[0.6rem] text-pumpkin-50/40">
                          {group.members} members · by {group.creator}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runCommand(`del_grp:${group.id}`, {
                            action: "delete_group",
                            id: group.id,
                          })
                        }
                        className="rounded-lg border border-red-400/30 bg-red-500/15 p-1.5 text-red-200 hover:bg-red-500/25"
                        aria-label={`Delete ${group.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          <section className="glass rounded-2xl p-4">
            <p className="section-label">recent public messages · {data?.messages.length ?? 0}</p>
            <div className="mt-3 max-h-[580px] space-y-2 overflow-y-auto pr-1">
              {(data?.messages ?? []).length === 0 ? (
                <p className="py-10 text-center text-xs text-pumpkin-50/40">No messages in rooms.</p>
              ) : (
                (data?.messages ?? []).map((msg) => (
                  <div
                    key={msg.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[0.65rem]">
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono uppercase text-pumpkin-50/70">
                          #{msg.room}
                        </span>
                        <span className="font-bold text-pumpkin-50">{msg.author}</span>
                        <span className="text-pumpkin-50/35">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-xs text-pumpkin-50/80">{msg.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runCommand(`del_msg:${msg.id}`, {
                          action: "delete_chat_message",
                          id: msg.id,
                        })
                      }
                      aria-label="Delete message"
                      className="shrink-0 rounded-lg p-1.5 text-pumpkin-50/35 transition hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 4: MIRRORS, VOICE & LIBRARY */}
      {tab === "systems" ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Mirrors Control */}
            <section className="glass rounded-2xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="section-label flex items-center gap-1.5">
                  <Waypoints className="h-3.5 w-3.5 text-[var(--accent)]" /> mirror links ·{" "}
                  {data?.mirrors.length ?? 0}
                </p>
                <button
                  type="button"
                  onClick={() => void runCommand("rot_mirrors", { action: "rotate_all_mirrors" })}
                  className="rounded-lg border border-amber-400/35 bg-amber-400/12 px-2.5 py-1 text-[0.65rem] font-bold text-amber-100 hover:bg-amber-400/20"
                >
                  Retire All &amp; Rotate
                </button>
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  value={mirrorLabel}
                  onChange={(e) => setMirrorLabel(e.target.value)}
                  placeholder="New mirror label (optional)"
                  className="field py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await runCommand("forge_m", {
                      action: "forge_mirror",
                      label: mirrorLabel,
                    });
                    if (ok) setMirrorLabel("");
                  }}
                  className="btn-accent flex shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold"
                >
                  <Plus className="h-3.5 w-3.5" /> Forge
                </button>
              </div>

              <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto">
                {(data?.mirrors ?? []).map((mirror) => (
                  <div
                    key={mirror.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-pumpkin-50">
                        {mirror.label}{" "}
                        <code className="ml-1 font-mono text-[0.65rem] text-[var(--accent)]">
                          /m/{mirror.code}
                        </code>
                      </p>
                      <p className="text-[0.6rem] text-pumpkin-50/40">
                        {mirror.visits} visits · target {mirror.target}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runCommand(`del_m:${mirror.id}`, {
                          action: "delete_mirror",
                          id: mirror.id,
                        })
                      }
                      aria-label={`Delete mirror ${mirror.code}`}
                      className="rounded-lg p-1.5 text-pumpkin-50/40 hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Live Voice Moderation */}
            <section className="glass rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="section-label flex items-center gap-1.5">
                  <MicOff className="h-3.5 w-3.5 text-[var(--accent)]" /> active voice peers ·{" "}
                  {data?.voicePeers.length ?? 0}
                </p>
                {(data?.voicePeers.length ?? 0) > 0 ? (
                  <button
                    type="button"
                    onClick={() => void runCommand("end_voice", { action: "clear_all_voice" })}
                    className="rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 py-1 text-[0.65rem] font-bold text-red-100 hover:bg-red-500/25"
                  >
                    End All Calls
                  </button>
                ) : null}
              </div>

              <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
                {(data?.voicePeers ?? []).length === 0 ? (
                  <p className="py-8 text-center text-xs text-pumpkin-50/40">
                    Nobody is in a voice call right now.
                  </p>
                ) : (
                  (data?.voicePeers ?? []).map((peer) => (
                    <div
                      key={peer.peerId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-pumpkin-50">
                          {peer.displayName}
                        </p>
                        <p className="truncate font-mono text-[0.6rem] text-pumpkin-50/45">
                          {peer.scope} · {peer.roomKey}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runCommand(`kick_vp:${peer.peerId}`, {
                            action: "kick_voice_peer",
                            peerId: peer.peerId,
                          })
                        }
                        className="rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1 text-[0.62rem] font-bold text-red-200 hover:bg-red-500/25"
                      >
                        Disconnect
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Activity Catalog Enable / Disable Manager */}
          <section className="glass rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="section-label flex items-center gap-1.5">
                  <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent)]" /> library visibility (
                  {ACTIVITIES.length - draft.disabledSlugs.length} enabled ·{" "}
                  {draft.disabledSlugs.length} hidden)
                </p>
                <p className="mt-0.5 text-[0.68rem] text-pumpkin-50/45">
                  Toggle any title off to hide and block it for visitors immediately.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5">
                  <Search className="h-3.5 w-3.5 text-pumpkin-50/40" />
                  <input
                    value={activitySearch}
                    onChange={(e) => setActivitySearch(e.target.value)}
                    placeholder="Filter 115 titles…"
                    className="w-40 bg-transparent text-xs text-pumpkin-50 outline-none placeholder:text-pumpkin-50/35"
                  />
                </div>
                {draft.disabledSlugs.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((p) => ({ ...p, disabledSlugs: [] }));
                      void runCommand("enable_all", { action: "update_site", disabledSlugs: [] });
                    }}
                    className="btn-ghost rounded-xl px-2.5 py-1.5 text-[0.65rem] font-semibold text-emerald-200"
                  >
                    Enable All
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-3 grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filteredActivities.map((item) => {
                const disabled = draft.disabledSlugs.includes(item.slug);
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => toggleActivitySlug(item.slug)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
                      disabled
                        ? "border-red-400/30 bg-red-500/10 text-red-200/75 line-through"
                        : "border-white/[0.07] bg-black/30 text-pumpkin-50/85 hover:border-white/20"
                    }`}
                  >
                    <span className="truncate">
                      {item.emoji} {item.name}
                    </span>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        disabled ? "bg-red-400" : "bg-emerald-400"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
