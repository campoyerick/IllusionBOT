'use strict';

const db = require('../database/db');
const { getWeekKey } = require('./time');

/**
 * Sessões de voz ativas em memória.
 * key: `${guildId}:${userId}` -> { startedAt: number(ms) }
 */
const active = new Map();

function key(guildId, userId) {
  return `${guildId}:${userId}`;
}

function start(guildId, userId, startedAt = Date.now()) {
  active.set(key(guildId, userId), { startedAt });
}

function isActive(guildId, userId) {
  return active.has(key(guildId, userId));
}

/** Encerra a sessão, salva no banco e retorna os segundos contabilizados. */
function end(guildId, userId, endedAt = Date.now()) {
  const k = key(guildId, userId);
  const s = active.get(k);
  if (!s) return 0;
  active.delete(k);
  const seconds = Math.floor((endedAt - s.startedAt) / 1000);
  if (seconds > 0) {
    db.addTime(guildId, userId, getWeekKey(new Date(endedAt)), seconds);
  }
  return seconds;
}

/** Segundos da sessão ativa (0 se não estiver em call). */
function getLive(guildId, userId) {
  const s = active.get(key(guildId, userId));
  if (!s) return 0;
  return Math.floor((Date.now() - s.startedAt) / 1000);
}

/** Tempo total ao vivo (banco + sessão ativa) para a semana atual. */
function liveWeek(guildId, userId) {
  return db.getUserWeek(guildId, userId, getWeekKey()) + getLive(guildId, userId);
}

function liveTotal(guildId, userId) {
  return db.getUserTotal(guildId, userId) + getLive(guildId, userId);
}

/** Persiste todas as sessões ativas sem encerrá-las (ex.: ao desligar). */
function flushAll() {
  const now = Date.now();
  for (const [k, s] of active.entries()) {
    const [guildId, userId] = k.split(':');
    const seconds = Math.floor((now - s.startedAt) / 1000);
    if (seconds > 0) {
      db.addTime(guildId, userId, getWeekKey(new Date(now)), seconds);
      // Reinicia a contagem a partir de agora para não duplicar
      s.startedAt = now;
    }
  }
}

module.exports = { start, end, isActive, getLive, liveWeek, liveTotal, flushAll, active };
