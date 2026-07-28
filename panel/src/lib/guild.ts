import { prisma } from "./prisma";

export const DEFAULT_GUILD_ID = process.env.DISCORD_GUILD_ID || "";

export type GuildData = Record<string, any>;

export async function getGuildRow(guildId = DEFAULT_GUILD_ID) {
  if (!guildId) throw new Error("DISCORD_GUILD_ID não configurado");
  let row = await prisma.guildStore.findUnique({ where: { guildId } });
  if (!row) {
    row = await prisma.guildStore.create({
      data: { guildId, data: {}, version: 1 },
    });
  }
  return row;
}

export async function getGuildData(guildId = DEFAULT_GUILD_ID): Promise<GuildData> {
  const row = await getGuildRow(guildId);
  return (row.data as GuildData) || {};
}

export async function updateGuildData(
  mutator: (data: GuildData) => GuildData | void,
  opts: { guildId?: string; actorId: string; action: string; entity: string } ,
) {
  const guildId = opts.guildId || DEFAULT_GUILD_ID;
  const row = await getGuildRow(guildId);
  const data = structuredClone(row.data || {}) as GuildData;
  const maybe = mutator(data);
  const next = (maybe || data) as GuildData;

  const updated = await prisma.guildStore.update({
    where: { guildId },
    data: { data: next, version: { increment: 1 } },
  });

  await prisma.auditLog.create({
    data: {
      guildId,
      actorId: opts.actorId,
      action: opts.action,
      entity: opts.entity,
      before: { entity: opts.entity },
      after: { entity: opts.entity, version: updated.version },
    },
  });

  return updated.data as GuildData;
}

export async function listAuditLogs(limit = 50, guildId = DEFAULT_GUILD_ID) {
  return prisma.auditLog.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

export async function getIgProfiles() {
  return prisma.igProfile.findMany({ orderBy: { handle: "asc" } });
}

export async function upsertIgProfile(userId: string, handle: string, actorId: string) {
  const before = await prisma.igProfile.findUnique({ where: { userId } });
  const row = await prisma.igProfile.upsert({
    where: { userId },
    create: { userId, handle },
    update: { handle },
  });
  await prisma.auditLog.create({
    data: {
      guildId: DEFAULT_GUILD_ID || null,
      actorId,
      action: "upsert",
      entity: "ig_profile",
      before: before || undefined,
      after: row,
    },
  });
  return row;
}
