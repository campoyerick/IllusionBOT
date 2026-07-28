import { PageHeader, Field, TextArea, SaveButton } from "@/components/ui";
import { getGuildData } from "@/lib/guild";
import { saveRegistrationAction } from "../actions";

export default async function RegistroPage() {
  const data = await getGuildData();
  const r = data.registration || {};
  const registered = Object.entries(r.registered || {}) as [string, any][];

  return (
    <div>
      <PageHeader title="Registro" description="Painel de registro e membros registrados." />

      <form action={saveRegistrationAction} className="panel-card" style={{ display: "grid", gap: 12, marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Canal do painel" name="channelId" defaultValue={r.channelId} />
          <Field label="Canal de logs" name="logChannelId" defaultValue={r.logChannelId} />
          <Field label="Título" name="title" defaultValue={r.panel?.title} />
          <Field label="Cargo masculino" name="role_male" defaultValue={r.roles?.male} />
          <Field label="Cargo feminino" name="role_female" defaultValue={r.roles?.female} />
          <Field label="Cargo outros" name="role_other" defaultValue={r.roles?.other} />
          <Field label="Cargo +18" name="role_age18" defaultValue={r.roles?.age18} />
          <Field label="Cargo +21" name="role_age21" defaultValue={r.roles?.age21} />
        </div>
        <TextArea label="Descrição" name="description" defaultValue={r.panel?.description} />
        <div>
          <SaveButton />
        </div>
      </form>

      <div className="panel-card">
        <h2 style={{ marginTop: 0 }}>Registrados ({registered.length})</h2>
        <table className="panel-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Dados</th>
              <th>Quando</th>
            </tr>
          </thead>
          <tbody>
            {registered.slice(0, 100).map(([userId, info]) => (
              <tr key={userId}>
                <td>
                  <code>{userId}</code>
                </td>
                <td>
                  <code style={{ fontSize: "0.75rem" }}>{JSON.stringify(info)}</code>
                </td>
                <td>{info?.at ? new Date(info.at).toLocaleString("pt-BR") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
