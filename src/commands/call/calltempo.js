'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const sessions = require('../../utils/sessions');
const embeds = require('../../utils/embeds');
const { renderCallCard } = require('../../utils/canvas');
const { buildLeaderboard } = require('./topcall');

function buildComponents(userId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`calltempo:refresh:${userId}`)
        .setLabel('Atualizar')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('calltempo:ranking')
        .setLabel('Ver Ranking')
        .setEmoji('🏆')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

/** Gera o payload (imagem + embed + botões) do tempo em call de um membro. */
async function buildCard(guild, member) {
  const weekSeconds = sessions.liveWeek(guild.id, member.id);
  const totalSeconds = sessions.liveTotal(guild.id, member.id);

  const board = buildLeaderboard(guild.id, 'week');
  const rank = board.findIndex((e) => e.userId === member.id) + 1; // 0 => sem posição
  const weekTopSeconds = board.length ? board[0].seconds : 0;

  const buffer = await renderCallCard({
    displayName: member.displayName,
    avatarURL: member.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true }),
    weekSeconds,
    totalSeconds,
    rank,
    totalMembers: board.length,
    weekTopSeconds,
  });

  const file = new AttachmentBuilder(buffer, { name: 'call.png' });

  const embed = embeds
    .base()
    .setTitle('🎧 Seu Tempo em Call')
    .setImage('attachment://call.png');

  if (sessions.getLive(guild.id, member.id) > 0) {
    embed.setDescription('🟢 Você está em call agora — o tempo está contando ao vivo!');
  }

  return { embeds: [embed], files: [file], components: buildComponents(member.id) };
}

module.exports = {
  name: 'calltempo',
  aliases: ['meucall', 'mycall'],
  async execute({ message }) {
    const payload = await buildCard(message.guild, message.member);
    await message.reply(payload);
  },
  buildCard,
};
