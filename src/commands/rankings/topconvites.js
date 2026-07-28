'use strict';

const { escapeMarkdown } = require('discord.js');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');

const MEDALS = ['🥇', '🥈', '🥉'];

async function displayName(guild, userId) {
  const cached = guild.members.cache.get(userId);
  if (cached) return cached.displayName;
  const member = await guild.members.fetch(userId).catch(() => null);
  if (member) return member.displayName;
  const user = await guild.client.users.fetch(userId).catch(() => null);
  return user?.username || 'Membro desconhecido';
}

async function buildInviteRanking(guild) {
  const ranking = db.getInviteRanking(guild.id).slice(0, 10);
  const reset = db.getInviteRankingReset(guild.id);
  const lines = [];
  for (const [index, entry] of ranking.entries()) {
    const name = escapeMarkdown(await displayName(guild, entry.userId));
    const position = MEDALS[index] || `**${index + 1}.**`;
    lines.push(
      `${position} **${name}** — ${entry.total} convite(s) ` +
      `• ${entry.active} ativo(s) • ${entry.left} saída(s)`,
    );
  }

  return {
    embeds: [embeds.base()
      .setTitle('🏆 Ranking de Convites')
      .setDescription(lines.length
        ? lines.join('\n')
        : 'Ainda não há convites confirmados no servidor.')
      .setFooter({ text: reset
        ? `${guild.name} • temporada iniciada em ${new Intl.DateTimeFormat('pt-BR', {
          dateStyle: 'short',
          timeStyle: 'short',
          timeZone: 'America/Sao_Paulo',
        }).format(new Date(reset.at))}`
        : `${guild.name} • Reentradas não aumentam o ranking` })],
    allowedMentions: { repliedUser: false },
  };
}

module.exports = {
  name: 'top convites',
  aliases: ['topconvites', 'ranking convites', 'rankingconvites', 'top invites', 'topinvites'],
  async execute({ message }) {
    await message.channel.sendTyping().catch(() => {});
    return message.reply(await buildInviteRanking(message.guild));
  },
  buildInviteRanking,
};
