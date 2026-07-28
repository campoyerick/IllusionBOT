'use strict';

const { PermissionFlagsBits } = require('discord.js');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const { canModerate, ensureMutedRole, parseDuration, humanizeDuration } = require('../../utils/moderation');
const { resolveTarget, buildActionPayload } = require('../../utils/modActions');
const muteScheduler = require('../../utils/muteScheduler');

module.exports = {
  name: 'tempmute',
  aliases: ['tmute', 'mutetemp'],
  async execute({ message, args, client }) {
    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return message.reply({ embeds: [embeds.error('Você precisa da permissão **Moderar Membros**.')] });
    }
    if (!message.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return message.reply({ embeds: [embeds.error('Eu preciso da permissão **Gerenciar Cargos**.')] });
    }

    const target = await resolveTarget(message, args[0]);
    if (!target || !target.member) {
      return message.reply({ embeds: [embeds.error('Uso: `!tempmute @membro <tempo> [motivo]`\nEx.: `!tempmute @fulano 30m spam`')] });
    }

    const durationMs = parseDuration(args[1]);
    if (!durationMs) {
      return message.reply({ embeds: [embeds.error('Tempo inválido. Use algo como `30m`, `2h`, `1d`, `1h30m`.')] });
    }
    if (durationMs > 28 * 86400000) {
      return message.reply({ embeds: [embeds.error('O tempo máximo é de **28 dias**.')] });
    }

    const check = canModerate(message.member, target.member, message.guild.members.me);
    if (!check.ok) return message.reply({ embeds: [embeds.error(check.reason)] });

    const reason = args.slice(2).join(' ').trim() || 'Não informado';

    const role = await ensureMutedRole(message.guild);
    if (role.position >= message.guild.members.me.roles.highest.position) {
      return message.reply({ embeds: [embeds.error('O cargo **Mutado** está acima do meu cargo. Ajuste a hierarquia.')] });
    }

    if (!target.member.roles.cache.has(role.id)) {
      await target.member.roles.add(role, `${reason} — por ${message.author.tag}`);
    }

    const expiresAt = Date.now() + durationMs;
    db.addMute(message.guild.id, target.id, expiresAt);
    muteScheduler.schedule(client, message.guild.id, target.id, expiresAt);

    const duration = humanizeDuration(durationMs);
    const payload = await buildActionPayload({
      action: 'tempmute',
      target,
      moderator: message.member,
      reason,
      duration,
      title: '⏳ Mute Temporário',
    });
    await message.reply(payload);
  },
};
