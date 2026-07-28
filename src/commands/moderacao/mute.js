'use strict';

const { PermissionFlagsBits } = require('discord.js');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const { canModerate, ensureMutedRole } = require('../../utils/moderation');
const { resolveTarget, buildActionPayload } = require('../../utils/modActions');
const muteScheduler = require('../../utils/muteScheduler');

module.exports = {
  name: 'mute',
  aliases: ['mutar', 'silenciar'],
  async execute({ message, args }) {
    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return message.reply({ embeds: [embeds.error('Você precisa da permissão **Moderar Membros**.')] });
    }
    if (!message.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return message.reply({ embeds: [embeds.error('Eu preciso da permissão **Gerenciar Cargos**.')] });
    }

    const target = await resolveTarget(message, args[0]);
    if (!target || !target.member) {
      return message.reply({ embeds: [embeds.error('Uso: `!mute @membro [motivo]`. O membro precisa estar no servidor.')] });
    }

    const check = canModerate(message.member, target.member, message.guild.members.me);
    if (!check.ok) return message.reply({ embeds: [embeds.error(check.reason)] });

    const reason = args.slice(1).join(' ').trim() || 'Não informado';

    const role = await ensureMutedRole(message.guild);
    if (role.position >= message.guild.members.me.roles.highest.position) {
      return message.reply({ embeds: [embeds.error('O cargo **Mutado** está acima do meu cargo. Ajuste a hierarquia.')] });
    }
    if (target.member.roles.cache.has(role.id)) {
      return message.reply({ embeds: [embeds.error('Esse membro já está mutado.')] });
    }

    await target.member.roles.add(role, `${reason} — por ${message.author.tag}`);
    // Mute permanente: cancela qualquer expiração pendente
    muteScheduler.cancel(message.guild.id, target.id);
    db.addMute(message.guild.id, target.id, null);

    const payload = await buildActionPayload({
      action: 'mute',
      target,
      moderator: message.member,
      reason,
      title: '🔇 Membro Mutado',
    });
    await message.reply(payload);
  },
};
