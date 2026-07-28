'use strict';

const { PermissionFlagsBits } = require('discord.js');
const config = require('../../config');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const inviteTracker = require('../../utils/inviteTracker');
const { resolveTarget } = require('../../utils/modActions');

const CREATE_ACTIONS = new Set(['criar', 'create', 'novo', 'link']);

function rankingPosition(guildId, userId) {
  const index = db.getInviteRanking(guildId).findIndex((entry) => entry.userId === userId);
  return index === -1 ? 0 : index + 1;
}

function statsText(stats, position) {
  return [
    `**${stats.total}** convite(s) confirmado(s)`,
    `**${stats.active}** membro(s) ainda no servidor`,
    `**${stats.left}** saída(s)`,
    position ? `**#${position}** no ranking` : 'Ainda fora do ranking',
  ].join('\n');
}

module.exports = {
  name: 'convite',
  aliases: ['convites', 'invite', 'invites', 'meu convite', 'meuconvite'],
  async execute({ message, args }) {
    const action = String(args[0] || '').toLocaleLowerCase('pt-BR');
    const wantsOwnInvite = args.length === 0 || CREATE_ACTIONS.has(action);

    if (!wantsOwnInvite) {
      const target = await resolveTarget(message, args[0]);
      if (!target?.member || target.member.user.bot) {
        return message.reply({
          embeds: [embeds.error(
            `Use \`${config.prefix}convite\` para gerar seu link ou ` +
            `\`${config.prefix}convite @membro\` para consultar alguém.`,
          )],
          allowedMentions: { repliedUser: false },
        });
      }
      const stats = db.getInviteStats(message.guild.id, target.member.id);
      const position = rankingPosition(message.guild.id, target.member.id);
      return message.reply({
        embeds: [embeds.base()
          .setTitle(`📨 Convites de ${target.member.displayName}`)
          .setThumbnail(target.member.displayAvatarURL({ extension: 'png', size: 128 }))
          .setDescription(statsText(stats, position))],
        allowedMentions: { repliedUser: false },
      });
    }

    if (!message.guild.members.me.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return message.reply({
        embeds: [embeds.error(
          'O bot precisa da permissão **Gerenciar Servidor** para identificar qual convite foi usado.',
        )],
        allowedMentions: { repliedUser: false },
      });
    }

    let result;
    try {
      result = await inviteTracker.getOrCreatePersonalInvite(
        message.guild,
        message.author,
        message.channel,
      );
    } catch (error) {
      const description = error.code === 'INVITE_CHANNEL_UNAVAILABLE'
        ? 'O bot precisa de **Ver Canal** e **Criar Convite** em pelo menos um canal.'
        : 'Não consegui criar seu convite agora. Confira minhas permissões e tente novamente.';
      return message.reply({
        embeds: [embeds.error(description)],
        allowedMentions: { repliedUser: false },
      });
    }

    const stats = db.getInviteStats(message.guild.id, message.author.id);
    const position = rankingPosition(message.guild.id, message.author.id);
    return message.reply({
      embeds: [embeds.base()
        .setTitle('🔗 Seu convite personalizado')
        .setDescription([
          `**Link permanente:** ${result.invite.url}`,
          '',
          statsText(stats, position),
          '',
          result.created
            ? 'Seu link exclusivo foi criado. Compartilhe-o para seus convites serem contabilizados.'
            : 'Este é o seu link exclusivo já existente.',
        ].join('\n'))
        .setThumbnail(message.author.displayAvatarURL({ extension: 'png', size: 128 }))],
      allowedMentions: { repliedUser: false },
    });
  },
  rankingPosition,
  statsText,
};
