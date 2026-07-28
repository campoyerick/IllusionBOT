'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  PermissionFlagsBits,
  ChannelType,
} = require('discord.js');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');

function voiceChannels(guild) {
  return guild.channels.cache
    .filter(
      (c) => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice,
    )
    .sort((a, b) => a.rawPosition - b.rawPosition)
    .first(25);
}

/** Painel de administração dos canais que contam tempo. */
function buildPanel(guild) {
  const ignored = new Set(db.getIgnoredChannels(guild.id));
  const channels = voiceChannels(guild);

  const embed = embeds
    .base()
    .setTitle('⚙️ Configuração • Tempo em Call')
    .setDescription(
      'Selecione um canal no menu abaixo para **alternar** se ele conta tempo.\n' +
        '🎧 = contando • 🚫 = ignorado',
    );

  const ignoredList = [...ignored].map((id) => `<#${id}>`);
  embed.addFields({
    name: '🚫 Canais ignorados',
    value: ignoredList.length ? ignoredList.join(', ') : '*Nenhum — todos os canais contam.*',
  });

  const components = [];

  if (channels.length === 0) {
    embed.addFields({ name: '​', value: 'Nenhum canal de voz encontrado neste servidor.' });
  } else {
    const select = new StringSelectMenuBuilder()
      .setCustomId('calladmin:toggle')
      .setPlaceholder('Selecione um canal para alternar')
      .addOptions(
        channels.map((c) => ({
          label: c.name.slice(0, 100),
          value: c.id,
          description: ignored.has(c.id) ? 'Atualmente: ignorado' : 'Atualmente: contando',
          emoji: ignored.has(c.id) ? '🚫' : '🎧',
        })),
      );
    components.push(new ActionRowBuilder().addComponents(select));
  }

  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('calladmin:refresh')
        .setLabel('Atualizar')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary),
    ),
  );

  return { embeds: [embed], components };
}

function hasPermission(member) {
  return (
    member.permissions.has(PermissionFlagsBits.ManageChannels) ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  );
}

module.exports = {
  name: 'topcalladmin',
  aliases: ['topcall admin'],
  async execute({ message }) {
    if (!hasPermission(message.member)) {
      return message.reply({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Canais** para usar isto.')],
      });
    }
    await message.reply(buildPanel(message.guild));
  },
  buildPanel,
  hasPermission,
};
