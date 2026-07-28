import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { Sidebar } from "@/components/Sidebar";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  if (!session) redirect("/login");

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      <Sidebar user={session.user} />
      <main style={{ flex: 1, padding: "1.5rem 1.75rem", maxWidth: 1200 }}>{children}</main>
    </div>
  );
}
