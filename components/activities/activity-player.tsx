"use client";

import { useEffect } from "react";
import { Waypoints } from "lucide-react";
import { BrickBurn } from "@/components/activities/brick-burn";
import { HalloweenPinball } from "@/components/activities/halloween-pinball";
import { MirrorGate } from "@/components/activities/mirror-gate";
import { NeonSnake } from "@/components/activities/neon-snake";
import { PumpkinPairs } from "@/components/activities/pumpkin-pairs";
import { TargetRush } from "@/components/activities/target-rush";
import { WebActivityFrame } from "@/components/activities/web-activity-frame";
import { ACTIVITIES, activityBySlug } from "@/lib/activities";
import { writeStoredMirror, type ActiveMirror } from "@/lib/mirror-client";

export function ActivityPlayer({
  slug,
  mirror,
}: {
  slug: string;
  mirror?: ActiveMirror | null;
}) {
  const activity = activityBySlug(slug) ?? ACTIVITIES[0];

  useEffect(() => {
    if (mirror) writeStoredMirror(mirror);
  }, [mirror]);

  if (!mirror) {
    return <MirrorGate activity={activity} />;
  }

  if (activity.builtin) {
    return (
      <div className="space-y-2.5">
        <div className="glass flex items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3.5 py-2 text-[0.7rem] text-emerald-200">
          <span className="flex items-center gap-1.5 font-semibold">
            <Waypoints className="h-3.5 w-3.5 text-emerald-300" />
            Running inside mirror <code className="font-mono">/m/{mirror.code}</code>
          </span>
          <span className="text-pumpkin-50/45">{mirror.label}</span>
        </div>
        {slug === "snake" ? (
          <NeonSnake />
        ) : slug === "breakout" ? (
          <BrickBurn />
        ) : slug === "halloween-pinball" ? (
          <HalloweenPinball />
        ) : slug === "memory" ? (
          <PumpkinPairs />
        ) : (
          <TargetRush />
        )}
      </div>
    );
  }

  return <WebActivityFrame activity={activity} mirror={mirror} />;
}
