"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Crown,
  Globe,
  HeadphoneOff,
  Headphones,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  Users,
  Volume2,
} from "lucide-react";
import { AvatarView } from "@/components/avatar-view";
import { useVoice } from "@/components/voice-provider";
import { useAccount } from "@/lib/account";
import {
  GLOBAL_ONLINE_ROOM_KEY,
  PUBLIC_VOICE_CHANNELS,
  dmVoiceRoomKey,
  groupVoiceRoomKey,
} from "@/lib/voice-types";

type FriendSummary = {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
  effect: string | null;
};

type GroupSummary = {
  id: number;
  name: string;
  role: string;
  members: { id: string; displayName: string; avatar: string | null; effect: string | null }[];
};

export function VoiceLounge() {
  const { user, loading: accountLoading } = useAccount();
  const {
    activeCall,
    connecting,
    participants,
    muted,
    deafened,
    micLevel,
    publicRooms,
    activeRooms,
    joinGlobalCall,
    callFriend,
    joinGroupCall,
    leaveCall,
    toggleMute,
    toggleDeafen,
    retryMic,
  } = useVoice();

  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loadingLists, setLoadingLists] = useState(false);

  const loadSocial = useCallback(async () => {
    if (!user) {
      setFriends([]);
      setGroups([]);
      return;
    }
    setLoadingLists(true);
    try {
      const [friendsRes, groupsRes] = await Promise.all([
        fetch("/api/friends", { cache: "no-store" }),
        fetch("/api/groups", { cache: "no-store" }),
      ]);
      if (friendsRes.ok) {
        const fData = (await friendsRes.json()) as { friends?: FriendSummary[] };
        setFriends(fData.friends ?? []);
      }
      if (groupsRes.ok) {
        const gData = (await groupsRes.json()) as { groups?: GroupSummary[] };
        setGroups(gData.groups ?? []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingLists(false);
    }
  }, [user]);

  useEffect(() => {
    if (accountLoading) return;
    void loadSocial();
  }, [accountLoading, loadSocial]);

  return (
    <div className="space-y-4">
      {/* Active Call Stage */}
      {activeCall ? (
        <section className="glass relative overflow-hidden rounded-[26px] border border-emerald-400/35 p-5">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald-400/15 blur-[85px]" />
          <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl border border-emerald-400/40 bg-emerald-400/15 text-emerald-300">
                <Volume2 className="h-5 w-5 animate-pulse" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-black text-pumpkin-50">{activeCall.label}</h3>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-emerald-200">
                    live · {participants.length} connected
                  </span>
                </div>
                <p className="text-xs text-pumpkin-50/50">{activeCall.subtitle}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeCall.listenOnly ? (
                <button
                  type="button"
                  onClick={() => void retryMic()}
                  className="rounded-xl border border-amber-300/40 bg-amber-400/20 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/30"
                >
                  Enable Microphone
                </button>
              ) : null}
              <button
                type="button"
                onClick={toggleMute}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  muted || activeCall.listenOnly
                    ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                    : "border-white/10 bg-white/[0.06] text-pumpkin-50"
                }`}
              >
                {muted || activeCall.listenOnly ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4 text-emerald-300" />
                )}
                {muted || activeCall.listenOnly ? "Unmute" : "Mute"}
              </button>
              <button
                type="button"
                onClick={toggleDeafen}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  deafened
                    ? "border-red-400/40 bg-red-500/15 text-red-200"
                    : "border-white/10 bg-white/[0.06] text-pumpkin-50"
                }`}
              >
                {deafened ? (
                  <HeadphoneOff className="h-4 w-4" />
                ) : (
                  <Headphones className="h-4 w-4" />
                )}
                {deafened ? "Undeafen" : "Deafen"}
              </button>
              <button
                type="button"
                onClick={() => void leaveCall()}
                className="flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/25 px-3.5 py-2 text-xs font-bold text-red-100 hover:bg-red-500/35"
              >
                <PhoneOff className="h-4 w-4" />
                Disconnect
              </button>
            </div>
          </div>

          <div className="relative mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {participants.map((person) => (
              <div
                key={person.peerId}
                className={`flex flex-col items-center rounded-2xl border p-4 text-center transition ${
                  person.speaking
                    ? "border-emerald-400/60 bg-emerald-400/10 shadow-[0_0_25px_-8px_rgba(52,211,153,0.5)]"
                    : "border-white/[0.08] bg-black/35"
                }`}
              >
                <div
                  className={`rounded-full p-1 transition ${
                    person.speaking ? "ring-2 ring-emerald-400" : ""
                  }`}
                >
                  <AvatarView
                    avatar={person.avatar ?? JSON.stringify({ kind: "initials" })}
                    name={person.displayName}
                    size={52}
                    effect={person.effect}
                  />
                </div>
                <p className="mt-2.5 max-w-full truncate text-xs font-bold text-pumpkin-50">
                  {person.displayName}
                </p>
                <span className="mt-1 flex items-center gap-1 text-[0.62rem] text-pumpkin-50/45">
                  {person.deafened ? (
                    <>
                      <HeadphoneOff className="h-3 w-3 text-red-300" /> deafened
                    </>
                  ) : person.muted ? (
                    <>
                      <MicOff className="h-3 w-3 text-amber-300" /> muted
                    </>
                  ) : person.speaking ? (
                    <span className="font-semibold text-emerald-300">speaking</span>
                  ) : (
                    <>
                      <Radio className="h-3 w-3 text-emerald-400/60" /> connected
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>

          {!activeCall.listenOnly ? (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2">
              <span className="text-[0.62rem] font-semibold uppercase tracking-wider text-pumpkin-50/45">
                mic level
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-100"
                  style={{ width: `${Math.round(micLevel * 100)}%` }}
                />
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 1. Everyone Online Voice Channels */}
      <section className="glass rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="section-label flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-[var(--accent)]" /> everyone online channels
            </p>
            <p className="mt-1 text-xs text-pumpkin-50/45">
              Open to everyone currently browsing pumpkin — members and guests alike.
            </p>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {PUBLIC_VOICE_CHANNELS.map((channel) => {
            const isPrimary = channel.roomKey === GLOBAL_ONLINE_ROOM_KEY;
            const inChannel = activeCall?.roomKey === channel.roomKey;
            const channelPeers = inChannel
              ? participants
              : publicRooms[channel.roomKey] ?? [];

            return (
              <div
                key={channel.roomKey}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  inChannel
                    ? "border-emerald-400/45 bg-emerald-400/[0.08]"
                    : isPrimary
                      ? "border-[var(--accent-line)] bg-[var(--accent-soft)]"
                      : "border-white/[0.08] bg-black/30 hover:border-white/20"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-pumpkin-50">{channel.label}</p>
                      <p className="mt-0.5 text-[0.68rem] leading-relaxed text-pumpkin-50/50">
                        {channel.subtitle}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-white/10 bg-black/40 px-2 py-0.5 font-mono text-[0.6rem] text-pumpkin-50/70">
                      {channelPeers.length} in call
                    </span>
                  </div>

                  {channelPeers.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {channelPeers.map((peer) => (
                        <span
                          key={peer.peerId}
                          className="flex items-center gap-1 rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-[0.62rem] text-pumpkin-50/85"
                        >
                          <AvatarView
                            avatar={peer.avatar ?? JSON.stringify({ kind: "initials" })}
                            name={peer.displayName}
                            size={16}
                            effect="none"
                            ring={false}
                          />
                          <span className="max-w-[90px] truncate">{peer.displayName}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-[0.65rem] text-pumpkin-50/35">
                      Room is quiet — hop in to start talking.
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-2">
                  {inChannel ? (
                    <button
                      type="button"
                      onClick={() => void leaveCall()}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/20 px-3 py-2 text-xs font-bold text-red-100 hover:bg-red-500/30"
                    >
                      <PhoneOff className="h-3.5 w-3.5" /> Leave {channel.label}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void joinGlobalCall(channel.roomKey)}
                      disabled={connecting}
                      className="btn-accent flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-60"
                    >
                      {connecting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Phone className="h-3.5 w-3.5" />
                      )}
                      {channelPeers.length > 0
                        ? `Join ${channel.label} (${channelPeers.length})`
                        : isPrimary
                          ? "Call Everyone Online"
                          : `Join ${channel.label}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Group Calls & 3. Friend Calls */}
      {!user ? (
        <section className="glass rounded-2xl p-5 text-center">
          <Lock className="mx-auto h-6 w-6 text-pumpkin-50/30" />
          <p className="mt-2 text-sm font-bold text-pumpkin-50">
            Sign in for private Friend &amp; Group voice calls
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-pumpkin-50/45">
            Anyone can join the Everyone Online rooms above. Sign in to ring your friends 1-on-1 or
            launch private voice calls inside your groups.
          </p>
          <Link
            href="/account"
            className="btn-accent mt-3 inline-flex rounded-xl px-4 py-2 text-xs font-bold"
          >
            Sign in or create account
          </Link>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Private Group Voice Calls */}
          <section className="glass rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="section-label flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[var(--accent)]" /> private group calls
                </p>
                <p className="mt-0.5 text-[0.68rem] text-pumpkin-50/45">
                  Only invited members of each group can see or join its call.
                </p>
              </div>
              <Link
                href="/groups"
                className="text-[0.66rem] font-semibold text-[var(--accent)] hover:underline"
              >
                Manage groups →
              </Link>
            </div>

            {loadingLists ? (
              <p className="mt-4 flex items-center gap-1.5 text-xs text-pumpkin-50/40">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> loading groups…
              </p>
            ) : groups.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-pumpkin-50/40">
                You are not in any private groups yet.{" "}
                <Link href="/groups" className="font-semibold text-[var(--accent)] hover:underline">
                  Create a group
                </Link>{" "}
                to start group voice calls.
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {groups.map((group) => {
                  const gKey = groupVoiceRoomKey(group.id);
                  const inGroup = activeCall?.roomKey === gKey;
                  const gPeers = inGroup ? participants : activeRooms[gKey] ?? [];
                  return (
                    <li
                      key={group.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                        inGroup
                          ? "border-emerald-400/40 bg-emerald-400/[0.08]"
                          : "border-white/[0.07] bg-black/30"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-black/40 text-[var(--accent)]">
                          {group.role === "owner" ? (
                            <Crown className="h-4 w-4" />
                          ) : (
                            <Users className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-pumpkin-50">{group.name}</p>
                          <p className="truncate text-[0.62rem] text-pumpkin-50/45">
                            {gPeers.length > 0
                              ? `${gPeers.length} in voice call right now`
                              : `${group.members.length} members`}
                          </p>
                        </div>
                      </div>
                      {inGroup ? (
                        <button
                          type="button"
                          onClick={() => void leaveCall()}
                          className="flex shrink-0 items-center gap-1 rounded-lg border border-red-400/40 bg-red-500/20 px-2.5 py-1.5 text-[0.66rem] font-bold text-red-100"
                        >
                          <PhoneOff className="h-3 w-3" /> Leave
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void joinGroupCall(group.id)}
                          disabled={connecting}
                          className={`flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-[0.68rem] font-bold transition disabled:opacity-60 ${
                            gPeers.length > 0
                              ? "bg-emerald-400 text-[#07190d]"
                              : "btn-accent"
                          }`}
                        >
                          <Phone className="h-3 w-3" />
                          {gPeers.length > 0 ? `Join (${gPeers.length})` : "Group Call"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 1-on-1 Friend Voice Calls */}
          <section className="glass rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="section-label flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-[var(--accent)]" /> call a friend
                </p>
                <p className="mt-0.5 text-[0.68rem] text-pumpkin-50/45">
                  Direct 1-on-1 calls ring your friend anywhere on pumpkin.
                </p>
              </div>
              <Link
                href="/friends"
                className="text-[0.66rem] font-semibold text-[var(--accent)] hover:underline"
              >
                Add friends →
              </Link>
            </div>

            {loadingLists ? (
              <p className="mt-4 flex items-center gap-1.5 text-xs text-pumpkin-50/40">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> loading friends…
              </p>
            ) : friends.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-pumpkin-50/40">
                No accepted friends yet.{" "}
                <Link href="/friends" className="font-semibold text-[var(--accent)] hover:underline">
                  Add a friend
                </Link>{" "}
                to start 1-on-1 voice calls.
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {friends.map((friend) => {
                  const dKey = dmVoiceRoomKey(user.id, friend.id);
                  const inDm = activeCall?.roomKey === dKey;
                  const dPeers = inDm ? participants : activeRooms[dKey] ?? [];
                  return (
                    <li
                      key={friend.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                        inDm
                          ? "border-emerald-400/40 bg-emerald-400/[0.08]"
                          : "border-white/[0.07] bg-black/30"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <AvatarView
                          avatar={friend.avatar}
                          name={friend.displayName}
                          size={34}
                          effect={friend.effect}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-pumpkin-50">
                            {friend.displayName}
                          </p>
                          <p className="truncate text-[0.62rem] text-pumpkin-50/45">
                            {dPeers.length > 0 ? "In call — tap to join" : `@${friend.username}`}
                          </p>
                        </div>
                      </div>
                      {inDm ? (
                        <button
                          type="button"
                          onClick={() => void leaveCall()}
                          className="flex shrink-0 items-center gap-1 rounded-lg border border-red-400/40 bg-red-500/20 px-2.5 py-1.5 text-[0.66rem] font-bold text-red-100"
                        >
                          <PhoneOff className="h-3 w-3" /> Hang up
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void callFriend(friend.id)}
                          disabled={connecting}
                          className={`flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-[0.68rem] font-bold transition disabled:opacity-60 ${
                            dPeers.length > 0
                              ? "bg-emerald-400 text-[#07190d]"
                              : "btn-accent"
                          }`}
                        >
                          <Phone className="h-3 w-3" />
                          {dPeers.length > 0 ? "Join" : "Call"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
