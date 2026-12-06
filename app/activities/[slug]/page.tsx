import { notFound, redirect } from "next/navigation";
import { ActivityDetailView } from "@/components/activities/activity-detail-view";
import { activityBySlug } from "@/lib/activities";
import { ensureServerMirror } from "@/lib/mirror-server";

export const dynamic = "force-dynamic";

export default async function ActivityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const activity = activityBySlug(slug);
  if (!activity) notFound();

  const mirror = await ensureServerMirror();
  if (mirror) {
    redirect(`/m/${mirror.code}/activities/${activity.slug}`);
  }

  return <ActivityDetailView activity={activity} mirror={null} />;
}
