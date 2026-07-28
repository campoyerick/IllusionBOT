'use strict';

const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { canModerate } = require('../../utils/moderation');
const { resolveTarget, buildActionPayload } = require('../../utils/modActions');

module.exports = {
  name: 'ban',
  aliases: ['banir'],
  async execute({ message, args }) {
    if (!message.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return message.reply({ embeds: [embeds.error('Você precisa da permissão **Banir Membros**.')] });
    }
    if (!message.guild.members.me.permissions.has(PermissionFlagsBits.BanMembers)) {
      return message.reply({ embeds: [embeds.error('Eu não tenho a permissão **Banir Membros**.')] });
    }

    const target = await resolveTarget(message, args[0]);
    if (!target) {
      return message.reply({ embeds: [embeds.error('Uso: `!ban @membro [motivo]` (ou ID).')] });
    }

    // Se o alvo está no servidor, valida hierarquia
    if (target.member) {
      const check = canModerate(message.member, target.member, message.guild.members.me);
      if (!check.ok) return message.reply({ embeds: [embeds.error(check.reason)] });
    }

    const reason = args.slice(1).join(' ').trim() || 'Não informado';

    try {
      await message.guild.bans.create(target.id, {
        reason: `${reason} — por ${message.author.tag}`,
        deleteMessageSeconds: 0,
      });
    } catch (err) {
      return message.reply({ embeds: [embeds.error('Não consegui banir esse membro.')] });
    }

    const payload = await buildActionPayload({
      action: 'ban',
      target,
      moderator: message.member,
      reason,
      title: '🔨 Membro Banido',
    });
    await message.reply(payload);
  },
};
