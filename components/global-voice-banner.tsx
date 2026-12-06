"use client";

import Link from "next/link";
import { Globe, Loader2, Mic, MicOff, Phone, PhoneOff, Volume2 } from "lucide-react";
import { AvatarView } from "@/components/avatar-view";
import { useVoice } from "@/components/voice-provider";
import { GLOBAL_ONLINE_ROOM_KEY } from "@/lib/voice-types";

export function GlobalVoiceBanner() {
  const {
    activeCall,
    connecting,
    participants,
    publicRooms,
    muted,
    joinGlobalCall,
    leaveCall,
    toggleMute,
  } = useVoice();

  const inGlobal = activeCall?.roomKey === GLOBAL_ONLINE_ROOM_KEY;
  const callers = inGlobal ? participants : publicRooms[GLOBAL_ONLINE_ROOM_KEY] ?? [];

  return (
    <section className="glass rounded-2xl border border-[var(--accent-line)] p-3.5 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-400/35 bg-emerald-400/15 text-emerald-300">
            <Globe className="h-5 w-5" />
            {callers.length > 0 ? (
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-ping rounded-full bg-emerald-400" />
            ) : null}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-pumpkin-50">Call Everyone Online</p>
              <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-emerald-200">
                {callers.length > 0 ? `${callers.length} in call` : "open lounge"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-pumpkin-50/50">
              Drop into live voice chat with everyone currently online on pumpkin — or{" "}
              <Link href="/voice" className="font-semibold text-[var(--accent)] hover:underline">
                open all voice rooms
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {inGlobal ? (
            <>
              <button
                type="button"
                onClick={toggleMute}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  muted
                    ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                    : "border-white/10 bg-white/[0.06] text-pumpkin-50"
                }`}
              >
                {muted ? (
                  <MicOff className="h-3.5 w-3.5" />
                ) : (
                  <Mic className="h-3.5 w-3.5 text-emerald-300" />
                )}
                {muted ? "Muted" : "Mic On"}
              </button>
              <button
                type="button"
                onClick={() => void leaveCall()}
                className="flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/20 px-3.5 py-2 text-xs font-bold text-red-100 hover:bg-red-500/30"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                Leave Call
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void joinGlobalCall()}
              disabled={connecting}
              className="btn-accent flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60"
            >
              {connecting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Phone className="h-3.5 w-3.5" />
              )}
              {callers.length > 0 ? `Join Call (${callers.length})` : "Start Call with Everyone"}
            </button>
          )}
        </div>
      </div>

      {callers.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
          <span className="flex items-center gap-1 text-[0.62rem] font-semibold uppercase tracking-wider text-emerald-300/85">
            <Volume2 className="h-3 w-3" /> talking:
          </span>
          {callers.map((caller) => (
            <span
              key={caller.peerId}
              className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${
                caller.speaking
                  ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-100"
                  : "border-white/10 bg-black/35 text-pumpkin-50/80"
              }`}
            >
              <AvatarView
                avatar={caller.avatar ?? JSON.stringify({ kind: "initials" })}
                name={caller.displayName}
                size={18}
                effect={caller.effect}
                ring={false}
              />
              <span>{caller.displayName}</span>
              {caller.muted ? <MicOff className="h-2.5 w-2.5 text-amber-300" /> : null}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}
