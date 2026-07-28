import { Button } from "@heroui/react";
import { PageHeader, Field, TextArea, SaveButton } from "@/components/ui";
import { getGuildData } from "@/lib/guild";
import {
  saveTicketSettingsAction,
  saveAppTicketAction,
  closeOpenTicketAction,
} from "../actions";

function OpenList({
  kind,
  open,
}: {
  kind: "ticket" | "migracao" | "sejaStaff";
  open: Record<string, any>;
}) {
  const entries = Object.entries(open || {});
  if (!entries.length) return <p className="panel-muted">Nenhum aberto.</p>;
  return (
    <table className="panel-table">
      <thead>
        <tr>
          <th>Canal</th>
          <th>User</th>
          <th>Claim</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {entries.map(([channelId, data]) => (
          <tr key={channelId}>
            <td>
              <code>{channelId}</code>
            </td>
            <td>
              <code>{data.userId}</code>
            </td>
            <td>
              <code>{data.claimedBy || "—"}</code>
            </td>
            <td>
              <form
                action={async () => {
                  "use server";
                  await closeOpenTicketAction(channelId, kind);
                }}
              >
                <Button type="submit" size="sm" variant="danger">
                  Remover do store
                </Button>
              </form>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function TicketsPage() {
  const data = await getGuildData();
  const t = data.ticket || {};
  const mg = data.migracao || {};
  const ss = data.sejaStaff || {};

  return (
    <div>
      <PageHeader title="Tickets" description="Suporte, Migração e Seja Staff." />

      <div style={{ display: "grid", gap: "1rem" }}>
        <form action={saveTicketSettingsAction} className="panel-card" style={{ display: "grid", gap: 12 }}>
          <h2 style={{ margin: 0 }}>Suporte</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Canal do painel" name="panelChannelId" defaultValue={t.panelChannelId} />
            <Field label="Categoria" name="categoryId" defaultValue={t.categoryId} />
            <Field label="Canal de logs" name="logChannelId" defaultValue={t.logChannelId} />
            <Field label="Cargo staff" name="staffRoleId" defaultValue={t.staffRoleId} />
            <Field label="Título" name="title" defaultValue={t.panel?.title} />
            <Field label="Placeholder" name="placeholder" defaultValue={t.panel?.placeholder} />
          </div>
          <TextArea label="Descrição" name="description" defaultValue={t.panel?.description} rows={5} />
          <div>
            <SaveButton />
          </div>
          <h3 style={{ marginBottom: 0 }}>Abertos ({Object.keys(t.open || {}).length})</h3>
          <OpenList kind="ticket" open={t.open || {}} />
        </form>

        <form
          action={async (fd) => {
            "use server";
            await saveAppTicketAction("migracao", fd);
          }}
          className="panel-card"
          style={{ display: "grid", gap: 12 }}
        >
          <h2 style={{ margin: 0 }}>Migração</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Canal do painel" name="panelChannelId" defaultValue={mg.panelChannelId} />
            <Field label="Categoria" name="categoryId" defaultValue={mg.categoryId} />
            <Field label="Canal de logs" name="logChannelId" defaultValue={mg.logChannelId} />
            <Field label="Cargo staff" name="staffRoleId" defaultValue={mg.staffRoleId} />
            <Field label="Título" name="title" defaultValue={mg.panel?.title} />
          </div>
          <TextArea label="Descrição" name="description" defaultValue={mg.panel?.description} />
          <div>
            <SaveButton />
          </div>
          <OpenList kind="migracao" open={mg.open || {}} />
        </form>

        <form
          action={async (fd) => {
            "use server";
            await saveAppTicketAction("sejaStaff", fd);
          }}
          className="panel-card"
          style={{ display: "grid", gap: 12 }}
        >
          <h2 style={{ margin: 0 }}>Seja Staff</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Canal do painel" name="panelChannelId" defaultValue={ss.panelChannelId} />
            <Field label="Categoria" name="categoryId" defaultValue={ss.categoryId} />
            <Field label="Canal de logs" name="logChannelId" defaultValue={ss.logChannelId} />
            <Field label="Cargo staff" name="staffRoleId" defaultValue={ss.staffRoleId} />
            <Field label="Título" name="title" defaultValue={ss.panel?.title} />
          </div>
          <TextArea label="Descrição" name="description" defaultValue={ss.panel?.description} />
          <div>
            <SaveButton />
          </div>
          <OpenList kind="sejaStaff" open={ss.open || {}} />
        </form>
      </div>
    </div>
  );
}
