'use strict';

const { PermissionFlagsBits } = require('discord.js');
const config = require('../../config');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const { resolveTarget } = require('../../utils/modActions');

const ADD_ACTIONS = new Set(['adicionar', 'add', 'registrar', '+']);
const REMOVE_ACTIONS = new Set(['remover', 'remove', 'retirar', '-']);

function usage() {
  return (
    `Use \`${config.prefix}evento\` para ver sua participação.\n` +
    `Equipe: \`${config.prefix}evento adicionar @membro [quantidade]\` ou ` +
    `\`${config.prefix}evento remover @membro [quantidade]\`.`
  );
}

module.exports = {
  name: 'evento',
  aliases: ['eventos', 'participacaoevento'],
  async execute({ message, args }) {
    const action = String(args[0] || '').toLocaleLowerCase('pt-BR');

    if (!ADD_ACTIONS.has(action) && !REMOVE_ACTIONS.has(action)) {
      if (args.length > 0) {
        return message.reply({ embeds: [embeds.error(usage())] });
      }
      const events = db.getEventCount(message.guild.id, message.author.id);
      return message.reply({
        embeds: [embeds.base()
          .setTitle('🎉 Participação em eventos')
          .setDescription(`${message.member}, você possui **${events}** participação(ões) registrada(s).`)],
        allowedMentions: { repliedUser: false },
      });
    }

    if (!message.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return message.reply({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Servidor** para registrar eventos.')],
      });
    }

    const rawTarget = args[1];
    const target = await resolveTarget(message, rawTarget);
    if (!target?.member || target.member.user.bot) {
      return message.reply({ embeds: [embeds.error(usage())] });
    }

    const numeric = args[2];
    const quantity = Math.min(100, Math.max(1, Number(numeric) || 1));
    const delta = REMOVE_ACTIONS.has(action) ? -quantity : quantity;
    const total = db.adjustEventCount(message.guild.id, target.member.id, delta);

    return message.reply({
      embeds: [embeds.success(
        `${Math.abs(delta)} participação(ões) ${delta > 0 ? 'adicionada(s) a' : 'removida(s) de'} ` +
        `${target.member}. Total atual: **${total}**.`,
      )],
    });
  },
};
