"use server";

import { revalidatePath } from "next/cache";
import { requireSession, isAdmin } from "@/lib/auth";
import { getGuildData, updateGuildData, upsertIgProfile } from "@/lib/guild";

async function actor() {
  const session = await requireSession();
  if (!session) throw new Error("Não autenticado");
  return session;
}

export async function saveConfigAction(formData: FormData) {
  const session = await actor();
  if (!isAdmin(session)) throw new Error("Apenas admin");

  await updateGuildData(
    (data) => {
      data.panelSettings = {
        ...(data.panelSettings || {}),
        prefix: String(formData.get("prefix") || "!"),
        commandsChannelId: String(formData.get("commandsChannelId") || ""),
        commandsBypassRoleId: String(formData.get("commandsBypassRoleId") || ""),
        staffModRoleId: String(formData.get("staffModRoleId") || ""),
        staffAdminRoleId: String(formData.get("staffAdminRoleId") || ""),
        registrarRoleId: String(formData.get("registrarRoleId") || ""),
        vipOuroRoleId: String(formData.get("vipOuroRoleId") || ""),
        vipPrataRoleId: String(formData.get("vipPrataRoleId") || ""),
        vipBronzeRoleId: String(formData.get("vipBronzeRoleId") || ""),
        brandName: String(formData.get("brandName") || "Illusion Community"),
        brandColorHex: String(formData.get("brandColorHex") || "#2B7FFF"),
        brandIcon: String(formData.get("brandIcon") || "") || null,
        commandsEnabled: String(formData.get("commandsEnabled") || "*"),
        commandsDisabled: String(formData.get("commandsDisabled") || ""),
      };
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update",
      entity: "config",
    },
  );
  revalidatePath("/dashboard/config");
}

export async function saveTicketSettingsAction(formData: FormData) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (!data.ticket) data.ticket = { open: {}, counter: 0, panel: {} };
      data.ticket.panelChannelId = String(formData.get("panelChannelId") || "") || null;
      data.ticket.categoryId = String(formData.get("categoryId") || "") || null;
      data.ticket.logChannelId = String(formData.get("logChannelId") || "") || null;
      data.ticket.staffRoleId = String(formData.get("staffRoleId") || "") || null;
      data.ticket.panel = {
        ...(data.ticket.panel || {}),
        title: String(formData.get("title") || "Suporte"),
        description: String(formData.get("description") || ""),
        placeholder: String(formData.get("placeholder") || ""),
      };
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update",
      entity: "ticket",
    },
  );
  revalidatePath("/dashboard/tickets");
}

export async function saveAppTicketAction(kind: "migracao" | "sejaStaff", formData: FormData) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (!data[kind]) data[kind] = { open: {}, counter: 0, panel: {} };
      data[kind].panelChannelId = String(formData.get("panelChannelId") || "") || null;
      data[kind].categoryId = String(formData.get("categoryId") || "") || null;
      data[kind].logChannelId = String(formData.get("logChannelId") || "") || null;
      data[kind].staffRoleId = String(formData.get("staffRoleId") || "") || null;
      data[kind].panel = {
        ...(data[kind].panel || {}),
        title: String(formData.get("title") || ""),
        description: String(formData.get("description") || ""),
      };
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update",
      entity: kind,
    },
  );
  revalidatePath("/dashboard/tickets");
}

export async function closeOpenTicketAction(channelId: string, kind: "ticket" | "migracao" | "sejaStaff") {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (data[kind]?.open?.[channelId]) delete data[kind].open[channelId];
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "close",
      entity: kind,
    },
  );
  revalidatePath("/dashboard/tickets");
}

export async function saveModSettingsAction(formData: FormData) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (!data.mod) data.mod = {};
      data.mod.mutedRoleId = String(formData.get("mutedRoleId") || "") || null;
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update",
      entity: "moderation",
    },
  );
  revalidatePath("/dashboard/moderacao");
}

export async function removeMuteAction(userId: string) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (data.mutes?.[userId]) delete data.mutes[userId];
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "unmute",
      entity: "moderation",
    },
  );
  revalidatePath("/dashboard/moderacao");
}

export async function removeWarningAction(userId: string, index: number) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      const list = data.warnings?.[userId];
      if (!Array.isArray(list)) return;
      list.splice(index, 1);
      if (list.length === 0) delete data.warnings[userId];
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "remove_warn",
      entity: "moderation",
    },
  );
  revalidatePath("/dashboard/moderacao");
}

export async function saveRegistrationAction(formData: FormData) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (!data.registration) data.registration = { roles: {}, panel: {}, registered: {} };
      data.registration.channelId = String(formData.get("channelId") || "") || null;
      data.registration.logChannelId = String(formData.get("logChannelId") || "") || null;
      data.registration.panel = {
        ...(data.registration.panel || {}),
        title: String(formData.get("title") || ""),
        description: String(formData.get("description") || ""),
      };
      const roleKeys = ["male", "female", "other", "age18", "age21"];
      if (!data.registration.roles) data.registration.roles = {};
      for (const key of roleKeys) {
        const v = String(formData.get(`role_${key}`) || "");
        data.registration.roles[key] = v || null;
      }
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update",
      entity: "registration",
    },
  );
  revalidatePath("/dashboard/registro");
}

export async function saveInstagramAction(formData: FormData) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (!data.instagram) data.instagram = { emojis: {}, webhooks: {}, posts: {}, verify: {} };
      data.instagram.boyChannelId = String(formData.get("boyChannelId") || "") || null;
      data.instagram.girlChannelId = String(formData.get("girlChannelId") || "") || null;
      data.instagram.emojis = {
        like: String(formData.get("emojiLike") || ""),
        comment: String(formData.get("emojiComment") || ""),
        link: String(formData.get("emojiLink") || ""),
      };
      if (!data.instagram.verify) data.instagram.verify = { open: {}, panel: {}, counter: 0 };
      data.instagram.verify.panelChannelId = String(formData.get("verifyPanelChannelId") || "") || null;
      data.instagram.verify.categoryId = String(formData.get("verifyCategoryId") || "") || null;
      data.instagram.verify.logChannelId = String(formData.get("verifyLogChannelId") || "") || null;
      data.instagram.verify.verifiedRoleId = String(formData.get("verifiedRoleId") || "") || null;
      data.instagram.verify.verifierRoleId = String(formData.get("verifierRoleId") || "") || null;
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update",
      entity: "instagram",
    },
  );
  revalidatePath("/dashboard/instagram");
}

export async function saveIgProfileAction(formData: FormData) {
  const session = await actor();
  const userId = String(formData.get("userId") || "").trim();
  const handle = String(formData.get("handle") || "").trim();
  if (!userId || !handle) return;
  await upsertIgProfile(userId, handle, session.user.discordId || session.user.id);
  revalidatePath("/dashboard/instagram");
}

export async function closeIgVerifyAction(channelId: string) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (data.instagram?.verify?.open?.[channelId]) delete data.instagram.verify.open[channelId];
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "close",
      entity: "ig_verify",
    },
  );
  revalidatePath("/dashboard/instagram");
}

export async function saveTellonymAction(formData: FormData) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (!data.tellonym) data.tellonym = { posts: {}, approvals: {} };
      data.tellonym.channelId = String(formData.get("channelId") || "") || null;
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "update",
      entity: "tellonym",
    },
  );
  revalidatePath("/dashboard/tellonym");
}

export async function resolveTellonymApprovalAction(id: string, status: "approved" | "rejected") {
  const session = await actor();
  await updateGuildData(
    (data) => {
      const a = data.tellonym?.approvals?.[id];
      if (!a || a.status !== "pending") return;
      a.status = status;
      a.resolvedBy = session.user.discordId || session.user.id;
      a.resolvedAt = Date.now();
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: status,
      entity: "tellonym_approval",
    },
  );
  revalidatePath("/dashboard/tellonym");
}

export async function toggleIgnoredChannelAction(channelId: string) {
  const session = await actor();
  await updateGuildData(
    (data) => {
      if (!Array.isArray(data.ignoredChannels)) data.ignoredChannels = [];
      const idx = data.ignoredChannels.indexOf(channelId);
      if (idx === -1) data.ignoredChannels.push(channelId);
      else data.ignoredChannels.splice(idx, 1);
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "toggle_ignored_channel",
      entity: "tops",
    },
  );
  revalidatePath("/dashboard/tops");
}

export async function setRankingLeaderAction(type: "call" | "invites", userId: string) {
  const session = await actor();
  if (!isAdmin(session)) throw new Error("Apenas admin");
  await updateGuildData(
    (data) => {
      if (!data.rankingLeaders) data.rankingLeaders = {};
      if (!userId) delete data.rankingLeaders[type];
      else data.rankingLeaders[type] = userId;
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "set_leader",
      entity: "tops",
    },
  );
  revalidatePath("/dashboard/tops");
}

export async function resetCallSeasonAction() {
  const session = await actor();
  if (!isAdmin(session)) throw new Error("Apenas admin");
  await updateGuildData(
    (data) => {
      const baselines: Record<string, { week: number; total: number }> = {};
      for (const [userId, u] of Object.entries(data.users || {})) {
        const user = u as { total?: number; weeks?: Record<string, number> };
        const weeks = user.weeks || {};
        const weekKeys = Object.keys(weeks).sort();
        const lastWeek = weekKeys[weekKeys.length - 1];
        baselines[userId] = {
          week: lastWeek ? Number(weeks[lastWeek]) || 0 : 0,
          total: Number(user.total) || 0,
        };
      }
      if (!data.rankingResets) data.rankingResets = {};
      data.rankingResets.call = {
        at: Date.now(),
        weekKey: new Date().toISOString().slice(0, 10),
        baselines,
      };
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "reset_call",
      entity: "tops",
    },
  );
  revalidatePath("/dashboard/tops");
}

export async function resetInviteSeasonAction() {
  const session = await actor();
  if (!isAdmin(session)) throw new Error("Apenas admin");
  await updateGuildData(
    (data) => {
      if (!data.rankingResets) data.rankingResets = {};
      data.rankingResets.invites = { at: Date.now() };
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "reset_invites",
      entity: "tops",
    },
  );
  revalidatePath("/dashboard/tops");
}

export async function setUserCallTimeAction(formData: FormData) {
  const session = await actor();
  if (!isAdmin(session)) throw new Error("Apenas admin");
  const userId = String(formData.get("userId") || "").trim();
  const total = Math.max(0, Number(formData.get("total")) || 0);
  if (!userId) return;
  await updateGuildData(
    (data) => {
      if (!data.users) data.users = {};
      if (!data.users[userId]) data.users[userId] = { weeks: {}, total: 0, messages: 0 };
      data.users[userId].total = total;
    },
    {
      actorId: session.user.discordId || session.user.id,
      action: "set_call_time",
      entity: "tops",
    },
  );
  revalidatePath("/dashboard/tops");
}

export async function getDashboardData() {
  return getGuildData();
}
