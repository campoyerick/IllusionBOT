'use strict';

const { PermissionFlagsBits } = require('discord.js');
const config = require('../../config');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const { resolveTarget } = require('../../utils/modActions');
const {
  RANKING_LABELS,
  normalizeRankingText,
  parseRankingTarget,
  expandRankingTarget,
} = require('../../utils/rankings');

const REMOVE_ACTIONS = new Set(['remover', 'remove', 'limpar', 'clear', 'tirar']);

function hasPermission(member) {
  return Boolean(
    member?.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    member?.permissions?.has(PermissionFlagsBits.Administrator),
  );
}

function currentLeadersText(guildId) {
  const leaders = db.getRankingLeaders(guildId);
  const lines = Object.entries(RANKING_LABELS).map(([type, label]) => (
    `• **${label}:** ${leaders[type] ? `<@${leaders[type]}>` : '_automático_'}`
  ));
  return lines.join('\n');
}

function helpPayload(guildId) {
  return {
    embeds: [embeds.base()
      .setTitle('👑 Fixar membro no Top 1')
      .setDescription([
        `Use \`${config.prefix}top1 @membro <tipo>\`.`,
        '',
        'Tipos: `call`, `convites` ou `todos`.',
        `Para desfazer: \`${config.prefix}top1 remover <tipo>\`.`,
        '',
        '**Configuração atual**',
        currentLeadersText(guildId),
        '',
        'A posição é fixada sem alterar as métricas reais do membro.',
      ].join('\n'))],
    allowedMentions: { parse: [], repliedUser: false },
  };
}

function setFixedLeaders(guildId, target, userId) {
  const types = expandRankingTarget(target);
  for (const type of types) db.setRankingLeader(guildId, type, userId);
  db.flush();
  return types;
}

function removeFixedLeaders(guildId, target) {
  const types = expandRankingTarget(target);
  const removed = types.filter((type) => db.removeRankingLeader(guildId, type));
  db.flush();
  return removed;
}

module.exports = {
  name: 'top1',
  aliases: ['settop1', 'fixartop1', 'forcartop1'],
  async execute({ message, args }) {
    if (!hasPermission(message.member)) {
      return message.reply({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Servidor** para fixar o Top 1.')],
        allowedMentions: { repliedUser: false },
      });
    }

    const action = normalizeRankingText(args[0]);
    if (REMOVE_ACTIONS.has(action)) {
      const target = parseRankingTarget(args[1]);
      if (!target) return message.reply(helpPayload(message.guild.id));
      const removed = removeFixedLeaders(message.guild.id, target);
      if (!removed.length) {
        return message.reply({
          embeds: [embeds.error('Nenhum líder estava fixado nesse ranking.')],
          allowedMentions: { repliedUser: false },
        });
      }
      const labels = removed.map((type) => `• ${RANKING_LABELS[type]}`).join('\n');
      return message.reply({
        embeds: [embeds.success(`Top 1 voltou a ser automático em:\n${labels}`)],
        allowedMentions: { repliedUser: false },
      });
    }

    const targetInFirstArg = parseRankingTarget(args[0]);
    const target = targetInFirstArg || parseRankingTarget(args[1]);
    const memberToken = targetInFirstArg ? args[1] : args[0];
    if (!target || !memberToken) return message.reply(helpPayload(message.guild.id));

    const resolved = await resolveTarget(message, memberToken);
    if (!resolved?.member || resolved.member.user.bot) {
      return message.reply({
        embeds: [embeds.error('Mencione um membro válido do servidor.')],
        allowedMentions: { repliedUser: false },
      });
    }

    const types = setFixedLeaders(message.guild.id, target, resolved.member.id);
    const labels = types.map((type) => `• ${RANKING_LABELS[type]}`).join('\n');
    return message.reply({
      embeds: [embeds.success(`${resolved.member} foi fixado em **Top 1** de:\n${labels}`)],
      allowedMentions: { parse: [], repliedUser: false },
    });
  },
  hasPermission,
  setFixedLeaders,
  removeFixedLeaders,
};
