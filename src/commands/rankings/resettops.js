'use strict';

const { PermissionFlagsBits } = require('discord.js');
const config = require('../../config');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const { getWeekKey } = require('../../utils/time');
const { buildLeaderboard } = require('../call/topcall');

const TARGET_ALIASES = new Map([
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

const TARGET_LABELS = {
  call: 'Top Call (semana e geral)',
  invites: 'Top Convites',
};

const TARGET_COMMAND_NAMES = {
  call: 'call',
  invites: 'convites',
  all: 'todos',
};

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('pt-BR');
}

function parseTarget(value) {
  return TARGET_ALIASES.get(normalize(value)) || null;
}

function hasPermission(member) {
  return Boolean(
    member?.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    member?.permissions?.has(PermissionFlagsBits.Administrator),
  );
}

function targetList(target) {
  return target === 'all' ? ['call', 'invites'] : [target];
}

function helpPayload() {
  return {
    embeds: [embeds.base()
      .setTitle('🔄 Reiniciar rankings')
      .setDescription([
        `Use \`${config.prefix}resettops <tipo>\` para preparar o reset:`,
        '',
        '• `call` — semana e geral',
        '• `convites`',
        '• `todos`',
        '',
        'O histórico pessoal não é apagado; uma nova temporada do ranking é iniciada.',
      ].join('\n'))],
    allowedMentions: { repliedUser: false },
  };
}

function confirmationPayload(target) {
  const labels = targetList(target).map((item) => `• ${TARGET_LABELS[item]}`);
  return {
    embeds: [embeds.base()
      .setColor(0xF0B232)
      .setTitle('⚠️ Confirme o reset dos rankings')
      .setDescription([
        ...labels,
        '',
        'Os placares começarão do zero, mas tempos históricos e links de convite serão preservados.',
        '',
        `Para confirmar, use \`${config.prefix}resettops ${TARGET_COMMAND_NAMES[target]} confirmar\`.`,
      ].join('\n'))],
    allowedMentions: { repliedUser: false },
  };
}

function boardByUser(entries) {
  return new Map(entries.map((entry) => [entry.userId, entry.seconds]));
}

function resetCall(guildId, resetAt) {
  const week = boardByUser(buildLeaderboard(guildId, 'week', false));
  const total = boardByUser(buildLeaderboard(guildId, 'total', false));
  const userIds = new Set([...week.keys(), ...total.keys()]);
  const baselines = Object.fromEntries([...userIds].map((userId) => [userId, {
    week: week.get(userId) || 0,
    total: total.get(userId) || 0,
  }]));
  db.setCallRankingReset(guildId, getWeekKey(new Date(resetAt)), baselines, resetAt);
}

async function resetRankings(guild, target, resetAt = Date.now()) {
  const targets = targetList(target);
  if (targets.includes('call')) resetCall(guild.id, resetAt);
  if (targets.includes('invites')) db.setInviteRankingReset(guild.id, resetAt);
  db.flush();
  return targets;
}

module.exports = {
  name: 'reset tops',
  aliases: ['resettops', 'resetartops', 'resetar tops'],
  async execute({ message, args }) {
    if (!hasPermission(message.member)) {
      return message.reply({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Servidor** para reiniciar rankings.')],
        allowedMentions: { repliedUser: false },
      });
    }

    const target = parseTarget(args[0]);
    if (!target) return message.reply(helpPayload());

    const confirmed = ['confirmar', 'confirmo', 'confirm'].includes(normalize(args[1]));
    if (!confirmed) return message.reply(confirmationPayload(target));

    const resetTargets = await resetRankings(message.guild, target);
    const labels = resetTargets.map((item) => `• ${TARGET_LABELS[item]}`).join('\n');
    return message.reply({
      embeds: [embeds.success(`Nova temporada iniciada para:\n${labels}`)],
      allowedMentions: { repliedUser: false },
    });
  },
  parseTarget,
  hasPermission,
  resetRankings,
};
