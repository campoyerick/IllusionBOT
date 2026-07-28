import { Button } from "@heroui/react";
import { PageHeader, Field, SaveButton } from "@/components/ui";
import { getGuildData } from "@/lib/guild";
import { saveTellonymAction, resolveTellonymApprovalAction } from "../actions";

export default async function TellonymPage() {
  const data = await getGuildData();
  const t = data.tellonym || {};
  const approvals = Object.entries(t.approvals || {}) as [string, any][];
  const pending = approvals.filter(([, a]) => a?.status === "pending");
  const posts = Object.entries(t.posts || {}) as [string, any][];

  return (
    <div>
      <PageHeader title="Tellonym" description="Canal, aprovações e posts." />

      <form action={saveTellonymAction} className="panel-card" style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 12, marginBottom: 16 }}>
        <Field label="Canal Tellonym" name="channelId" defaultValue={t.channelId} />
        <div style={{ alignSelf: "end" }}>
          <SaveButton />
        </div>
      </form>

      <div className="panel-card" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>Aprovações pendentes ({pending.length})</h2>
        <table className="panel-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>De → Para</th>
              <th>Texto</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {pending.map(([id, a]) => (
              <tr key={id}>
                <td>
                  <code>{id}</code>
                </td>
                <td>
                  <code>{a.senderId}</code> → <code>{a.targetId}</code>
                  {a.anonymous ? " (anon)" : ""}
                </td>
                <td style={{ maxWidth: 280 }}>{a.text}</td>
                <td style={{ display: "flex", gap: 6 }}>
                  <form
                    action={async () => {
                      "use server";
                      await resolveTellonymApprovalAction(id, "approved");
                    }}
                  >
                    <Button type="submit" size="sm" variant="primary">
                      Aprovar
                    </Button>
                  </form>
                  <form
                    action={async () => {
                      "use server";
                      await resolveTellonymApprovalAction(id, "rejected");
                    }}
                  >
                    <Button type="submit" size="sm" variant="danger">
                      Negar
                    </Button>
                  </form>
                </td>
              </tr>
            ))}
            {pending.length === 0 ? (
              <tr>
                <td colSpan={4} className="panel-muted">
                  Nada pendente.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="panel-card">
        <h2 style={{ marginTop: 0 }}>Posts ({posts.length})</h2>
        <table className="panel-table">
          <thead>
            <tr>
              <th>Message</th>
              <th>Target</th>
              <th>Resposta</th>
              <th>Comments</th>
            </tr>
          </thead>
          <tbody>
            {posts.slice(-40).reverse().map(([messageId, p]) => (
              <tr key={messageId}>
                <td>
                  <code>{messageId}</code>
                </td>
                <td>
                  <code>{p.targetId}</code>
                </td>
                <td>{p.answer?.text || "—"}</td>
                <td>{(p.comments || []).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
