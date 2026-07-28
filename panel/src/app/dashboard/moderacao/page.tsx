import { Button } from "@heroui/react";
import { PageHeader, Field, SaveButton } from "@/components/ui";
import { getGuildData } from "@/lib/guild";
import { saveModSettingsAction, removeMuteAction, removeWarningAction } from "../actions";

export default async function ModeracaoPage() {
  const data = await getGuildData();
  const mutes = Object.entries(data.mutes || {}) as [string, { expiresAt?: number | null }][];
  const warnings = Object.entries(data.warnings || {}) as [string, any[]][];

  return (
    <div>
      <PageHeader title="Moderação" description="Cargo mutado, mutes ativos e avisos." />

      <div style={{ display: "grid", gap: "1rem" }}>
        <form action={saveModSettingsAction} className="panel-card" style={{ display: "grid", gap: 12, gridTemplateColumns: "1fr auto" }}>
          <Field label="Cargo Mutado" name="mutedRoleId" defaultValue={data.mod?.mutedRoleId} />
          <div style={{ alignSelf: "end" }}>
            <SaveButton />
          </div>
        </form>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Mutes ativos ({mutes.length})</h2>
          <table className="panel-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Expira</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {mutes.map(([userId, m]) => (
                <tr key={userId}>
                  <td>
                    <code>{userId}</code>
                  </td>
                  <td>
                    {m?.expiresAt ? new Date(m.expiresAt).toLocaleString("pt-BR") : "Permanente"}
                  </td>
                  <td>
                    <form
                      action={async () => {
                        "use server";
                        await removeMuteAction(userId);
                      }}
                    >
                      <Button type="submit" size="sm" variant="danger">
                        Remover
                      </Button>
                    </form>
                  </td>
                </tr>
              ))}
              {mutes.length === 0 ? (
                <tr>
                  <td colSpan={3} className="panel-muted">
                    Nenhum mute.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Avisos</h2>
          {warnings.map(([userId, list]) => (
            <div key={userId} style={{ marginBottom: 16 }}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                <code>{userId}</code> ({list.length})
              </div>
              <table className="panel-table">
                <thead>
                  <tr>
                    <th>Motivo</th>
                    <th>Mod</th>
                    <th>Quando</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((w, index) => (
                    <tr key={`${userId}-${index}`}>
                      <td>{w.reason}</td>
                      <td>
                        <code>{w.moderatorId || "—"}</code>
                      </td>
                      <td>{w.at ? new Date(w.at).toLocaleString("pt-BR") : "—"}</td>
                      <td>
                        <form
                          action={async () => {
                            "use server";
                            await removeWarningAction(userId, index);
                          }}
                        >
                          <Button type="submit" size="sm" variant="danger">
                            Remover
                          </Button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {warnings.length === 0 ? <p className="panel-muted">Nenhum aviso registrado.</p> : null}
        </div>
      </div>
    </div>
  );
}
