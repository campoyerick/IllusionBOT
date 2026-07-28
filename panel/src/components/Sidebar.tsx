import { SidebarNav } from "./SidebarNav";
import { SignOutButton } from "./SignOutButton";

export function Sidebar({
  user,
}: {
  user: { name?: string | null; image?: string | null; role?: string };
}) {
  return (
    <aside
      style={{
        width: 250,
        minHeight: "100vh",
        background: "var(--sidebar)",
        borderRight: "1px solid var(--border)",
        padding: "1.25rem 1rem",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
        position: "sticky",
        top: 0,
        alignSelf: "flex-start",
      }}
    >
      <div>
        <div style={{ fontSize: "0.75rem", color: "var(--illusion-accent)", letterSpacing: "0.12em" }}>
          ILLUSION
        </div>
        <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>Painel Staff</div>
      </div>

      <SidebarNav />

      <div className="panel-card" style={{ padding: "0.85rem" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image}
              alt=""
              width={36}
              height={36}
              style={{ borderRadius: 999, objectFit: "cover" }}
            />
          ) : (
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 999,
                background: "var(--illusion-blue)",
              }}
            />
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{user.name || "Staff"}</div>
            <div className="panel-muted" style={{ fontSize: "0.75rem" }}>
              {user.role === "admin" ? "Admin" : "Moderador"}
            </div>
          </div>
        </div>
        <SignOutButton />
      </div>
    </aside>
  );
}
