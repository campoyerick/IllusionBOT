import { Button } from "@heroui/react";
import { PageHeader, Field, SaveButton } from "@/components/ui";
import { getGuildData } from "@/lib/guild";
import { requireSession, isAdmin } from "@/lib/auth";
import { redirect } from "next/navigation";
import {
  toggleIgnoredChannelAction,
  setRankingLeaderAction,
  resetCallSeasonAction,
  resetInviteSeasonAction,
  setUserCallTimeAction,
} from "../actions";

function formatSeconds(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export default async function TopsPage() {
  const session = await requireSession();
  if (!session) redirect("/login");
  const admin = isAdmin(session);
  const data = await getGuildData();

  const ranking = Object.entries(data.users || {})
    .map(([userId, u]: [string, any]) => ({
      userId,
      total: Number(u?.total) || 0,
      messages: Number(u?.messages) || 0,
    }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 30);

  const inviteResetAt = Number(data.rankingResets?.invites?.at) || 0;
  const inviteTotals = new Map<string, { total: number; active: number }>();
  for (const ref of Object.values(data.invites?.referrals || {}) as any[]) {
    if (!ref?.inviterId) continue;
    if ((Number(ref.joinedAt) || 0) < inviteResetAt) continue;
    const cur = inviteTotals.get(ref.inviterId) || { total: 0, active: 0 };
    cur.total += 1;
    if (!Number.isFinite(ref.leftAt)) cur.active += 1;
    inviteTotals.set(ref.inviterId, cur);
  }
  const inviteRanking = [...inviteTotals.entries()]
    .map(([userId, s]) => ({ userId, ...s }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 20);

  const ignored = data.ignoredChannels || [];

  return (
    <div>
      <PageHeader title="Tops / Call" description="Rankings, canais ignorados, líderes e resets." />

      <div style={{ display: "grid", gap: "1rem" }}>
        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Ações admin</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <form action={resetCallSeasonAction}>
              <Button type="submit" variant="secondary" isDisabled={!admin}>
                Reset temporada call
              </Button>
            </form>
            <form action={resetInviteSeasonAction}>
              <Button type="submit" variant="secondary" isDisabled={!admin}>
                Reset temporada convites
              </Button>
            </form>
          </div>
          <form
            action={async (fd) => {
              "use server";
              await setRankingLeaderAction("call", String(fd.get("userId") || ""));
            }}
            style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, marginBottom: 8 }}
          >
            <Field label="Fixar Top 1 Call (userId, vazio remove)" name="userId" defaultValue={data.rankingLeaders?.call} />
            <div style={{ alignSelf: "end" }}>
              <Button type="submit" isDisabled={!admin}>
                Salvar
              </Button>
            </div>
          </form>
          <form
            action={async (fd) => {
              "use server";
              await setRankingLeaderAction("invites", String(fd.get("userId") || ""));
            }}
            style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}
          >
            <Field label="Fixar Top 1 Convites" name="userId" defaultValue={data.rankingLeaders?.invites} />
            <div style={{ alignSelf: "end" }}>
              <Button type="submit" isDisabled={!admin}>
                Salvar
              </Button>
            </div>
          </form>
        </div>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Editar tempo total</h2>
          <form action={setUserCallTimeAction} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8 }}>
            <Field label="User ID" name="userId" />
            <Field label="Total (segundos)" name="total" type="number" />
            <div style={{ alignSelf: "end" }}>
              <SaveButton label="Atualizar" />
            </div>
          </form>
        </div>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Canais ignorados</h2>
          <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
            {ignored.map((id: string) => (
              <li key={id} style={{ marginBottom: 6 }}>
                <code>{id}</code>{" "}
                <form
                  action={async () => {
                    "use server";
                    await toggleIgnoredChannelAction(id);
                  }}
                  style={{ display: "inline" }}
                >
                  <Button type="submit" size="sm" variant="danger">
                    Remover
                  </Button>
                </form>
              </li>
            ))}
          </ul>
          <form
            action={async (fd) => {
              "use server";
              const id = String(fd.get("channelId") || "").trim();
              if (id) await toggleIgnoredChannelAction(id);
            }}
            style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, marginTop: 12 }}
          >
            <Field label="Adicionar / toggle canal" name="channelId" />
            <div style={{ alignSelf: "end" }}>
              <Button type="submit">Toggle</Button>
            </div>
          </form>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
          <div className="panel-card">
            <h2 style={{ marginTop: 0 }}>Ranking call</h2>
            <table className="panel-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>User</th>
                  <th>Tempo</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((r, i) => (
                  <tr key={r.userId}>
                    <td>{i + 1}</td>
                    <td>
                      <code>{r.userId}</code>
                    </td>
                    <td>{formatSeconds(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel-card">
            <h2 style={{ marginTop: 0 }}>Ranking convites</h2>
            <table className="panel-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>User</th>
                  <th>Total</th>
                  <th>Ativos</th>
                </tr>
              </thead>
              <tbody>
                {inviteRanking.map((r, i) => (
                  <tr key={r.userId}>
                    <td>{i + 1}</td>
                    <td>
                      <code>{r.userId}</code>
                    </td>
                    <td>{r.total}</td>
                    <td>{r.active}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
