"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Copy,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import { useSettings } from "@/components/providers";
import { activityThumbPath, type ActivityMeta } from "@/lib/activities";
import {
  ensureActiveMirror,
  mintFreshMirror,
  readStoredMirror,
  writeStoredMirror,
  type ActiveMirror,
} from "@/lib/mirror-client";
import type { MirrorRecord } from "@/lib/types";

export function MirrorGate({ activity }: { activity: ActivityMeta }) {
  const router = useRouter();
  const { notify } = useSettings();
  const [mirrors, setMirrors] = useState<MirrorRecord[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>("");
  const [loadingList, setLoadingList] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [forging, setForging] = useState(false);

  useEffect(() => {
    const stored = readStoredMirror();
    if (stored) setSelectedCode(stored.code);

    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/mirrors", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { mirrors?: MirrorRecord[] };
        if (cancelled || !data.mirrors) return;
        setMirrors(data.mirrors);
        if (data.mirrors.length > 0) {
          const match = stored ? data.mirrors.find((item) => item.code === stored.code) : undefined;
          const active = match ?? data.mirrors[0];
          setSelectedCode(active.code);
          writeStoredMirror({ code: active.code, label: active.label });
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const launchThroughActive = useCallback(async () => {
    setLaunching(true);
    try {
      const picked = mirrors.find((item) => item.code === selectedCode);
      if (picked) {
        writeStoredMirror({ code: picked.code, label: picked.label });
        router.push(`/m/${picked.code}/activities/${activity.slug}`);
        return;
      }
      const active = await ensureActiveMirror(`/activities`);
      if (!active) {
        notify("Could not open a mirror link right now");
        setLaunching(false);
        return;
      }
      router.push(`/m/${active.code}/activities/${activity.slug}`);
    } catch {
      notify("Could not open a mirror link");
      setLaunching(false);
    }
  }, [activity.slug, mirrors, notify, router, selectedCode]);

  const forgeAndLaunch = async () => {
    setForging(true);
    try {
      const minted = await mintFreshMirror(`${activity.name} mirror`, "/activities");
      if (!minted) {
        notify("Could not forge a fresh mirror");
        setForging(false);
        return;
      }
      try {
        await navigator.clipboard.writeText(
          `${window.location.origin}/m/${minted.code}/activities/${activity.slug}`,
        );
        notify(`Fresh mirror /m/${minted.code} copied & launching`);
      } catch {
        notify(`Launching through /m/${minted.code}`);
      }
      router.push(`/m/${minted.code}/activities/${activity.slug}`);
    } catch {
      notify("Could not forge a fresh mirror");
      setForging(false);
    }
  };

  const thumb = activityThumbPath(activity);

  return (
    <div className="glass relative overflow-hidden rounded-2xl p-6 sm:p-8">
      <div
        className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full opacity-25 blur-[90px]"
        style={{ background: activity.accent }}
      />

      <div className="relative mx-auto max-w-lg text-center">
        <div className="mx-auto flex w-fit items-center gap-2 rounded-full border border-[var(--accent-line)] bg-[var(--accent-soft)] px-3 py-1 text-[0.65rem] font-bold uppercase tracking-[0.18em] text-pumpkin-50">
          <Lock className="h-3 w-3 text-[var(--accent)]" /> mirror-only playback
        </div>

        <div className="mt-5 flex justify-center">
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumb}
              alt={activity.name}
              className="h-24 w-24 rounded-2xl border border-white/15 bg-black/50 object-cover shadow-2xl"
            />
          ) : (
            <span
              className="grid h-24 w-24 place-items-center rounded-2xl border text-5xl"
              style={{ borderColor: `${activity.accent}55`, background: `${activity.accent}1f` }}
            >
              {activity.emoji}
            </span>
          )}
        </div>

        <h3 className="mt-4 text-2xl font-black tracking-tight text-pumpkin-50">
          Launch {activity.name} in a Mirror
        </h3>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-pumpkin-50/55 sm:text-sm">
          Titles run exclusively through a Pumpkin mirror (<code className="text-pumpkin-50/80">/m/…</code>) so
          the main site address stays clean. Click below to jump straight in—a mirror is reused or
          created automatically.
        </p>

        {!loadingList && mirrors.length > 0 ? (
          <div className="mx-auto mt-5 max-w-sm text-left">
            <span className="section-label">select active mirror</span>
            <select
              value={selectedCode}
              onChange={(event) => {
                const code = event.target.value;
                setSelectedCode(code);
                const found = mirrors.find((item) => item.code === code);
                if (found) writeStoredMirror({ code: found.code, label: found.label });
              }}
              aria-label="Select mirror"
              className="field mt-1.5 font-mono text-xs"
            >
              {mirrors.map((mirror) => (
                <option key={mirror.id} value={mirror.code} className="bg-[#140d09]">
                  /m/{mirror.code} — {mirror.label} ({mirror.visits} visits)
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => void launchThroughActive()}
            disabled={launching || forging}
            className="btn-accent inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-60"
          >
            {launching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Waypoints className="h-4 w-4" />
            )}
            {selectedCode ? `Play via /m/${selectedCode}` : "Auto-Forge Mirror & Play"}
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void forgeAndLaunch()}
            disabled={launching || forging}
            className="btn-ghost inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-xs font-semibold text-pumpkin-50/85 disabled:opacity-60"
          >
            {forging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Fresh mirror link
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-4 border-t border-white/10 pt-4 text-[0.68rem] text-pumpkin-50/40">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Direct playback blocked outside /m/
          </span>
          <Link href="/mirrors" className="font-semibold text-[var(--accent)] hover:underline">
            Manage mirrors →
          </Link>
        </div>
      </div>
    </div>
  );
}

export function MirrorCatalogBar({ activeMirror }: { activeMirror?: ActiveMirror | null }) {
  const router = useRouter();
  const { notify } = useSettings();
  const [stored, setStored] = useState<ActiveMirror | null>(activeMirror ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (activeMirror) {
      writeStoredMirror(activeMirror);
      setStored(activeMirror);
      return;
    }
    setStored(readStoredMirror());
  }, [activeMirror]);

  const enterMirrorCatalog = async () => {
    setBusy(true);
    try {
      const resolved = await ensureActiveMirror("/activities");
      if (!resolved) {
        notify("Could not initialize mirror");
        setBusy(false);
        return;
      }
      setStored(resolved);
      router.push(`/m/${resolved.code}/activities`);
    } catch {
      setBusy(false);
    }
  };

  const rotateMirror = async () => {
    setBusy(true);
    try {
      const fresh = await mintFreshMirror("Activity mirror", "/activities");
      if (!fresh) {
        notify("Could not forge new mirror");
        setBusy(false);
        return;
      }
      setStored(fresh);
      try {
        await navigator.clipboard.writeText(`${window.location.origin}/m/${fresh.code}/activities`);
        notify(`Mirror /m/${fresh.code} copied`);
      } catch {
        notify(`Switched to /m/${fresh.code}`);
      }
      router.push(`/m/${fresh.code}/activities`);
    } catch {
      setBusy(false);
    }
  };

  if (activeMirror) {
    return (
      <div className="glass flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.06] px-4 py-3">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="grid h-8 w-8 place-items-center rounded-xl border border-emerald-400/30 bg-black/40 text-emerald-300">
            <Waypoints className="h-4 w-4" />
          </span>
          <div>
            <p className="font-bold text-pumpkin-50">
              Mirror session active ·{" "}
              <code className="font-mono text-emerald-300">/m/{activeMirror.code}</code>
            </p>
            <p className="text-[0.68rem] text-pumpkin-50/50">
              {activeMirror.label} — all titles launch directly inside this mirror
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  `${window.location.origin}/m/${activeMirror.code}/activities`,
                );
                notify("Mirror library link copied");
              } catch {
                notify("Copy failed — select from the address bar");
              }
            }}
            className="btn-ghost flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.68rem] font-semibold text-pumpkin-50/80"
          >
            <Copy className="h-3 w-3" /> Copy link
          </button>
          <button
            type="button"
            onClick={() => void rotateMirror()}
            disabled={busy}
            className="btn-accent flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[0.68rem] font-bold disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
            New mirror
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-line)] bg-[var(--accent-soft)] px-4 py-3">
      <div className="flex items-center gap-2.5 text-xs">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-[var(--accent-line)] bg-black/40 text-[var(--accent)]">
          <Waypoints className="h-4 w-4" />
        </span>
        <div>
          <p className="font-bold text-pumpkin-50">Mirror-only mode enabled</p>
          <p className="text-[0.68rem] text-pumpkin-50/60">
            Every title runs exclusively through a <code className="font-mono">/m/…</code> mirror
            link. Enter mirror mode once to launch any title in one click.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void enterMirrorCatalog()}
          disabled={busy}
          className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Waypoints className="h-3.5 w-3.5" />}
          {stored ? `Enter /m/${stored.code}` : "Enter Mirror Mode"}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
