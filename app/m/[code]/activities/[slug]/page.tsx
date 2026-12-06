import { notFound } from "next/navigation";
import { ActivityDetailView } from "@/components/activities/activity-detail-view";
import { activityBySlug } from "@/lib/activities";
import { resolveMirror } from "@/lib/mirror-server";

export const dynamic = "force-dynamic";

export default async function MirrorActivityDetailPage({
  params,
}: {
  params: Promise<{ code: string; slug: string }>;
}) {
  const { code, slug } = await params;
  const mirror = await resolveMirror(code, false);
  if (!mirror) notFound();

  const activity = activityBySlug(slug);
  if (!activity) notFound();

  return (
    <ActivityDetailView
      activity={activity}
      mirror={{ code: mirror.code, label: mirror.label }}
    />
  );
}
