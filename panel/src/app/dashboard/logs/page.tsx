import { PageHeader, Field, SaveButton } from "@/components/ui";
import { getGuildData, listAuditLogs } from "@/lib/guild";
import { updateGuildData } from "@/lib/guild";
import { requireSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";

async function saveLogChannelsAction(formData: FormData) {
  "use server";
  const session = await requireSession();
  if (!session) throw new Error("Não autenticado");
  await updateGuildData(
    (data) => {
      if (!data.ticket) data.ticket = {};
      if (!data.migracao) data.migracao = {};
      if (!data.sejaStaff) data.sejaStaff = {};
      if (!data.registration) data.registration = {};
      if (!data.instagram) data.instagram = { verify: {} };
      if (!data.instagram.verify) data.instagram.verify = {};
      data.ticket.logChannelId = String(formData.get("ticketLog") || "") || null;
      data.migracao.logChannelId = String(formData.get("migracaoLog") || "") || null;
      data.sejaStaff.logChannelId = String(formData.get("sejaStaffLog") || "") || null;
      data.registration.logChannelId = String(formData.get("registroLog") || "") || null;
      data.instagram.verify.logChannelId = String(formData.get("igVerifyLog") || "") || null;
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update_log_channels",
      entity: "logs",
    },
  );
  revalidatePath("/dashboard/logs");
}

export default async function LogsPage() {
  const data = await getGuildData();
  const logs = await listAuditLogs(100);

  return (
    <div>
      <PageHeader
        title="Logs"
        description="Canais de log por sistema e auditoria do painel."
      />

      <form action={saveLogChannelsAction} className="panel-card" style={{ display: "grid", gap: 12, marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Canais de log (Discord)</h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Tickets" name="ticketLog" defaultValue={data.ticket?.logChannelId} />
          <Field label="Migração" name="migracaoLog" defaultValue={data.migracao?.logChannelId} />
          <Field label="Seja Staff" name="sejaStaffLog" defaultValue={data.sejaStaff?.logChannelId} />
          <Field label="Registro" name="registroLog" defaultValue={data.registration?.logChannelId} />
          <Field label="IG Verify" name="igVerifyLog" defaultValue={data.instagram?.verify?.logChannelId} />
        </div>
        <div>
          <SaveButton />
        </div>
      </form>

      <div className="panel-card">
        <h2 style={{ marginTop: 0 }}>Auditoria do painel</h2>
        <table className="panel-table">
          <thead>
            <tr>
              <th>Quando</th>
              <th>Actor</th>
              <th>Entity</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id}>
                <td>{new Date(log.createdAt).toLocaleString("pt-BR")}</td>
                <td>
                  <code>{log.actorId}</code>
                </td>
                <td>{log.entity}</td>
                <td>{log.action}</td>
              </tr>
            ))}
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="panel-muted">
                  Sem eventos.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
