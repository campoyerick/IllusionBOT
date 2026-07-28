import { PageHeader } from "@/components/ui";
import { getGuildData } from "@/lib/guild";
import { prisma } from "@/lib/prisma";

function countOpen(map: Record<string, unknown> | undefined) {
  return map ? Object.keys(map).length : 0;
}

export default async function DashboardPage() {
  const data = await getGuildData();
  const recentLogs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 8,
  });

  const callUsers = Object.entries(data.users || {})
    .map(([userId, u]: [string, any]) => ({ userId, total: Number(u?.total) || 0 }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  const kpis = [
    { label: "Tickets abertos", value: countOpen(data.ticket?.open) },
    { label: "Verificações IG", value: countOpen(data.instagram?.verify?.open) },
    { label: "Mutes ativos", value: countOpen(data.mutes) },
    { label: "Registrados", value: Object.keys(data.registration?.registered || {}).length },
    { label: "Tellonym pending", value: Object.values(data.tellonym?.approvals || {}).filter((a: any) => a?.status === "pending").length },
    { label: "Users em call tracking", value: Object.keys(data.users || {}).length },
  ];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Visão geral dos sistemas da Illusion Community."
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
          gap: "0.85rem",
          marginBottom: "1.25rem",
        }}
      >
        {kpis.map((k) => (
          <div key={k.label} className="panel-card kpi">
            <span className="panel-muted">{k.label}</span>
            <strong>{k.value}</strong>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "1rem" }}>
        <div className="panel-card">
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Top call (total)</h2>
          <table className="panel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>User ID</th>
                <th>Segundos</th>
              </tr>
            </thead>
            <tbody>
              {callUsers.map((u, i) => (
                <tr key={u.userId}>
                  <td>{i + 1}</td>
                  <td>
                    <code>{u.userId}</code>
                  </td>
                  <td>{u.total.toLocaleString("pt-BR")}</td>
                </tr>
              ))}
              {callUsers.length === 0 ? (
                <tr>
                  <td colSpan={3} className="panel-muted">
                    Sem dados de call.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="panel-card">
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Auditoria recente</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {recentLogs.map((log) => (
              <div key={log.id} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
                <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                  {log.entity} · {log.action}
                </div>
                <div className="panel-muted" style={{ fontSize: "0.78rem" }}>
                  {log.actorId} · {new Date(log.createdAt).toLocaleString("pt-BR")}
                </div>
              </div>
            ))}
            {recentLogs.length === 0 ? <p className="panel-muted">Nenhum log ainda.</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
