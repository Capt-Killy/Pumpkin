import { AdminConsole } from "@/components/admin-console";

export const metadata = {
  title: "admin — pumpkin",
};

export default function AdminPage() {
  return (
    <div className="space-y-4">
      <AdminConsole />
    </div>
  );
}
