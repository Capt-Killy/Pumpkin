import { JoinGroup } from "@/components/join-group";

export const metadata = {
  title: "group invite — pumpkin",
};

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <div className="mx-auto max-w-xl py-6">
      <JoinGroup code={code} />
    </div>
  );
}
