import { PageHeader, Field, SaveButton } from "@/components/ui";
import { getGuildData } from "@/lib/guild";
import { requireSession, isAdmin } from "@/lib/auth";
import { saveConfigAction } from "../actions";
import { redirect } from "next/navigation";

export default async function ConfigPage() {
  const session = await requireSession();
  if (!session) redirect("/login");
  const data = await getGuildData();
  const s = data.panelSettings || {};
  const admin = isAdmin(session);

  return (
    <div>
      <PageHeader
        title="Configuração"
        description="Cargos, canais, brand e flags de comandos (somente admin salva)."
      />
      <form action={saveConfigAction} className="panel-card" style={{ display: "grid", gap: "0.9rem" }}>
        <fieldset disabled={!admin} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "0.9rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.9rem" }}>
            <Field label="Prefixo" name="prefix" defaultValue={s.prefix ?? "!"} />
            <Field label="Nome da brand" name="brandName" defaultValue={s.brandName ?? "Illusion Community"} />
            <Field label="Canal de comandos" name="commandsChannelId" defaultValue={s.commandsChannelId} />
            <Field label="Cargo bypass comandos" name="commandsBypassRoleId" defaultValue={s.commandsBypassRoleId} />
            <Field label="Cargo Mod" name="staffModRoleId" defaultValue={s.staffModRoleId} />
            <Field label="Cargo Admin" name="staffAdminRoleId" defaultValue={s.staffAdminRoleId} />
            <Field label="Cargo Registrador" name="registrarRoleId" defaultValue={s.registrarRoleId} />
            <Field label="VIP Ouro" name="vipOuroRoleId" defaultValue={s.vipOuroRoleId} />
            <Field label="VIP Prata" name="vipPrataRoleId" defaultValue={s.vipPrataRoleId} />
            <Field label="VIP Bronze" name="vipBronzeRoleId" defaultValue={s.vipBronzeRoleId} />
            <Field label="Cor brand (#hex)" name="brandColorHex" defaultValue={s.brandColorHex ?? "#2B7FFF"} />
            <Field label="URL ícone brand" name="brandIcon" defaultValue={s.brandIcon} />
          </div>
          <Field label="COMMANDS_ENABLED" name="commandsEnabled" defaultValue={s.commandsEnabled ?? "*"} />
          <Field label="COMMANDS_DISABLED" name="commandsDisabled" defaultValue={s.commandsDisabled ?? ""} />
          {!admin ? (
            <p className="panel-muted">Somente administradores podem alterar esta página.</p>
          ) : (
            <div>
              <SaveButton />
            </div>
          )}
        </fieldset>
      </form>
    </div>
  );
}
