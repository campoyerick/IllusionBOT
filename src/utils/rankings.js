'use strict';

const RANKING_ALIASES = new Map([
  ['call', 'call'],
  ['calls', 'call'],
  ['topcall', 'call'],
  ['voz', 'call'],
  ['convite', 'invites'],
  ['convites', 'invites'],
  ['invite', 'invites'],
  ['invites', 'invites'],
  ['todos', 'all'],
  ['tudo', 'all'],
  ['all', 'all'],
]);

const RANKING_LABELS = Object.freeze({
  call: 'Top Call (semana e geral)',
  invites: 'Top Convites',
});

function normalizeRankingText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('pt-BR');
}

function parseRankingTarget(value) {
  return RANKING_ALIASES.get(normalizeRankingText(value)) || null;
}

function expandRankingTarget(target) {
  return target === 'all' ? ['call', 'invites'] : [target];
}

/** Retorna uma nova lista com o membro fixado em primeiro, sem alterar suas métricas. */
function pinLeader(entries, userId, createEntry = null) {
  const list = [...(entries || [])];
  if (!userId) return list;

  const index = list.findIndex((entry) => entry.userId === userId);
  const leader = index === -1 ? createEntry?.(userId) : list.splice(index, 1)[0];
  return leader ? [leader, ...list] : list;
}

module.exports = {
  RANKING_LABELS,
  normalizeRankingText,
  parseRankingTarget,
  expandRankingTarget,
  pinLeader,
};
