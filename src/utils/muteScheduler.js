'use strict';

const db = require('../database/db');

/**
 * Agenda a expiração de mutes temporários e remove o cargo quando vencer.
 * Mantém timers em memória; reconstrói a partir do banco no boot.
 */
const timers = new Map(); // `${guildId}:${userId}` -> Timeout

function key(guildId, userId) {
  return `${guildId}:${userId}`;
}

async function unmuteNow(client, guildId, userId, reason = 'Tempo de mute expirado') {
  db.removeMute(guildId, userId);
  timers.delete(key(guildId, userId));
  try {
    const guild = await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) return;
    const roleId = db.getMutedRoleId(guildId);
    if (!roleId) return;
    const member = await guild.members.fetch(userId).catch(() => null);
    if (member && member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, reason).catch(() => {});
    }
  } catch {
    /* silencioso */
  }
}

function schedule(client, guildId, userId, expiresAt) {
  const k = key(guildId, userId);
  if (timers.has(k)) clearTimeout(timers.get(k));

  const delay = expiresAt - Date.now();
  if (delay <= 0) {
    unmuteNow(client, guildId, userId);
    return;
  }
  // setTimeout tem limite de ~24.8 dias; reagenda em fatias se necessário
  const MAX = 2_000_000_000;
  const t = setTimeout(() => {
    if (Date.now() >= expiresAt) {
      unmuteNow(client, guildId, userId);
    } else {
      schedule(client, guildId, userId, expiresAt);
    }
  }, Math.min(delay, MAX));
  timers.set(k, t);
}

function cancel(guildId, userId) {
  const k = key(guildId, userId);
  if (timers.has(k)) {
    clearTimeout(timers.get(k));
    timers.delete(k);
  }
}

/** Reagenda tudo no boot. */
function restoreAll(client) {
  let n = 0;
  for (const { guildId, userId, expiresAt } of db.getAllTempMutes()) {
    schedule(client, guildId, userId, expiresAt);
    n++;
  }
  return n;
}

module.exports = { schedule, cancel, restoreAll, unmuteNow };
