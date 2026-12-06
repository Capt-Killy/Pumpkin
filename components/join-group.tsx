"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Lock, Users, X } from "lucide-react";
import { useAccount } from "@/lib/account";

type Preview = {
  valid: boolean;
  group?: { id: number; name: string; members: number };
  signedIn?: boolean;
  alreadyMember?: boolean;
};

export function JoinGroup({ code }: { code: string }) {
  const { user, loading } = useAccount();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/invites/${code}`, { cache: "no-store" });
      const data = (await response.json()) as Preview;
      setPreview(data);
    } catch {
      setPreview({ valid: false });
    }
  }, [code]);

  useEffect(() => {
    void load();
  }, [load, user?.id]);

  const join = async () => {
    setJoining(true);
    setError(null);
    try {
      const response = await fetch(`/api/invites/${code}`, { method: "POST" });
      const data = (await response.json()) as {
        ok?: boolean;
        groupId?: number;
        error?: string;
        needAccount?: boolean;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "Could not join that group.");
        return;
      }
      setJoined(data.groupId ?? null);
      void load();
    } catch {
      setError("Could not join that group.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="glass rounded-[26px] p-6 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--accent)]">
        <Users className="h-6 w-6" />
      </span>

      {loading || preview === null ? (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-pumpkin-50/45">
          <Loader2 className="h-4 w-4 animate-spin" /> opening invite
        </p>
      ) : !preview.valid || !preview.group ? (
        <>
          <h1 className="mt-3 text-xl font-black text-pumpkin-50">Invite not found</h1>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-pumpkin-50/45">
            This link may have been revoked. Ask whoever shared it for a fresh invite link.
          </p>
          <Link href="/" className="btn-accent mt-4 inline-flex rounded-xl px-4 py-2 text-xs font-bold">
            Go to pumpkin
          </Link>
        </>
      ) : (
        <>
          <p className="mt-3 text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-pumpkin-50/40">
            you have been invited to
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-pumpkin-50">{preview.group.name}</h1>
          <p className="mt-1 text-[0.72rem] text-pumpkin-50/45">
            {preview.group.members} member{preview.group.members === 1 ? "" : "s"} · private group chat
          </p>

          {joined ? (
            <div className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 py-3">
              <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-200">
                <Check className="h-4 w-4" /> You are in — only members can read this group.
              </p>
              <Link
                href="/groups"
                className="btn-accent mt-2.5 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
              >
                Open group chat
              </Link>
            </div>
          ) : preview.alreadyMember ? (
            <div className="mt-4">
              <p className="text-[0.72rem] text-pumpkin-50/55">You are already a member of this group.</p>
              <Link
                href="/groups"
                className="btn-accent mt-2.5 inline-flex rounded-xl px-4 py-2 text-xs font-bold"
              >
                Open group chat
              </Link>
            </div>
          ) : user ? (
            <button
              type="button"
              onClick={() => void join()}
              disabled={joining}
              className="btn-accent mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
              Join {preview.group.name}
            </button>
          ) : (
            <div className="mt-4">
              <p className="mx-auto max-w-sm text-[0.72rem] leading-relaxed text-pumpkin-50/50">
                Group chats are private, so you need a pumpkin account to join. It takes a few
                seconds — then this invite adds you straight into the group.
              </p>
              <Link
                href={`/account?next=${encodeURIComponent(`/join/${code}`)}`}
                className="btn-accent mt-3 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"
              >
                <Lock className="h-4 w-4" /> Create an account to join
              </Link>
            </div>
          )}

          {error ? (
            <p className="mt-3 rounded-lg border border-red-400/25 bg-red-500/10 px-2.5 py-2 text-[0.68rem] text-red-200/85">
              {error}
            </p>
          ) : null}

          <p className="mt-4 flex items-center justify-center gap-1 text-[0.6rem] text-pumpkin-50/30">
            <X className="h-2.5 w-2.5" /> Not interested? Just close this tab.
          </p>
        </>
      )}
    </div>
  );
}
