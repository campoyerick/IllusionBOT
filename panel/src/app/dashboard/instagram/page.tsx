import { Button } from "@heroui/react";
import { PageHeader, Field, SaveButton } from "@/components/ui";
import { getGuildData, getIgProfiles } from "@/lib/guild";
import { saveInstagramAction, saveIgProfileAction, closeIgVerifyAction } from "../actions";

export default async function InstagramPage() {
  const data = await getGuildData();
  const ig = data.instagram || {};
  const v = ig.verify || {};
  const posts = Object.entries(ig.posts || {}) as [string, any][];
  const openVerify = Object.entries(v.open || {}) as [string, any][];
  const profiles = await getIgProfiles();

  return (
    <div>
      <PageHeader title="Instagram" description="Feed, perfis e verificação facial." />

      <div style={{ display: "grid", gap: "1rem" }}>
        <form action={saveInstagramAction} className="panel-card" style={{ display: "grid", gap: 12 }}>
          <h2 style={{ margin: 0 }}>Canais & emojis</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Canal Boy" name="boyChannelId" defaultValue={ig.boyChannelId} />
            <Field label="Canal Girl" name="girlChannelId" defaultValue={ig.girlChannelId} />
            <Field label="Emoji like" name="emojiLike" defaultValue={ig.emojis?.like} />
            <Field label="Emoji comment" name="emojiComment" defaultValue={ig.emojis?.comment} />
            <Field label="Emoji link" name="emojiLink" defaultValue={ig.emojis?.link} />
          </div>
          <h2 style={{ margin: "0.5rem 0 0" }}>Verificação</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Canal painel verify" name="verifyPanelChannelId" defaultValue={v.panelChannelId} />
            <Field label="Categoria verify" name="verifyCategoryId" defaultValue={v.categoryId} />
            <Field label="Log verify" name="verifyLogChannelId" defaultValue={v.logChannelId} />
            <Field label="Cargo verificado" name="verifiedRoleId" defaultValue={v.verifiedRoleId} />
            <Field label="Cargo verificador" name="verifierRoleId" defaultValue={v.verifierRoleId} />
          </div>
          <div>
            <SaveButton />
          </div>
        </form>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Fila de verificação ({openVerify.length})</h2>
          <table className="panel-table">
            <thead>
              <tr>
                <th>Canal</th>
                <th>User</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {openVerify.map(([channelId, info]) => (
                <tr key={channelId}>
                  <td>
                    <code>{channelId}</code>
                  </td>
                  <td>
                    <code>{info.userId}</code>
                  </td>
                  <td>
                    <form
                      action={async () => {
                        "use server";
                        await closeIgVerifyAction(channelId);
                      }}
                    >
                      <Button type="submit" size="sm" variant="danger">
                        Fechar no store
                      </Button>
                    </form>
                  </td>
                </tr>
              ))}
              {openVerify.length === 0 ? (
                <tr>
                  <td colSpan={3} className="panel-muted">
                    Fila vazia.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Perfis IG</h2>
          <form action={saveIgProfileAction} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, marginBottom: 12 }}>
            <Field label="User ID" name="userId" />
            <Field label="Handle" name="handle" placeholder="@user" />
            <div style={{ alignSelf: "end" }}>
              <SaveButton label="Salvar perfil" />
            </div>
          </form>
          <table className="panel-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Handle</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => (
                <tr key={p.userId}>
                  <td>
                    <code>{p.userId}</code>
                  </td>
                  <td>{p.handle}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="panel-card">
          <h2 style={{ marginTop: 0 }}>Posts recentes ({posts.length})</h2>
          <table className="panel-table">
            <thead>
              <tr>
                <th>Message</th>
                <th>Author</th>
                <th>Kind</th>
                <th>Likes</th>
              </tr>
            </thead>
            <tbody>
              {posts.slice(-40).reverse().map(([messageId, post]) => (
                <tr key={messageId}>
                  <td>
                    <code>{messageId}</code>
                  </td>
                  <td>
                    <code>{post.authorId}</code>
                  </td>
                  <td>{post.kind || "—"}</td>
                  <td>{Array.isArray(post.likes) ? post.likes.length : Object.keys(post.likes || {}).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
