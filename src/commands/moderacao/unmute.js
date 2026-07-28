'use strict';

const { PermissionFlagsBits } = require('discord.js');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const { resolveTarget } = require('../../utils/modActions');
const muteScheduler = require('../../utils/muteScheduler');

module.exports = {
  name: 'unmute',
  aliases: ['desmutar'],
  async execute({ message, args }) {
    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return message.reply({ embeds: [embeds.error('Você precisa da permissão **Moderar Membros**.')] });
    }

    const target = await resolveTarget(message, args[0]);
    if (!target || !target.member) {
      return message.reply({ embeds: [embeds.error('Uso: `!unmute @membro`.')] });
    }

    const roleId = db.getMutedRoleId(message.guild.id);
    const hasRole = roleId && target.member.roles.cache.has(roleId);
    if (!hasRole && !db.getMute(message.guild.id, target.id)) {
      return message.reply({ embeds: [embeds.error('Esse membro não está mutado.')] });
    }

    muteScheduler.cancel(message.guild.id, target.id);
    db.removeMute(message.guild.id, target.id);
    if (hasRole) {
      await target.member.roles.remove(roleId, `Desmutado por ${message.author.tag}`).catch(() => {});
    }

    await message.reply({ embeds: [embeds.success(`<@${target.id}> foi **desmutado**.`)] });
  },
};
