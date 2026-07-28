'use strict';

const {
  ActionRowBuilder,
  ApplicationCommandType,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');
const igVerify = require('../../utils/igVerify');

const INSTAGRAMOD_COMMAND = {
  name: 'instagramod',
  description: 'Abre o painel de configuração completo do Instagram (posts + verificação).',
  type: ApplicationCommandType.ChatInput,
  dmPermission: false,
  defaultMemberPermissions: PermissionFlagsBits.ManageChannels,
};

function hasPermission(member) {
  return (
    member.permissions.has(PermissionFlagsBits.ManageChannels) ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  );
}

function channelValue(guild, id) {
  if (!id) return '*não definido*';
  return guild.channels.cache.has(id) ? `<#${id}>` : '*canal apagado*';
}

function roleValue(guild, id) {
  if (!id) return '*não definido*';
  return guild.roles.cache.has(id) ? `<@&${id}>` : '*cargo apagado*';
}

/** Painel principal: canais boy/girl + emojis + atalho para verificação. */
function buildPanel(guild) {
  const boyChannelId = db.getIgChannel(guild.id, 'boy');
  const girlChannelId = db.getIgChannel(guild.id, 'girl');
  const emo = db.getIgEmojis(guild.id);
  const v = db.getIgVerify(guild.id);
  const boyRole = db.getIgGenderRoleId('boy');
  const girlRole = db.getIgGenderRoleId('girl');

  const embed = embeds
    .base()
    .setTitle('📸 Configuração • Instagram')
    .setDescription(
      'Configure os canais de postagens **Boy** e **Girl** e o sistema de **verificação**.\n' +
        'Para postar é preciso **Verificado** + o cargo de gênero do canal.',
    )
    .addFields(
      {
        name: '♂️ Canal Boy',
        value: boyChannelId ? `<#${boyChannelId}>` : '*Nenhum — selecione abaixo.*',
        inline: true,
      },
      {
        name: '♀️ Canal Girl',
        value: girlChannelId ? `<#${girlChannelId}>` : '*Nenhum — selecione abaixo.*',
        inline: true,
      },
      {
        name: '🎭 Cargos de gênero',
        value:
          `Boy: ${boyRole ? `<@&${boyRole}>` : '*não definido*'}\n` +
          `Girl: ${girlRole ? `<@&${girlRole}>` : '*não definido*'}`,
        inline: false,
      },
      {
        name: '✅ Cargo Verificado',
        value: roleValue(guild, v.verifiedRoleId),
        inline: true,
      },
      {
        name: '🛡️ Cargo Verificador',
        value: roleValue(guild, v.verifierRoleId),
        inline: true,
      },
      {
        name: '🛂 Painel de verificação',
        value: channelValue(guild, v.panelChannelId),
        inline: true,
      },
      {
        name: '📁 Categoria verificação',
        value: channelValue(guild, v.categoryId),
        inline: true,
      },
      {
        name: '😀 Emojis',
        value:
          `Curtir: ${emo.like || '❤️ (padrão)'}\n` +
          `Comentar: ${emo.comment || '💬 (padrão)'}\n` +
          `Instagram: ${emo.link || '📷 (padrão)'}`,
      },
    );

  const boySelect = new ChannelSelectMenuBuilder()
    .setCustomId('ig:setchannel:boy')
    .setPlaceholder('♂️ Canal Instagram Boy (masculino)')
    .addChannelTypes(ChannelType.GuildText);

  const girlSelect = new ChannelSelectMenuBuilder()
    .setCustomId('ig:setchannel:girl')
    .setPlaceholder('♀️ Canal Instagram Girl (feminino)')
    .addChannelTypes(ChannelType.GuildText);

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ig:setemojis')
      .setLabel('Definir emojis')
      .setEmoji('😀')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('ig:page:verify')
      .setLabel('Verificação')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('ig:refreshpanel')
      .setLabel('Atualizar')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(boySelect),
      new ActionRowBuilder().addComponents(girlSelect),
      buttons,
    ],
  };
}

async function handleCommand(interaction) {
  if (!interaction.inGuild()) {
    return interaction.reply({
      embeds: [embeds.error('Este comando só pode ser usado em servidores.')],
      flags: MessageFlags.Ephemeral,
    });
  }
  if (!hasPermission(interaction.member)) {
    return interaction.reply({
      embeds: [embeds.error('Você precisa da permissão **Gerenciar Canais** para usar isto.')],
      flags: MessageFlags.Ephemeral,
    });
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  return interaction.editReply(buildPanel(interaction.guild));
}

async function syncCommand(client) {
  const commands = await client.application.commands.fetch();
  const existing = commands.find(
    (command) =>
      command.name === INSTAGRAMOD_COMMAND.name && command.type === ApplicationCommandType.ChatInput,
  );
  if (!existing) {
    await client.application.commands.create(INSTAGRAMOD_COMMAND);
    return 'created';
  }
  if (!existing.equals(INSTAGRAMOD_COMMAND, true)) {
    await existing.edit(INSTAGRAMOD_COMMAND);
    return 'updated';
  }
  return 'unchanged';
}

module.exports = {
  name: 'instagrammod',
  aliases: ['instagram admin', 'igmod', 'instagramod'],
  INSTAGRAMOD_COMMAND,
  async execute({ message }) {
    if (!hasPermission(message.member)) {
      return message.reply({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Canais** para usar isto.')],
      });
    }
    await message.reply(buildPanel(message.guild));
  },
  buildPanel,
  buildVerifyAdminPanel: igVerify.buildVerifyAdminPanel,
  hasPermission,
  handleCommand,
  syncCommand,
};
