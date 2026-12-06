import type { MirrorRecord } from "@/lib/types";

export const ACTIVE_MIRROR_KEY = "pumpkin.activeMirror.v1";

export type ActiveMirror = {
  code: string;
  label: string;
};

export function readStoredMirror(): ActiveMirror | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveMirror>;
    if (typeof parsed.code === "string" && parsed.code.length >= 4) {
      return {
        code: parsed.code,
        label: typeof parsed.label === "string" && parsed.label ? parsed.label : "pumpkin mirror",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeStoredMirror(mirror: ActiveMirror | null) {
  if (typeof window === "undefined") return;
  try {
    if (!mirror) {
      window.localStorage.removeItem(ACTIVE_MIRROR_KEY);
      return;
    }
    window.localStorage.setItem(ACTIVE_MIRROR_KEY, JSON.stringify(mirror));
  } catch {
    // ignore private-window storage restrictions
  }
}

export async function mintFreshMirror(
  label = "Activity mirror",
  target = "/activities",
): Promise<ActiveMirror | null> {
  try {
    const response = await fetch("/api/mirrors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, target }),
    });
    const data = (await response.json()) as { mirror?: MirrorRecord };
    if (!response.ok || !data.mirror) return null;
    const active = { code: data.mirror.code, label: data.mirror.label };
    writeStoredMirror(active);
    return active;
  } catch {
    return null;
  }
}

export async function ensureActiveMirror(target = "/activities"): Promise<ActiveMirror | null> {
  const stored = readStoredMirror();
  try {
    const response = await fetch("/api/mirrors", { cache: "no-store" });
    if (response.ok) {
      const data = (await response.json()) as { mirrors?: MirrorRecord[] };
      const list = data.mirrors ?? [];
      if (stored) {
        const match = list.find((item) => item.code === stored.code);
        if (match) {
          const active = { code: match.code, label: match.label };
          writeStoredMirror(active);
          return active;
        }
      }
      if (list.length > 0) {
        const latest = { code: list[0].code, label: list[0].label };
        writeStoredMirror(latest);
        return latest;
      }
    }
  } catch {
    // Fall through to minting
  }

  return mintFreshMirror("Activity mirror", target);
}
