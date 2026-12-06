import { notFound } from "next/navigation";
import { AdminConsole } from "@/components/admin-console";
import { resolveMirror } from "@/lib/mirror-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "admin — pumpkin",
};

export default async function MirrorAdminPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const mirror = await resolveMirror(code, false);
  if (!mirror) notFound();

  return (
    <div className="space-y-4">
      <AdminConsole />
    </div>
  );
}
