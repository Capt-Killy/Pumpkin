export type VoiceScope = "global" | "group" | "dm";

export type VoiceSignalKind = "offer" | "answer" | "ice" | "bye";

export type VoiceParticipant = {
  peerId: string;
  userId: string | null;
  displayName: string;
  avatar: string | null;
  effect: string;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
  joinedAt: string;
};

export type VoiceSignal = {
  id: number;
  fromPeer: string;
  toPeer: string;
  kind: VoiceSignalKind;
  payload: string;
};

export type OutgoingVoiceSignal = {
  toPeer: string;
  kind: VoiceSignalKind;
  payload: string;
};

export type VoiceRoomInfo = {
  roomKey: string;
  scope: VoiceScope;
  label: string;
  subtitle: string;
};

export type IncomingVoiceRing = {
  id: number;
  roomKey: string;
  scope: "dm" | "group";
  label: string;
  callerName: string;
  callerUsername: string;
  callerAvatar: string | null;
  callerEffect: string;
  activeCount: number;
  createdAt: string;
};

export const GLOBAL_ONLINE_ROOM_KEY = "global:online";

export const PUBLIC_VOICE_CHANNELS: {
  roomKey: string;
  label: string;
  subtitle: string;
}[] = [
  {
    roomKey: GLOBAL_ONLINE_ROOM_KEY,
    label: "Everyone Online",
    subtitle: "Open live call with everyone currently on pumpkin",
  },
  {
    roomKey: "global:main",
    label: "Main Lounge",
    subtitle: "General hangout voice room",
  },
  {
    roomKey: "global:chill",
    label: "Late Night Chill",
    subtitle: "Low-key voice room while browsing",
  },
];

export function dmVoiceRoomKey(userA: string, userB: string): string {
  const sorted = [userA.trim().toLowerCase(), userB.trim().toLowerCase()].sort();
  return `dm:${sorted[0]}:${sorted[1]}`;
}

export function groupVoiceRoomKey(groupId: number): string {
  return `group:${groupId}`;
}
