import { PageHeader } from "@/components/ui";
import { getGuildData } from "@/lib/guild";

export default async function ConvitesPage() {
  const data = await getGuildData();
  const personal = Object.entries(data.invites?.personal || {}) as [string, any][];
  const referrals = Object.entries(data.invites?.referrals || {}) as [string, any][];

  return (
    <div>
      <PageHeader title="Convites" description="Convites pessoais e referrals." />

      <div style={{ display: "grid", gap: "1rem" }}>
        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Pessoais ({personal.length})</h2>
          <table className="panel-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Código</th>
                <th>Canal</th>
                <th>Criado</th>
              </tr>
            </thead>
            <tbody>
              {personal.map(([userId, inv]) => (
                <tr key={userId}>
                  <td>
                    <code>{userId}</code>
                  </td>
                  <td>{inv.code}</td>
                  <td>
                    <code>{inv.channelId}</code>
                  </td>
                  <td>{inv.createdAt ? new Date(inv.createdAt).toLocaleString("pt-BR") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Referrals ({referrals.length})</h2>
          <table className="panel-table">
            <thead>
              <tr>
                <th>Membro</th>
                <th>Inviter</th>
                <th>Código</th>
                <th>Entrou</th>
                <th>Saiu</th>
              </tr>
            </thead>
            <tbody>
              {referrals.slice(0, 200).map(([memberId, ref]) => (
                <tr key={memberId}>
                  <td>
                    <code>{memberId}</code>
                  </td>
                  <td>
                    <code>{ref.inviterId}</code>
                  </td>
                  <td>{ref.code || "—"}</td>
                  <td>{ref.joinedAt ? new Date(ref.joinedAt).toLocaleString("pt-BR") : "—"}</td>
                  <td>{ref.leftAt ? new Date(ref.leftAt).toLocaleString("pt-BR") : "ativo"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
