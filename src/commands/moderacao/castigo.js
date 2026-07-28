'use strict';

const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { canModerate, parseDuration, humanizeDuration } = require('../../utils/moderation');
const { resolveTarget, buildActionPayload } = require('../../utils/modActions');

module.exports = {
  name: 'castigo',
  aliases: ['timeout', 'tc'],
  async execute({ message, args }) {
    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return message.reply({ embeds: [embeds.error('Você precisa da permissão **Moderar Membros**.')] });
    }
    if (!message.guild.members.me.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return message.reply({ embeds: [embeds.error('Eu preciso da permissão **Moderar Membros**.')] });
    }

    const target = await resolveTarget(message, args[0]);
    if (!target || !target.member) {
      return message.reply({ embeds: [embeds.error('Uso: `!castigo @membro <tempo> [motivo]`\nEx.: `!castigo @fulano 10m flood`')] });
    }

    const durationMs = parseDuration(args[1]);
    if (!durationMs) {
      return message.reply({ embeds: [embeds.error('Tempo inválido. Use algo como `10m`, `1h`, `1d`.')] });
    }
    if (durationMs > 28 * 86400000) {
      return message.reply({ embeds: [embeds.error('O tempo máximo de castigo é de **28 dias**.')] });
    }

    const check = canModerate(message.member, target.member, message.guild.members.me);
    if (!check.ok) return message.reply({ embeds: [embeds.error(check.reason)] });

    const reason = args.slice(2).join(' ').trim() || 'Não informado';

    try {
      await target.member.timeout(durationMs, `${reason} — por ${message.author.tag}`);
    } catch {
      return message.reply({ embeds: [embeds.error('Não consegui aplicar o castigo nesse membro.')] });
    }

    const duration = humanizeDuration(durationMs);
    const payload = await buildActionPayload({
      action: 'castigo',
      target,
      moderator: message.member,
      reason,
      duration,
      title: '⛔ Membro de Castigo',
    });
    await message.reply(payload);
  },
};
