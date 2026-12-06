"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Crown,
  Delete,
  Loader2,
  Lock,
  Megaphone,
  ShieldAlert,
  Unlock,
  X,
} from "lucide-react";
import { useSettings } from "@/components/providers";
import {
  adminFetch,
  readAdminToken,
  storeAdminToken,
} from "@/lib/session-client";
import { isSafeHttpUrl } from "@/lib/settings";
import {
  DEFAULT_SITE_CONFIG,
  type SiteConfigState,
} from "@/lib/site-types";

type SiteAdminContextValue = {
  siteConfig: SiteConfigState;
  isAdmin: boolean;
  adminToken: string | null;
  refreshSiteState: () => Promise<void>;
  unlockAdmin: (code: string) => Promise<{ ok: boolean; error?: string }>;
  lockAdmin: () => Promise<void>;
  handleAdminUnauthorized: () => void;
  applySiteConfigLocal: (next: SiteConfigState) => void;
  openUnlockModal: () => void;
};

const SiteAdminContext = createContext<SiteAdminContextValue | null>(null);

const TONE_CLASSES: Record<SiteConfigState["announcementTone"], string> = {
  ember: "border-[var(--accent-line)] bg-[var(--accent-soft)] text-pumpkin-50",
  emerald: "border-emerald-400/35 bg-emerald-400/12 text-emerald-100",
  amber: "border-amber-400/40 bg-amber-400/15 text-amber-100",
  crimson: "border-red-400/40 bg-red-500/18 text-red-100",
};

function extractMirrorPrefix(pathname: string) {
  const match = pathname.match(/^(\/m\/[^/]+)/);
  return match ? match[1] : "";
}

export function SiteAdminProvider({
  children,
  initialConfig,
  initialIsAdmin = false,
}: {
  children: ReactNode;
  initialConfig?: SiteConfigState | null;
  initialIsAdmin?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { notify } = useSettings();

  const [siteConfig, setSiteConfig] = useState<SiteConfigState>(
    initialConfig ?? DEFAULT_SITE_CONFIG,
  );
  const [isAdmin, setIsAdmin] = useState<boolean>(initialIsAdmin);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string>("");

  const [modalOpen, setModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  const panicBaselineRef = useRef<number | null>(
    initialConfig ? initialConfig.forcePanicSignal : null,
  );
  const isAdminRef = useRef<boolean>(initialIsAdmin);
  const adminTokenRef = useRef<string | null>(null);
  const ticketRef = useRef<number>(0);

  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);

  useEffect(() => {
    adminTokenRef.current = adminToken;
  }, [adminToken]);

  useEffect(() => {
    const stored = readAdminToken();
    if (stored) {
      adminTokenRef.current = stored;
      setAdminToken(stored);
      isAdminRef.current = true;
      setIsAdmin(true);
    }
  }, []);

  const refreshSiteState = useCallback(async () => {
    const myTicket = ++ticketRef.current;
    const currentTok = adminTokenRef.current || readAdminToken();
    try {
      const response = await adminFetch("/api/site-state", { cache: "no-store" }, currentTok);
      if (!response.ok || myTicket !== ticketRef.current) return;

      const data = (await response.json()) as {
        config?: SiteConfigState;
        admin?: boolean;
        tokenProvided?: boolean;
        token?: string;
      };
      if (myTicket !== ticketRef.current) return;

      const serverAdmin = Boolean(data.admin);
      if (serverAdmin) {
        if (data.token) {
          storeAdminToken(data.token);
          adminTokenRef.current = data.token;
          setAdminToken(data.token);
        }
        isAdminRef.current = true;
        setIsAdmin(true);
      } else if (data.tokenProvided) {
        // Server received our candidate token(s) and confirmed none are valid
        storeAdminToken(null);
        adminTokenRef.current = null;
        setAdminToken(null);
        isAdminRef.current = false;
        setIsAdmin(false);
      } else if (!currentTok) {
        isAdminRef.current = false;
        setIsAdmin(false);
      }

      if (data.config) {
        setSiteConfig(data.config);

        if (panicBaselineRef.current === null) {
          panicBaselineRef.current = data.config.forcePanicSignal;
        } else if (data.config.forcePanicSignal > panicBaselineRef.current) {
          panicBaselineRef.current = data.config.forcePanicSignal;
          if (!isAdminRef.current) {
            const dest = isSafeHttpUrl(data.config.forcePanicUrl)
              ? data.config.forcePanicUrl
              : "https://classroom.google.com/";
            window.location.replace(dest);
          }
        }
      }
    } catch {
      // ignore transient network blip
    }
  }, []);

  useEffect(() => {
    void refreshSiteState();
    const timer = setInterval(() => {
      void refreshSiteState();
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshSiteState]);

  const unlockAdmin = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const response = await fetch("/api/admin/unlock", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: code.trim() }),
        });
        const data = (await response.json()) as {
          ok?: boolean;
          token?: string;
          config?: SiteConfigState;
          error?: string;
        };
        if (!response.ok || !data.ok) {
          return { ok: false, error: data.error ?? "Invalid administrator code." };
        }

        ticketRef.current += 1;

        if (data.token) {
          storeAdminToken(data.token);
          adminTokenRef.current = data.token;
          setAdminToken(data.token);
        }
        if (data.config) {
          panicBaselineRef.current = data.config.forcePanicSignal;
          setSiteConfig(data.config);
        }

        isAdminRef.current = true;
        setIsAdmin(true);
        notify("Administrator mode unlocked");
        return { ok: true };
      } catch {
        return { ok: false, error: "Could not reach server." };
      }
    },
    [notify],
  );

  const lockAdmin = useCallback(async () => {
    ticketRef.current += 1;
    const tok = adminTokenRef.current || readAdminToken();
    try {
      await adminFetch(
        "/api/admin/lock",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
        tok,
      );
    } catch {
      // ignore
    }
    storeAdminToken(null);
    adminTokenRef.current = null;
    setAdminToken(null);
    isAdminRef.current = false;
    setIsAdmin(false);
    notify("Administrator mode locked");
  }, [notify]);

  const handleAdminUnauthorized = useCallback(() => {
    ticketRef.current += 1;
    storeAdminToken(null);
    adminTokenRef.current = null;
    setAdminToken(null);
    isAdminRef.current = false;
    setIsAdmin(false);
  }, []);

  const applySiteConfigLocal = useCallback((next: SiteConfigState) => {
    panicBaselineRef.current = next.forcePanicSignal;
    setSiteConfig(next);
  }, []);

  const openUnlockModal = useCallback(() => {
    const mirrorPrefix = extractMirrorPrefix(pathname);
    const adminPath = `${mirrorPrefix}/admin`;
    if (isAdminRef.current) {
      router.push(adminPath);
      return;
    }
    setPinInput("");
    setPinError(null);
    setModalOpen(true);
  }, [pathname, router]);

  const submitModalPin = useCallback(
    async (candidate: string) => {
      const trimmed = candidate.trim();
      if (!trimmed || pinBusy) return;
      setPinBusy(true);
      setPinError(null);
      const res = await unlockAdmin(trimmed);
      setPinBusy(false);
      if (!res.ok) {
        setPinError(res.error ?? "Invalid administrator code.");
        setPinInput("");
        return;
      }
      setModalOpen(false);
      setPinInput("");
      const mirrorPrefix = extractMirrorPrefix(pathname);
      router.push(`${mirrorPrefix}/admin`);
    },
    [pathname, pinBusy, router, unlockAdmin],
  );

  const value = useMemo<SiteAdminContextValue>(
    () => ({
      siteConfig,
      isAdmin,
      adminToken,
      refreshSiteState,
      unlockAdmin,
      lockAdmin,
      handleAdminUnauthorized,
      applySiteConfigLocal,
      openUnlockModal,
    }),
    [
      siteConfig,
      isAdmin,
      adminToken,
      refreshSiteState,
      unlockAdmin,
      lockAdmin,
      handleAdminUnauthorized,
      applySiteConfigLocal,
      openUnlockModal,
    ],
  );

  const onAdminPage =
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    /^\/m\/[^/]+\/admin(?:\/|$)/.test(pathname);
  const lockedByMaintenance = siteConfig.maintenanceMode && !isAdmin && !onAdminPage;

  const announcementKey = `${siteConfig.announcement}::${siteConfig.updatedAt}`;
  const showAnnouncement =
    Boolean(siteConfig.announcement.trim()) && announcementKey !== dismissedKey;

  return (
    <SiteAdminContext.Provider value={value}>
      {/* Live Site-Wide Announcement Banner */}
      {showAnnouncement ? (
        <div className="relative z-[70] mx-auto max-w-[1560px] px-3 pt-3 sm:px-5">
          <div
            className={`glass flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs shadow-lg ${
              TONE_CLASSES[siteConfig.announcementTone] ?? TONE_CLASSES.ember
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Megaphone className="h-4 w-4 shrink-0" />
              <span className="font-semibold leading-snug">{siteConfig.announcement}</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedKey(announcementKey)}
              aria-label="Dismiss announcement"
              className="shrink-0 rounded-lg p-1 opacity-65 transition hover:bg-white/10 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Admin Maintenance Bypass Ribbon */}
      {siteConfig.maintenanceMode && isAdmin ? (
        <div className="relative z-[70] mx-auto max-w-[1560px] px-3 pt-2 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-400/12 px-3.5 py-2 text-[0.7rem] text-amber-100">
            <span className="flex items-center gap-1.5 font-semibold">
              <Crown className="h-3.5 w-3.5 text-amber-300" />
              Maintenance lockdown is ON for visitors — you are bypassing it in Admin Mode.
            </span>
            <Link
              href={`${extractMirrorPrefix(pathname)}/admin`}
              className="font-bold underline hover:text-white"
            >
              Open Admin Console →
            </Link>
          </div>
        </div>
      ) : null}

      {lockedByMaintenance ? (
        <div className="relative z-30 flex min-h-[85dvh] items-center justify-center px-4 py-12">
          <div className="glass max-w-md rounded-3xl border border-[var(--accent-line)] p-7 text-center shadow-2xl">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-amber-400/35 bg-amber-400/15 text-amber-300">
              <ShieldAlert className="h-7 w-7" />
            </span>
            <p className="section-label mt-4">site locked</p>
            <h1 className="mt-1.5 text-2xl font-black text-pumpkin-50">
              {siteConfig.siteTitle} is paused
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-pumpkin-50/65">
              {siteConfig.maintenanceMessage}
            </p>
            <div className="mt-6 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={openUnlockModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-pumpkin-50/75 transition hover:border-[var(--accent-line)] hover:text-pumpkin-50"
              >
                <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                Administrator unlock
              </button>
            </div>
          </div>
        </div>
      ) : (
        children
      )}

      {/* Instant Quick Admin Unlock Modal */}
      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unlock Administrator Mode"
          onClick={(event) => {
            if (event.target === event.currentTarget && !pinBusy) {
              setModalOpen(false);
            }
          }}
          className="fixed inset-0 z-[98] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="glass animate-rise relative w-full max-w-sm rounded-3xl border border-[var(--accent-line)] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="Close modal"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-pumpkin-50/45 hover:bg-white/10 hover:text-pumpkin-50"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <Lock className="h-5 w-5" />
              </span>
              <p className="section-label mt-3">administrator mode</p>
              <h3 className="mt-1 text-xl font-black text-pumpkin-50">Enter Passcode</h3>
              <p className="mt-1 text-xs text-pumpkin-50/50">
                Unlocks live site control exclusively on this browser.
              </p>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitModalPin(pinInput);
                }}
                className="mt-4 space-y-3"
              >
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={pinInput}
                  onChange={(event) => {
                    const next = event.target.value.slice(0, 12);
                    setPinError(null);
                    setPinInput(next);
                    if (next.trim().length === 4) {
                      void submitModalPin(next);
                    }
                  }}
                  placeholder="••••"
                  aria-label="Administrator passcode"
                  autoFocus
                  className="field text-center font-mono text-lg font-bold tracking-[0.35em]"
                />

                {pinError ? (
                  <p className="rounded-xl border border-red-400/30 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-200">
                    {pinError}
                  </p>
                ) : null}

                <div className="grid grid-cols-3 gap-1.5">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      disabled={pinBusy}
                      onClick={() => {
                        const next = `${pinInput}${digit}`.slice(0, 8);
                        setPinError(null);
                        setPinInput(next);
                        if (next.length === 4) {
                          void submitModalPin(next);
                        }
                      }}
                      className="btn-ghost rounded-xl py-2 font-mono text-sm font-bold text-pumpkin-50 hover:text-[var(--accent)] disabled:opacity-50"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => {
                      setPinInput("");
                      setPinError(null);
                    }}
                    className="btn-ghost rounded-xl py-2 text-xs font-semibold text-pumpkin-50/60"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => {
                      const next = `${pinInput}0`.slice(0, 8);
                      setPinError(null);
                      setPinInput(next);
                      if (next.length === 4) {
                        void submitModalPin(next);
                      }
                    }}
                    className="btn-ghost rounded-xl py-2 font-mono text-sm font-bold text-pumpkin-50 hover:text-[var(--accent)] disabled:opacity-50"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => setPinInput((prev) => prev.slice(0, -1))}
                    aria-label="Backspace"
                    className="btn-ghost flex items-center justify-center rounded-xl py-2 text-pumpkin-50/60"
                  >
                    <Delete className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={pinBusy || !pinInput.trim()}
                  className="btn-accent flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {pinBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Unlock className="h-4 w-4" />
                  )}
                  Unlock Admin Console
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </SiteAdminContext.Provider>
  );
}

export function useSiteAdmin() {
  const ctx = useContext(SiteAdminContext);
  if (!ctx) {
    throw new Error("useSiteAdmin must be used inside SiteAdminProvider");
  }
  return ctx;
}
