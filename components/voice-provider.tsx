"use client";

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
  BellRing,
  ChevronDown,
  ChevronUp,
  Globe,
  HeadphoneOff,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Radio,
  Users,
  Volume2,
} from "lucide-react";
import { AvatarView } from "@/components/avatar-view";
import { useSettings } from "@/components/providers";
import { useAccount } from "@/lib/account";
import { NICKNAME_KEY } from "@/lib/settings";
import {
  GLOBAL_ONLINE_ROOM_KEY,
  dmVoiceRoomKey,
  groupVoiceRoomKey,
  type IncomingVoiceRing,
  type OutgoingVoiceSignal,
  type VoiceParticipant,
  type VoiceRoomInfo,
  type VoiceSignal,
} from "@/lib/voice-types";

const PEER_STORAGE_KEY = "pumpkin.voicePeerId";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:global.stun.twilio.com:3478" },
  ],
};

type PeerEntry = {
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  remoteStream: MediaStream | null;
};

type ActiveCallState = VoiceRoomInfo & {
  joinedAt: number;
  listenOnly: boolean;
  micError: string | null;
};

type VoiceContextValue = {
  activeCall: ActiveCallState | null;
  connecting: boolean;
  participants: VoiceParticipant[];
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
  micLevel: number;
  connectedPeerIds: string[];
  publicRooms: Record<string, VoiceParticipant[]>;
  activeRooms: Record<string, VoiceParticipant[]>;
  incomingCalls: IncomingVoiceRing[];
  joinRoom: (roomKey: string, options?: { ring?: boolean }) => Promise<boolean>;
  joinGlobalCall: (channelKey?: string) => Promise<boolean>;
  callFriend: (friendId: string) => Promise<boolean>;
  joinGroupCall: (groupId: number) => Promise<boolean>;
  ringCurrentRoom: () => Promise<void>;
  leaveCall: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  retryMic: () => Promise<void>;
  declineIncoming: (roomKey: string) => Promise<void>;
};

const VoiceContext = createContext<VoiceContextValue | null>(null);

function getOrCreatePeerId(): string {
  if (typeof window === "undefined") return "vp_server_placeholder";
  try {
    const existing = window.sessionStorage.getItem(PEER_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const fresh = `vp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(PEER_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return `vp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function readGuestNickname(): string {
  if (typeof window === "undefined") return "Guest";
  try {
    const stored = window.localStorage.getItem(NICKNAME_KEY)?.trim();
    if (stored) return stored.slice(0, 28);
  } catch {
    // ignore
  }
  return "Guest";
}

function playTone(kind: "join" | "leave" | "ring") {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      kind === "join"
        ? [
            { freq: 440, start: 0, dur: 0.09 },
            { freq: 587.33, start: 0.09, dur: 0.14 },
          ]
        : kind === "leave"
          ? [
              { freq: 523.25, start: 0, dur: 0.09 },
              { freq: 349.23, start: 0.09, dur: 0.14 },
            ]
          : [
              { freq: 659.25, start: 0, dur: 0.12 },
              { freq: 783.99, start: 0.14, dur: 0.16 },
            ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.06, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Audio feedback is optional
  }
}

function RemoteAudioPlayer({
  stream,
  deafened,
}: {
  stream: MediaStream;
  deafened: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const node = audioRef.current;
    if (!node) return;
    if (node.srcObject !== stream) {
      node.srcObject = stream;
    }
    node.muted = deafened;
    void node.play().catch(() => {});
  }, [stream, deafened]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function formatDuration(startedAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const { user } = useAccount();
  const { notify } = useSettings();

  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [participants, setParticipants] = useState<VoiceParticipant[]>([]);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const [clockNow, setClockNow] = useState(() => Date.now());

  const [publicRooms, setPublicRooms] = useState<Record<string, VoiceParticipant[]>>({});
  const [activeRooms, setActiveRooms] = useState<Record<string, VoiceParticipant[]>>({});
  const [incomingCalls, setIncomingCalls] = useState<IncomingVoiceRing[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<{ peerId: string; stream: MediaStream }[]>([]);
  const [connectedPeerIds, setConnectedPeerIds] = useState<string[]>([]);

  const peerIdRef = useRef<string>("");
  const activeCallRef = useRef<ActiveCallState | null>(null);
  const mutedRef = useRef(false);
  const deafenedRef = useRef(false);
  const speakingRef = useRef(false);
  const lastSignalIdRef = useRef(0);
  const outboxRef = useRef<OutgoingVoiceSignal[]>([]);
  const syncingRef = useRef(false);
  const syncSoonTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const rungIdsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    peerIdRef.current = getOrCreatePeerId();
  }, []);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    mutedRef.current = muted;
    const stream = localStreamRef.current;
    if (stream) {
      const enabled = !muted && !deafened;
      stream.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
    if (muted || deafened) {
      speakingRef.current = false;
      setSpeaking(false);
      setMicLevel(0);
    }
  }, [muted, deafened]);

  useEffect(() => {
    deafenedRef.current = deafened;
  }, [deafened]);

  useEffect(() => {
    if (!activeCall) return;
    setClockNow(Date.now());
    const timer = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeCall]);

  const refreshStreamList = useCallback(() => {
    const list: { peerId: string; stream: MediaStream }[] = [];
    const connected: string[] = [];
    peersRef.current.forEach((entry, remotePeerId) => {
      if (entry.remoteStream) {
        list.push({ peerId: remotePeerId, stream: entry.remoteStream });
      }
      if (
        entry.pc.connectionState === "connected" ||
        entry.pc.iceConnectionState === "connected" ||
        entry.pc.iceConnectionState === "completed"
      ) {
        connected.push(remotePeerId);
      }
    });
    setRemoteStreams(list);
    setConnectedPeerIds(connected);
  }, []);

  const closePeer = useCallback(
    (remotePeerId: string) => {
      const entry = peersRef.current.get(remotePeerId);
      if (!entry) return;
      try {
        entry.pc.ontrack = null;
        entry.pc.onicecandidate = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.oniceconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // ignore
      }
      peersRef.current.delete(remotePeerId);
      refreshStreamList();
    },
    [refreshStreamList],
  );

  const stopLocalMedia = useCallback(() => {
    if (meterTimerRef.current) {
      clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    speakingRef.current = false;
    setSpeaking(false);
    setMicLevel(0);
  }, []);

  const teardownAllPeers = useCallback(() => {
    peersRef.current.forEach((entry) => {
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
    });
    peersRef.current.clear();
    outboxRef.current = [];
    setRemoteStreams([]);
    setConnectedPeerIds([]);
  }, []);

  const startMicMeter = useCallback((stream: MediaStream) => {
    if (meterTimerRef.current) clearInterval(meterTimerRef.current);
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      meterTimerRef.current = setInterval(() => {
        if (mutedRef.current || deafenedRef.current) {
          speakingRef.current = false;
          setSpeaking(false);
          setMicLevel(0);
          return;
        }
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const avg = sum / data.length;
        const normalized = Math.min(1, avg / 48);
        const nowSpeaking = avg > 11;
        speakingRef.current = nowSpeaking;
        setSpeaking(nowSpeaking);
        setMicLevel(normalized);
      }, 130);
    } catch {
      // Metering is optional
    }
  }, []);

  const acquireMicrophone = useCallback(async (): Promise<{
    stream: MediaStream | null;
    error: string | null;
  }> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return {
        stream: null,
        error: "Microphone unavailable in this browser context — joined in listen-only mode.",
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;
      startMicMeter(stream);
      return { stream, error: null };
    } catch {
      return {
        stream: null,
        error: "Mic permission blocked or no mic found — joined in listen-only mode.",
      };
    }
  }, [startMicMeter]);

  const scheduleImmediateSync = useCallback((fn: () => Promise<void>) => {
    if (syncSoonTimerRef.current) clearTimeout(syncSoonTimerRef.current);
    syncSoonTimerRef.current = setTimeout(() => {
      void fn();
    }, 60);
  }, []);

  const syncOnceRef = useRef<() => Promise<void>>(async () => {});

  const queueSignal = useCallback(
    (signal: OutgoingVoiceSignal) => {
      outboxRef.current.push(signal);
      scheduleImmediateSync(() => syncOnceRef.current());
    },
    [scheduleImmediateSync],
  );

  const ensurePeer = useCallback(
    (remotePeerId: string, initiateIfLeader: boolean): PeerEntry => {
      const existing = peersRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const entry: PeerEntry = {
        pc,
        makingOffer: false,
        ignoreOffer: false,
        pendingCandidates: [],
        remoteStream: null,
      };
      peersRef.current.set(remotePeerId, entry);

      const localStream = localStreamRef.current;
      if (localStream && localStream.getAudioTracks().length > 0) {
        localStream.getAudioTracks().forEach((track) => {
          pc.addTrack(track, localStream);
        });
      } else {
        try {
          pc.addTransceiver("audio", { direction: "recvonly" });
        } catch {
          // ignore
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          queueSignal({
            toPeer: remotePeerId,
            kind: "ice",
            payload: JSON.stringify(event.candidate.toJSON()),
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams?.[0] ?? new MediaStream([event.track]);
        entry.remoteStream = stream;
        refreshStreamList();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
        refreshStreamList();
      };

      pc.oniceconnectionstatechange = () => {
        refreshStreamList();
      };

      const myPeerId = peerIdRef.current;
      if (initiateIfLeader && myPeerId < remotePeerId) {
        void (async () => {
          try {
            entry.makingOffer = true;
            const offer = await pc.createOffer();
            if (pc.signalingState !== "stable") return;
            await pc.setLocalDescription(offer);
            if (pc.localDescription) {
              queueSignal({
                toPeer: remotePeerId,
                kind: "offer",
                payload: JSON.stringify(pc.localDescription),
              });
            }
          } catch {
            // ignore transient offer race
          } finally {
            entry.makingOffer = false;
          }
        })();
      }

      return entry;
    },
    [queueSignal, refreshStreamList],
  );

  const handleIncomingSignal = useCallback(
    async (signal: VoiceSignal) => {
      const fromPeer = signal.fromPeer;
      if (!fromPeer || fromPeer === peerIdRef.current) return;

      if (signal.kind === "bye") {
        closePeer(fromPeer);
        return;
      }

      const entry = ensurePeer(fromPeer, false);
      const pc = entry.pc;
      const polite = peerIdRef.current > fromPeer;

      try {
        if (signal.kind === "offer" || signal.kind === "answer") {
          const description = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
          const offerCollision =
            description.type === "offer" &&
            (entry.makingOffer || pc.signalingState !== "stable");

          entry.ignoreOffer = !polite && offerCollision;
          if (entry.ignoreOffer) return;

          await pc.setRemoteDescription(description);

          if (entry.pendingCandidates.length > 0) {
            const queued = [...entry.pendingCandidates];
            entry.pendingCandidates = [];
            for (const candidate of queued) {
              try {
                await pc.addIceCandidate(candidate);
              } catch {
                // ignore stale candidate
              }
            }
          }

          if (description.type === "offer") {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (pc.localDescription) {
              queueSignal({
                toPeer: fromPeer,
                kind: "answer",
                payload: JSON.stringify(pc.localDescription),
              });
            }
          }
        } else if (signal.kind === "ice") {
          if (entry.ignoreOffer) return;
          const candidate = JSON.parse(signal.payload) as RTCIceCandidateInit;
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(candidate);
          } else {
            entry.pendingCandidates.push(candidate);
          }
        }
      } catch {
        // Ignore malformed or out-of-order WebRTC signals
      }
    },
    [closePeer, ensurePeer, queueSignal],
  );

  const reconcilePeers = useCallback(
    (roomParticipants: VoiceParticipant[]) => {
      const myPeerId = peerIdRef.current;
      const activeRemoteIds = new Set(
        roomParticipants.map((p) => p.peerId).filter((id) => id !== myPeerId),
      );

      peersRef.current.forEach((_entry, remoteId) => {
        if (!activeRemoteIds.has(remoteId)) {
          closePeer(remoteId);
        }
      });

      activeRemoteIds.forEach((remoteId) => {
        ensurePeer(remoteId, true);
      });
    },
    [closePeer, ensurePeer],
  );

  const pollStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/voice/status", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as {
        publicRooms?: Record<string, VoiceParticipant[]>;
        activeRooms?: Record<string, VoiceParticipant[]>;
        incoming?: IncomingVoiceRing[];
      };

      if (data.publicRooms) setPublicRooms(data.publicRooms);
      if (data.activeRooms) setActiveRooms(data.activeRooms);

      const incoming = data.incoming ?? [];
      setIncomingCalls(incoming);

      for (const ring of incoming) {
        if (!rungIdsRef.current.has(ring.id)) {
          rungIdsRef.current.add(ring.id);
          if (!deafenedRef.current) playTone("ring");
        }
      }
    } catch {
      // ignore offline hiccup
    }
  }, []);

  useEffect(() => {
    void pollStatus();
    const timer = setInterval(() => void pollStatus(), 4000);
    return () => clearInterval(timer);
  }, [pollStatus, user?.id]);

  const leaveCall = useCallback(async () => {
    const current = activeCallRef.current;
    const myPeerId = peerIdRef.current;

    activeCallRef.current = null;
    setActiveCall(null);
    setParticipants([]);
    teardownAllPeers();
    stopLocalMedia();
    playTone("leave");

    if (current && myPeerId) {
      try {
        await fetch("/api/voice/leave", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ peerId: myPeerId, roomKey: current.roomKey }),
          keepalive: true,
        });
      } catch {
        // ignore
      }
    }
    void pollStatus();
  }, [pollStatus, stopLocalMedia, teardownAllPeers]);

  const syncOnce = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current || syncingRef.current) return;

    syncingRef.current = true;
    const batch = outboxRef.current.splice(0, 35);

    try {
      const response = await fetch("/api/voice/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomKey: current.roomKey,
          peerId: peerIdRef.current,
          guestName: readGuestNickname(),
          muted: mutedRef.current || current.listenOnly,
          deafened: deafenedRef.current,
          speaking: speakingRef.current,
          lastSignalId: lastSignalIdRef.current,
          signals: batch,
        }),
        cache: "no-store",
      });

      if (response.status === 401 || response.status === 403 || response.status === 404) {
        notify("Voice call ended or access changed");
        await leaveCall();
        return;
      }

      if (!response.ok) {
        if (batch.length > 0) {
          outboxRef.current.unshift(...batch);
        }
        return;
      }

      const data = (await response.json()) as {
        participants?: VoiceParticipant[];
        signals?: VoiceSignal[];
        lastSignalId?: number;
        room?: VoiceRoomInfo;
      };

      if (typeof data.lastSignalId === "number") {
        lastSignalIdRef.current = Math.max(lastSignalIdRef.current, data.lastSignalId);
      }

      const roomList = data.participants ?? [];
      setParticipants(roomList);
      reconcilePeers(roomList);

      for (const signal of data.signals ?? []) {
        await handleIncomingSignal(signal);
      }
    } catch {
      if (batch.length > 0) {
        outboxRef.current.unshift(...batch);
      }
    } finally {
      syncingRef.current = false;
    }
  }, [handleIncomingSignal, leaveCall, notify, reconcilePeers]);

  useEffect(() => {
    syncOnceRef.current = syncOnce;
  }, [syncOnce]);

  useEffect(() => {
    if (!activeCall) return;
    const interval = setInterval(() => {
      void syncOnce();
    }, 1200);
    return () => clearInterval(interval);
  }, [activeCall, syncOnce]);

  useEffect(() => {
    const handleUnload = () => {
      const current = activeCallRef.current;
      const myPeerId = peerIdRef.current;
      if (!current || !myPeerId) return;
      try {
        const blob = new Blob(
          [JSON.stringify({ peerId: myPeerId, roomKey: current.roomKey })],
          { type: "application/json" },
        );
        navigator.sendBeacon?.("/api/voice/leave", blob);
      } catch {
        // ignore
      }
    };
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, []);

  const joinRoom = useCallback(
    async (roomKey: string, options?: { ring?: boolean }): Promise<boolean> => {
      const targetKey = roomKey.trim();
      if (!targetKey) return false;

      if (activeCallRef.current?.roomKey === targetKey) {
        setExpanded(true);
        return true;
      }

      setConnecting(true);
      try {
        if (activeCallRef.current) {
          await leaveCall();
        }

        const myPeerId = peerIdRef.current || getOrCreatePeerId();
        peerIdRef.current = myPeerId;

        const mic = await acquireMicrophone();
        const isListenOnly = !mic.stream;
        if (isListenOnly) {
          setMuted(true);
          mutedRef.current = true;
        } else {
          setMuted(false);
          mutedRef.current = false;
        }

        const response = await fetch("/api/voice/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomKey: targetKey,
            peerId: myPeerId,
            guestName: readGuestNickname(),
            muted: isListenOnly,
            deafened: deafenedRef.current,
            ring: options?.ring !== false,
          }),
        });

        const data = (await response.json()) as {
          ok?: boolean;
          error?: string;
          room?: VoiceRoomInfo;
          participants?: VoiceParticipant[];
          lastSignalId?: number;
        };

        if (!response.ok || !data.ok || !data.room) {
          stopLocalMedia();
          notify(data.error ?? "Could not join voice call");
          return false;
        }

        lastSignalIdRef.current = data.lastSignalId ?? 0;
        const callState: ActiveCallState = {
          ...data.room,
          joinedAt: Date.now(),
          listenOnly: isListenOnly,
          micError: mic.error,
        };

        activeCallRef.current = callState;
        setActiveCall(callState);
        setExpanded(true);
        setIncomingCalls((prev) => prev.filter((item) => item.roomKey !== data.room!.roomKey));

        const initialParticipants = data.participants ?? [];
        setParticipants(initialParticipants);
        reconcilePeers(initialParticipants);
        playTone("join");

        if (isListenOnly && mic.error) {
          notify("Joined voice call (listen-only — click Enable Mic to talk)");
        } else {
          notify(`Joined ${data.room.label}`);
        }

        void pollStatus();
        return true;
      } catch {
        stopLocalMedia();
        notify("Could not connect to voice server");
        return false;
      } finally {
        setConnecting(false);
      }
    },
    [acquireMicrophone, leaveCall, notify, pollStatus, reconcilePeers, stopLocalMedia],
  );

  const joinGlobalCall = useCallback(
    async (channelKey = GLOBAL_ONLINE_ROOM_KEY) => joinRoom(channelKey, { ring: false }),
    [joinRoom],
  );

  const callFriend = useCallback(
    async (friendId: string) => {
      if (!user) {
        notify("Sign in to voice call friends");
        return false;
      }
      return joinRoom(dmVoiceRoomKey(user.id, friendId), { ring: true });
    },
    [joinRoom, notify, user],
  );

  const joinGroupCall = useCallback(
    async (groupId: number) => {
      if (!user) {
        notify("Sign in to join private group calls");
        return false;
      }
      return joinRoom(groupVoiceRoomKey(groupId), { ring: true });
    },
    [joinRoom, notify, user],
  );

  const ringCurrentRoom = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current || current.scope === "global") return;
    try {
      const res = await fetch("/api/voice/ring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ring", roomKey: current.roomKey }),
      });
      if (res.ok) {
        notify(
          current.scope === "dm"
            ? `Ringing ${current.label}…`
            : `Sent call alert to ${current.label}`,
        );
      }
    } catch {
      // ignore
    }
  }, [notify]);

  const declineIncoming = useCallback(async (roomKey: string) => {
    setIncomingCalls((prev) => prev.filter((item) => item.roomKey !== roomKey));
    try {
      await fetch("/api/voice/ring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decline", roomKey }),
      });
    } catch {
      // ignore
    }
  }, []);

  const retryMic = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current) return;

    const mic = await acquireMicrophone();
    if (!mic.stream) {
      notify(mic.error ?? "Microphone still unavailable");
      return;
    }

    const audioTrack = mic.stream.getAudioTracks()[0];
    if (audioTrack) {
      peersRef.current.forEach((entry, remotePeerId) => {
        const sender = entry.pc.getSenders().find((s) => s.track?.kind === "audio" || !s.track);
        if (sender) {
          void sender.replaceTrack(audioTrack);
        } else {
          entry.pc.addTrack(audioTrack, mic.stream!);
        }
        void (async () => {
          try {
            entry.makingOffer = true;
            const offer = await entry.pc.createOffer();
            await entry.pc.setLocalDescription(offer);
            if (entry.pc.localDescription) {
              queueSignal({
                toPeer: remotePeerId,
                kind: "offer",
                payload: JSON.stringify(entry.pc.localDescription),
              });
            }
          } catch {
            // ignore
          } finally {
            entry.makingOffer = false;
          }
        })();
      });
    }

    const updated: ActiveCallState = {
      ...current,
      listenOnly: false,
      micError: null,
    };
    activeCallRef.current = updated;
    setActiveCall(updated);
    setMuted(false);
    mutedRef.current = false;
    notify("Microphone connected!");
  }, [acquireMicrophone, notify, queueSignal]);

  const toggleMute = useCallback(() => {
    if (activeCallRef.current?.listenOnly) {
      void retryMic();
      return;
    }
    setMuted((prev) => !prev);
  }, [retryMic]);

  const toggleDeafen = useCallback(() => {
    setDeafened((prev) => !prev);
  }, []);

  const contextValue = useMemo<VoiceContextValue>(
    () => ({
      activeCall,
      connecting,
      participants,
      muted,
      deafened,
      speaking,
      micLevel,
      connectedPeerIds,
      publicRooms,
      activeRooms,
      incomingCalls,
      joinRoom,
      joinGlobalCall,
      callFriend,
      joinGroupCall,
      ringCurrentRoom,
      leaveCall,
      toggleMute,
      toggleDeafen,
      retryMic,
      declineIncoming,
    }),
    [
      activeCall,
      connecting,
      participants,
      muted,
      deafened,
      speaking,
      micLevel,
      connectedPeerIds,
      publicRooms,
      activeRooms,
      incomingCalls,
      joinRoom,
      joinGlobalCall,
      callFriend,
      joinGroupCall,
      ringCurrentRoom,
      leaveCall,
      toggleMute,
      toggleDeafen,
      retryMic,
      declineIncoming,
    ],
  );

  return (
    <VoiceContext.Provider value={contextValue}>
      {children}

      {/* Hidden remote WebRTC audio streams */}
      {remoteStreams.map((item) => (
        <RemoteAudioPlayer key={item.peerId} stream={item.stream} deafened={deafened} />
      ))}

      {/* Incoming Friend / Group Call Ring Banner */}
      {incomingCalls.length > 0 ? (
        <div className="fixed right-4 top-4 z-[95] flex w-[310px] max-w-[calc(100vw-2rem)] flex-col gap-2">
          {incomingCalls.map((ring) => (
            <div
              key={ring.id}
              className="glass animate-rise rounded-2xl border border-emerald-400/35 bg-[#120c09]/95 p-3.5 shadow-2xl"
            >
              <div className="flex items-center gap-3">
                <div className="relative">
                  <AvatarView
                    avatar={ring.callerAvatar}
                    name={ring.callerName}
                    size={42}
                    effect={ring.callerEffect}
                  />
                  <span className="absolute -bottom-1 -right-1 grid h-5 w-5 animate-bounce place-items-center rounded-full bg-emerald-400 text-[#07190d] shadow">
                    <PhoneIncoming className="h-3 w-3" />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.6rem] font-bold uppercase tracking-[0.18em] text-emerald-300">
                    {ring.scope === "dm" ? "incoming friend call" : "group voice call"}
                  </p>
                  <p className="truncate text-sm font-bold text-pumpkin-50">{ring.label}</p>
                  <p className="truncate text-[0.65rem] text-pumpkin-50/45">
                    @{ring.callerUsername} · {ring.activeCount} in call
                  </p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => void joinRoom(ring.roomKey, { ring: false })}
                  disabled={connecting}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-400 px-3 py-2 text-xs font-bold text-[#07190d] transition hover:brightness-110 disabled:opacity-60"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Answer
                </button>
                <button
                  type="button"
                  onClick={() => void declineIncoming(ring.roomKey)}
                  className="btn-ghost flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-red-200 hover:border-red-400/40 hover:bg-red-500/15"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Persistent Floating Active Call Dock */}
      {activeCall ? (
        <aside
          aria-label="Active voice call"
          className="fixed bottom-4 right-4 z-[88] w-[336px] max-w-[calc(100vw-1.5rem)]"
        >
          <div className="glass overflow-hidden rounded-2xl border border-[var(--accent-line)] bg-[#120b08]/95 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-black/45 px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-emerald-400/35 bg-emerald-400/15 text-emerald-300">
                  {activeCall.scope === "global" ? (
                    <Globe className="h-4 w-4" />
                  ) : activeCall.scope === "group" ? (
                    <Users className="h-4 w-4" />
                  ) : (
                    <Phone className="h-4 w-4" />
                  )}
                  <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-ping rounded-full bg-emerald-400" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-bold text-pumpkin-50">{activeCall.label}</p>
                    <span className="shrink-0 font-mono text-[0.62rem] text-emerald-300/90">
                      {formatDuration(activeCall.joinedAt, clockNow)}
                    </span>
                  </div>
                  <p className="truncate text-[0.62rem] text-pumpkin-50/45">
                    {participants.length} connected · {activeCall.subtitle}
                  </p>
                </div>
                {expanded ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-pumpkin-50/45" />
                ) : (
                  <ChevronUp className="h-4 w-4 shrink-0 text-pumpkin-50/45" />
                )}
              </button>
            </div>

            {expanded ? (
              <div className="p-3">
                {activeCall.listenOnly ? (
                  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-300/25 bg-amber-400/10 px-2.5 py-2 text-[0.66rem] text-amber-100">
                    <span className="leading-snug">Listen-only mode (mic off)</span>
                    <button
                      type="button"
                      onClick={() => void retryMic()}
                      className="shrink-0 rounded-lg border border-amber-300/40 bg-amber-300/20 px-2 py-1 font-bold text-amber-50 hover:bg-amber-300/30"
                    >
                      Enable Mic
                    </button>
                  </div>
                ) : null}

                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                  {participants.map((person) => {
                    const isMe = person.peerId === peerIdRef.current;
                    const isTalking = isMe ? speaking : person.speaking;
                    const isPeerLinked = isMe || connectedPeerIds.includes(person.peerId);
                    return (
                      <div
                        key={person.peerId}
                        className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5 transition ${
                          isTalking
                            ? "border-emerald-400/55 bg-emerald-400/[0.09]"
                            : "border-white/[0.06] bg-black/30"
                        }`}
                      >
                        <div
                          className={`rounded-full p-0.5 transition ${
                            isTalking ? "ring-2 ring-emerald-400" : ""
                          }`}
                        >
                          <AvatarView
                            avatar={person.avatar ?? JSON.stringify({ kind: "initials" })}
                            name={person.displayName}
                            size={28}
                            effect={person.effect}
                            ring={false}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-pumpkin-50">
                            <span className="truncate">{person.displayName}</span>
                            {isMe ? (
                              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 text-[0.54rem] font-bold uppercase text-[var(--accent)]">
                                you
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[0.58rem] text-pumpkin-50/40">
                            {isMe
                              ? activeCall.listenOnly
                                ? "listening"
                                : muted
                                  ? "muted"
                                  : isTalking
                                    ? "speaking…"
                                    : "mic ready"
                              : isPeerLinked
                                ? isTalking
                                  ? "speaking…"
                                  : "audio linked"
                                : "connecting peer…"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 text-pumpkin-50/50">
                          {person.deafened ? (
                            <HeadphoneOff className="h-3.5 w-3.5 text-red-300" />
                          ) : person.muted ? (
                            <MicOff className="h-3.5 w-3.5 text-amber-300" />
                          ) : isTalking ? (
                            <Volume2 className="h-3.5 w-3.5 animate-pulse text-emerald-300" />
                          ) : (
                            <Radio className="h-3 w-3 text-emerald-400/50" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!activeCall.listenOnly ? (
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="text-[0.58rem] uppercase tracking-wider text-pumpkin-50/35">
                      mic
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all duration-100"
                        style={{ width: `${Math.round(micLevel * 100)}%` }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-1.5 border-t border-white/10 bg-black/40 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  title={muted ? "Unmute microphone" : "Mute microphone"}
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[0.68rem] font-semibold transition ${
                    muted || activeCall.listenOnly
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                      : "border-white/10 bg-white/[0.06] text-pumpkin-50 hover:border-white/25"
                  }`}
                >
                  {muted || activeCall.listenOnly ? (
                    <MicOff className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                  {activeCall.listenOnly ? "Mic Off" : muted ? "Muted" : "Mic"}
                </button>

                <button
                  type="button"
                  onClick={toggleDeafen}
                  title={deafened ? "Undeafen audio" : "Deafen incoming audio"}
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[0.68rem] font-semibold transition ${
                    deafened
                      ? "border-red-400/40 bg-red-500/15 text-red-200"
                      : "border-white/10 bg-white/[0.06] text-pumpkin-50 hover:border-white/25"
                  }`}
                >
                  {deafened ? (
                    <HeadphoneOff className="h-3.5 w-3.5" />
                  ) : (
                    <Headphones className="h-3.5 w-3.5" />
                  )}
                  {deafened ? "Deaf" : "Audio"}
                </button>

                {activeCall.scope !== "global" ? (
                  <button
                    type="button"
                    onClick={() => void ringCurrentRoom()}
                    title="Ring offline/other members again"
                    className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-white/[0.06] text-pumpkin-50/75 transition hover:border-[var(--accent-line)] hover:text-[var(--accent)]"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => void leaveCall()}
                disabled={connecting}
                className="flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-[0.68rem] font-bold text-red-100 transition hover:bg-red-500/35"
              >
                {connecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PhoneOff className="h-3.5 w-3.5" />
                )}
                Hang up
              </button>
            </div>
          </div>
        </aside>
      ) : null}
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error("useVoice must be used inside VoiceProvider");
  return ctx;
}
