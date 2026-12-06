"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  QrCode,
  Share2,
  Users,
} from "lucide-react";
import QRCode from "qrcode";
import { useAccount } from "@/lib/account";

type Group = { id: number; name: string; role: string; members: unknown[] };

const QUICK_LINKS = [
  { path: "/", label: "Browser", hint: "The start page" },
  { path: "/youtube", label: "YouTube", hint: "Watch unblocked" },
  { path: "/activities", label: "Activities", hint: "Study-break hub" },
  { path: "/chat", label: "Chatroom", hint: "Public rooms" },
  { path: "/mirrors", label: "Mirrors", hint: "Alternate links" },
];

export function ShareHub() {
  const { user, loading } = useAccount();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [invites, setInvites] = useState<Record<number, { code: string; uses: number }>>({});
  const [busyGroup, setBusyGroup] = useState<number | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const siteLink = origin || "";

  useEffect(() => {
    if (!siteLink) return;
    let cancelled = false;
    QRCode.toDataURL(siteLink, {
      width: 320,
      margin: 1,
      color: { dark: "#120a06", light: "#ffd6a5" },
    })
      .then((data) => {
        if (!cancelled) setQr(data);
      })
      .catch(() => setQr(null));
    return () => {
      cancelled = true;
    };
  }, [siteLink]);

  const loadGroups = useCallback(async () => {
    if (!user) return;
    try {
      const response = await fetch("/api/groups", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { groups?: Group[] };
      setGroups(data.groups ?? []);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (loading) return;
    void loadGroups();
  }, [loadGroups, loading]);

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  const share = async (title: string, url: string) => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // fall through to copying
      }
    }
    await copy(url, "native");
  };

  const makeInvite = async (groupId: number) => {
    setBusyGroup(groupId);
    try {
      const response = await fetch(`/api/groups/${groupId}/invites`, { method: "POST" });
      const data = (await response.json()) as { code?: string; uses?: number; error?: string };
      if (!response.ok || !data.code) return;
      setInvites((previous) => ({
        ...previous,
        [groupId]: { code: data.code as string, uses: data.uses ?? 0 },
      }));
      await copy(`${origin}/join/${data.code}`, `group-${groupId}`);
    } finally {
      setBusyGroup(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="glass rounded-2xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="section-label flex items-center gap-1.5">
              <Link2 className="h-3 w-3" /> share this site
            </p>
            <p className="mt-1 text-[0.72rem] leading-relaxed text-pumpkin-50/45">
              Anyone with this link can open pumpkin directly in their own browser — no wrapper app,
              no extra install. It works signed out, and they can make an account later.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-white/10 bg-black/45 px-2.5 py-2 font-mono text-[0.72rem] text-pumpkin-50/70">
                {siteLink || "loading link…"}
              </code>
              <button
                type="button"
                onClick={() => void copy(siteLink, "site")}
                disabled={!siteLink}
                className="btn-accent flex items-center gap-1.5 rounded-lg px-3 py-2 text-[0.7rem] font-bold disabled:opacity-50"
              >
                {copied === "site" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === "site" ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => void share("pumpkin", siteLink)}
                disabled={!siteLink}
                className="btn-ghost flex items-center gap-1.5 rounded-lg px-3 py-2 text-[0.7rem] font-semibold text-pumpkin-50/75 disabled:opacity-50"
              >
                <Share2 className="h-3.5 w-3.5" /> Share
              </button>
              <a
                href={siteLink || "#"}
                target="_blank"
                rel="noopener"
                className="btn-ghost flex items-center gap-1.5 rounded-lg px-3 py-2 text-[0.7rem] font-semibold text-pumpkin-50/75"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open
              </a>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qr}
                alt="QR code for this pumpkin site"
                className="h-[120px] w-[120px] rounded-xl border border-white/10 bg-pumpkin-50/90 p-1"
              />
            ) : (
              <span className="grid h-[120px] w-[120px] place-items-center rounded-xl border border-white/10 bg-black/30 text-pumpkin-50/30">
                <QrCode className="h-6 w-6" />
              </span>
            )}
            <span className="text-[0.56rem] uppercase tracking-widest text-pumpkin-50/30">scan me</span>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass rounded-2xl p-4">
          <p className="section-label">quick links</p>
          <ul className="mt-2 space-y-1">
            {QUICK_LINKS.map((item) => {
              const url = `${origin}${item.path}`;
              return (
                <li
                  key={item.path}
                  className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-black/25 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.74rem] font-semibold text-pumpkin-50">{item.label}</p>
                    <p className="truncate text-[0.6rem] text-pumpkin-50/35">{item.hint}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy(url, item.path)}
                    className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[0.62rem] font-semibold text-pumpkin-50/65 hover:text-pumpkin-50"
                  >
                    {copied === item.path ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied === item.path ? "Copied" : "Copy"}
                  </button>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener"
                    aria-label={`Open ${item.label}`}
                    className="text-pumpkin-50/35 transition hover:text-pumpkin-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="glass rounded-2xl p-4">
          <p className="section-label flex items-center gap-1.5">
            <Users className="h-3 w-3" /> group invite links
          </p>
          <p className="mt-1 text-[0.68rem] leading-relaxed text-pumpkin-50/40">
            Generate a link for one of your private groups. Opening it shows the group name, then one
            tap joins — only people with the link can see it.
          </p>

          {!user ? (
            <div className="mt-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-[0.68rem] text-pumpkin-50/50">
              <p className="flex items-center gap-1.5">
                <Lock className="h-3 w-3" /> Sign in to create invite links.
              </p>
              <Link href="/account" className="mt-1.5 inline-block font-semibold text-[var(--accent)] hover:underline">
                Sign in or create an account
              </Link>
            </div>
          ) : groups.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[0.68rem] text-pumpkin-50/40">
              You have no groups yet.{" "}
              <Link href="/groups" className="font-semibold text-[var(--accent)] hover:underline">
                Create one
              </Link>
              .
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {groups.map((group) => {
                const invite = invites[group.id];
                const url = invite ? `${origin}/join/${invite.code}` : "";
                return (
                  <li key={group.id} className="rounded-xl border border-white/[0.06] bg-black/25 px-2.5 py-2">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.74rem] font-semibold text-pumpkin-50">
                          {group.name}
                        </p>
                        <p className="truncate text-[0.6rem] text-pumpkin-50/35">
                          {group.members.length} members · {group.role}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void makeInvite(group.id)}
                        disabled={busyGroup === group.id}
                        className="btn-accent flex items-center gap-1 rounded-lg px-2 py-1 text-[0.62rem] font-bold disabled:opacity-60"
                      >
                        {busyGroup === group.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Link2 className="h-3 w-3" />
                        )}
                        {invite ? "Copy link" : "Invite link"}
                      </button>
                    </div>
                    {invite ? (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <code className="min-w-0 flex-1 truncate rounded-md border border-white/10 bg-black/45 px-2 py-1 font-mono text-[0.62rem] text-pumpkin-50/60">
                          {url}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copy(url, `group-${group.id}`)}
                          className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-1 text-[0.58rem] font-semibold text-pumpkin-50/60 hover:text-pumpkin-50"
                        >
                          {copied === `group-${group.id}` ? "Copied" : "Copy"}
                        </button>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener"
                          className="text-pumpkin-50/35 hover:text-pumpkin-50"
                          aria-label="Open invite link"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
