'use strict';

const { PermissionFlagsBits } = require('discord.js');
const db = require('../database/db');

const snapshots = new Map();
const queues = new Map();
const RECENT_DELETE_MS = 15_000;

function inviteState(invite) {
  return {
    code: invite.code,
    uses: Math.max(0, Number(invite.uses) || 0),
    maxUses: Math.max(0, Number(invite.maxUses) || 0),
    inviterId: invite.inviter?.id || null,
    channelId: invite.channelId || invite.channel?.id || null,
    createdTimestamp: Number(invite.createdTimestamp) || Date.now(),
    deletedAt: null,
  };
}

function collectionSnapshot(invites) {
  return new Map([...invites.values()].map((invite) => [invite.code, inviteState(invite)]));
}

/** Identifica o link cujo contador aumentou desde a última fotografia. */
function detectUsedInvite(previous, current, now = Date.now()) {
  if (!(previous instanceof Map) || !(current instanceof Map)) return null;
  const candidates = [];

  for (const [code, invite] of current) {
    const before = previous.get(code);
    if (!before) continue;
    const delta = invite.uses - before.uses;
    if (delta > 0) candidates.push({ ...invite, delta });
  }

  // Convites com uso limitado desaparecem quando o último uso é consumido.
  for (const [code, before] of previous) {
    if (current.has(code) || before.maxUses <= 0 || before.uses >= before.maxUses) continue;
    const wasJustDeleted = Number.isFinite(before.deletedAt)
      ? now - before.deletedAt <= RECENT_DELETE_MS
      : before.uses + 1 === before.maxUses;
    if (wasJustDeleted) {
      candidates.push({ ...before, code, uses: before.maxUses, delta: before.maxUses - before.uses });
    }
  }

  candidates.sort((a, b) => b.delta - a.delta || a.code.localeCompare(b.code));
  return candidates[0] || null;
}

function enqueue(guildId, operation) {
  const previous = queues.get(guildId) || Promise.resolve();
  const current = previous.catch(() => {}).then(operation);
  queues.set(guildId, current);
  current.finally(() => {
    if (queues.get(guildId) === current) queues.delete(guildId);
  }).catch(() => {});
  return current;
}

async function refreshGuild(guild) {
  const invites = await guild.invites.fetch();
  const current = collectionSnapshot(invites);
  snapshots.set(guild.id, current);
  return current;
}

async function hydrateGuild(guild) {
  try {
    const current = await refreshGuild(guild);
    return current.size;
  } catch (error) {
    console.warn(`[convites:${guild.id}] Não foi possível carregar os convites: ${error.message}`);
    return null;
  }
}

async function hydrateAll(client) {
  const results = await Promise.all(
    [...client.guilds.cache.values()].map((guild) => hydrateGuild(guild)),
  );
  return results.filter(Number.isFinite).reduce((sum, count) => sum + count, 0);
}

function handleInviteCreate(invite) {
  const snapshot = snapshots.get(invite.guild?.id);
  if (snapshot) snapshot.set(invite.code, inviteState(invite));
}

function handleInviteDelete(invite) {
  const snapshot = snapshots.get(invite.guild?.id);
  if (!snapshot) return;
  const saved = snapshot.get(invite.code) || inviteState(invite);
  saved.deletedAt = Date.now();
  snapshot.set(invite.code, saved);
}

async function handleMemberAdd(member) {
  return enqueue(member.guild.id, async () => {
    const previous = snapshots.get(member.guild.id);
    let current;
    try {
      current = collectionSnapshot(await member.guild.invites.fetch());
      snapshots.set(member.guild.id, current);
    } catch (error) {
      console.warn(`[convites:${member.guild.id}] Entrada sem atribuição: ${error.message}`);
      return null;
    }

    if (!previous) return null;
    const used = detectUsedInvite(previous, current);
    if (!used) return null;

    const inviterId = db.findPersonalInviteOwner(member.guild.id, used.code) || used.inviterId;
    if (!inviterId || inviterId === member.id || inviterId === member.guild.client.user.id) return null;

    return {
      code: used.code,
      inviterId,
      ...db.recordInviteJoin(member.guild.id, member.id, inviterId, used.code, Date.now()),
    };
  });
}

function handleMemberRemove(member) {
  return db.recordInviteLeave(member.guild.id, member.id, Date.now());
}

function canCreateInvite(channel, me) {
  if (!channel || typeof channel.createInvite !== 'function' || !me) return false;
  const permissions = channel.permissionsFor(me);
  return Boolean(permissions?.has([
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.CreateInstantInvite,
  ]));
}

function findInviteChannel(guild, preferredChannel) {
  const me = guild.members.me;
  const candidates = [preferredChannel, guild.systemChannel, ...guild.channels.cache.values()];
  const seen = new Set();
  return candidates.find((channel) => {
    if (!channel || seen.has(channel.id)) return false;
    seen.add(channel.id);
    return canCreateInvite(channel, me);
  }) || null;
}

async function getOrCreatePersonalInvite(guild, user, preferredChannel) {
  return enqueue(guild.id, async () => {
    const saved = db.getPersonalInvite(guild.id, user.id);
    if (saved) {
      const existing = await guild.invites.fetch({
        code: saved.code,
        cache: true,
        force: true,
      }).catch(() => null);
      if (existing) {
        handleInviteCreate(existing);
        return { created: false, invite: saved };
      }
      db.removePersonalInviteByCode(guild.id, saved.code);
    }

    const channel = findInviteChannel(guild, preferredChannel);
    if (!channel) {
      const error = new Error('Não encontrei um canal onde o bot possa criar convites.');
      error.code = 'INVITE_CHANNEL_UNAVAILABLE';
      throw error;
    }

    const created = await channel.createInvite({
      maxAge: 0,
      maxUses: 0,
      unique: true,
      reason: `Convite personalizado de ${user.tag} (${user.id})`,
    });
    const invite = db.setPersonalInvite(guild.id, user.id, {
      code: created.code,
      url: created.url,
      channelId: channel.id,
      createdAt: created.createdTimestamp,
    });
    handleInviteCreate(created);
    return { created: true, invite };
  });
}

module.exports = {
  detectUsedInvite,
  findInviteChannel,
  getOrCreatePersonalInvite,
  handleInviteCreate,
  handleInviteDelete,
  handleMemberAdd,
  handleMemberRemove,
  hydrateAll,
  hydrateGuild,
  refreshGuild,
};
