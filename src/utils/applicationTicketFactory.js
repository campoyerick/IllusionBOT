'use strict';

const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder,
  ApplicationCommandType,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  AttachmentBuilder,
} = require('discord.js');
const embeds = require('./embeds');
const { brand } = require('../config');

/**
 * Cria um sistema estilo ticket com botão único (sem categorias).
 * Usado por Migração e Seja Staff.
 */
function createApplicationTicketSystem(options) {
  const {
    prefix,
    storeKey,
    commandName,
    commandDescription,
    bannerFileName,
    defaultStaffRoleId = null,
    labels,
    defaultPanel,
    dbApi,
  } = options;

  const BANNER_PATH = path.join(__dirname, '..', '..', 'public', bannerFileName);
  const openId = `${prefix}:open`;
  const noun = labels.noun || 'ticket';
  const Noun = labels.Noun || 'Ticket';

  const SLASH_COMMAND = {
    name: commandName,
    description: commandDescription,
    type: ApplicationCommandType.ChatInput,
    dmPermission: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageChannels,
  };

  function ephemeralPayload(payload) {
    return { ...payload, flags: MessageFlags.Ephemeral };
  }

  async function ackComponent(interaction) {
    if (interaction.deferred || interaction.replied) return;
    try {
      await interaction.deferUpdate();
    } catch (err) {
      if (err?.code === 10062 || err?.code === 40060) return;
      throw err;
    }
  }

  async function ephemeralReply(interaction, description) {
    const payload = ephemeralPayload({ embeds: [embeds.error(description)] });
    if (interaction.deferred) return interaction.editReply({ embeds: payload.embeds });
    if (interaction.replied) return interaction.followUp(payload);
    return interaction.reply(payload);
  }

  async function refreshAdminPanel(interaction, guild) {
    const payload = buildPanel(guild);
    if (interaction.deferred || interaction.replied) {
      return interaction.editReply(payload);
    }
    return interaction.update(payload);
  }

  function hasPermission(member) {
    return (
      member.permissions.has(PermissionFlagsBits.ManageChannels) ||
      member.permissions.has(PermissionFlagsBits.Administrator)
    );
  }

  function isStaff(member) {
    const staffRoleId = dbApi.get(member.guild.id).staffRoleId;
    if (staffRoleId && member.roles.cache.has(staffRoleId)) return true;
    return hasPermission(member);
  }

  function channelValue(guild, id) {
    if (!id) return '*não definido*';
    return guild.channels.cache.has(id) ? `<#${id}>` : '*canal apagado*';
  }

  function buildPanel(guild) {
    const t = dbApi.get(guild.id);
    const ready = t.panelChannelId && t.categoryId;

    const embed = embeds
      .base()
      .setTitle(labels.adminTitle)
      .setDescription(
        labels.adminDescription +
          '\n\n' +
          (ready
            ? '🟢 Pronto para publicar.'
            : '🟠 Defina ao menos o **canal do painel** e a **categoria dos canais** antes de publicar.'),
      )
      .addFields(
        { name: '📍 Canal do painel', value: channelValue(guild, t.panelChannelId), inline: true },
        { name: `📁 Categoria dos ${labels.plural}`, value: channelValue(guild, t.categoryId), inline: true },
        { name: '📋 Canal de logs', value: channelValue(guild, t.logChannelId), inline: true },
        {
          name: '🛡️ Cargo da equipe',
          value: t.staffRoleId ? `<@&${t.staffRoleId}>` : '*nenhum (só admins veem os canais)*',
          inline: false,
        },
      );

    const panelSelect = new ChannelSelectMenuBuilder()
      .setCustomId(`${prefix}:setpanel`)
      .setPlaceholder('📍 Canal onde fica a mensagem do painel')
      .addChannelTypes(ChannelType.GuildText);

    const catSelect = new ChannelSelectMenuBuilder()
      .setCustomId(`${prefix}:setcategory`)
      .setPlaceholder(`📁 Categoria onde os ${labels.plural} serão criados`)
      .addChannelTypes(ChannelType.GuildCategory);

    const logSelect = new ChannelSelectMenuBuilder()
      .setCustomId(`${prefix}:setlog`)
      .setPlaceholder('📋 Canal de logs (opcional)')
      .addChannelTypes(ChannelType.GuildText);

    const staffSelect = new RoleSelectMenuBuilder()
      .setCustomId(`${prefix}:setstaff`)
      .setPlaceholder('🛡️ Cargo da equipe responsável')
      .setMaxValues(1);

    const buttons = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${prefix}:editpanel`)
        .setLabel('Editar textos')
        .setEmoji('✏️')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${prefix}:publish`)
        .setLabel('Publicar painel')
        .setEmoji('📤')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`${prefix}:refresh`)
        .setLabel('Atualizar')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary),
    );

    return {
      embeds: [embed],
      components: [
        new ActionRowBuilder().addComponents(panelSelect),
        new ActionRowBuilder().addComponents(catSelect),
        new ActionRowBuilder().addComponents(logSelect),
        new ActionRowBuilder().addComponents(staffSelect),
        buttons,
      ],
    };
  }

  function buildPublicMessage(guild) {
    const t = dbApi.get(guild.id);
    const p = t.panel;
    const files = [];

    const authorIcon =
      brand.icon || guild.iconURL({ extension: 'png', size: 128 }) || undefined;

    const embed = embeds
      .base()
      .setAuthor({ name: p.title || labels.defaultTitle, ...(authorIcon ? { iconURL: authorIcon } : {}) })
      .setDescription(p.description)
      .setFooter({ text: 'Todos os direitos reservados. © Illusion' });

    if (fs.existsSync(BANNER_PATH)) {
      files.push(new AttachmentBuilder(BANNER_PATH, { name: bannerFileName }));
      embed.setImage(`attachment://${bannerFileName}`);
    } else if (p.image) {
      try {
        embed.setImage(p.image);
      } catch {
        /* url inválida */
      }
    }

    const openButton = new ButtonBuilder()
      .setCustomId(openId)
      .setLabel(labels.openButtonLabel || 'Abrir Ticket')
      .setStyle(ButtonStyle.Secondary);

    return {
      embeds: [embed],
      files,
      components: [new ActionRowBuilder().addComponents(openButton)],
    };
  }

  async function upsertPublicPanel(channel, guild, previousMessageId, botUserId) {
    const payload = buildPublicMessage(guild);

    const recent = await channel.messages.fetch({ limit: 25 }).catch(() => null);
    if (recent) {
      for (const msg of recent.values()) {
        if (msg.author.id !== botUserId) continue;
        if (previousMessageId && msg.id === previousMessageId) continue;
        const isPanel = msg.components.some((row) =>
          row.components.some((component) => component.customId === openId),
        );
        if (isPanel) await msg.delete().catch(() => {});
      }
    }

    if (previousMessageId) {
      const oldMessage = await channel.messages.fetch(previousMessageId).catch(() => null);
      if (oldMessage) {
        const edited = await oldMessage.edit(payload).catch(() => null);
        if (edited) return edited;
        await oldMessage.delete().catch(() => {});
      }
    }

    return channel.send(payload).catch(() => null);
  }

  async function publish(interaction) {
    const guild = interaction.guild;
    const t = dbApi.get(guild.id);
    if (!t.panelChannelId) {
      return ephemeralReply(interaction, 'Defina o **canal do painel** antes de publicar.');
    }
    if (!t.categoryId) {
      return ephemeralReply(interaction, `Defina a **categoria dos ${labels.plural}** antes de publicar.`);
    }
    const channel = guild.channels.cache.get(t.panelChannelId);
    if (!channel) {
      return ephemeralReply(interaction, 'O canal do painel não existe mais. Selecione outro.');
    }

    await interaction.deferReply(ephemeralPayload({}));

    const previousMessageId = t.messageId;
    const panelMessage = await upsertPublicPanel(
      channel,
      guild,
      previousMessageId,
      guild.client.user.id,
    );
    if (!panelMessage) {
      return interaction.editReply({
        embeds: [
          embeds.error(
            'Não consegui enviar no canal. Confira minhas permissões de **Enviar Mensagens** lá.',
          ),
        ],
      });
    }

    dbApi.setField(guild.id, 'messageId', panelMessage.id);
    const verb = previousMessageId && panelMessage.id === previousMessageId ? 'atualizado' : 'publicado';
    return interaction.editReply({
      embeds: [embeds.success(`Painel de ${labels.systemName} ${verb} em <#${t.panelChannelId}>.`)],
    });
  }

  function sanitizeName(str) {
    return (
      String(str)
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 20) || 'membro'
    );
  }

  async function openTicket(interaction) {
    const guild = interaction.guild;
    const member = interaction.member;
    const t = dbApi.get(guild.id);

    const existing = dbApi.findOpenByUser(guild.id, member.id);
    if (existing && guild.channels.cache.has(existing.channelId)) {
      return interaction.reply(
        ephemeralPayload({
          embeds: [
            embeds.error(
              `Você já tem um ${noun} aberto: <#${existing.channelId}>. Feche-o antes de abrir outro.`,
            ),
          ],
        }),
      );
    }
    if (existing) dbApi.removeOpen(guild.id, existing.channelId);

    const parent = guild.channels.cache.get(t.categoryId);
    if (!parent) {
      return interaction.reply(
        ephemeralPayload({
          embeds: [
            embeds.error(`A categoria dos ${labels.plural} não existe mais. Avise a administração.`),
          ],
        }),
      );
    }

    const me = guild.members.me;
    if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply(
        ephemeralPayload({
          embeds: [
            embeds.error(`Não tenho a permissão **Gerenciar Canais** para criar o ${noun}.`),
          ],
        }),
      );
    }

    await interaction.deferReply(ephemeralPayload({}));

    const number = dbApi.nextNumber(guild.id);
    const overwrites = [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: member.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
        ],
      },
      {
        id: me.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
        ],
      },
    ];
    if (t.staffRoleId && guild.roles.cache.has(t.staffRoleId)) {
      overwrites.push({
        id: t.staffRoleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
        ],
      });
    }

    let channel;
    try {
      channel = await guild.channels.create({
        name: `${labels.channelPrefix}-${String(number).padStart(4, '0')}-${sanitizeName(member.user.username)}`,
        type: ChannelType.GuildText,
        parent: parent.id,
        permissionOverwrites: overwrites,
        topic: `${Noun} de ${member.user.tag} • ${labels.systemName}`,
      });
    } catch (err) {
      console.error(`[${storeKey}] falha ao criar canal:`, err.message);
      return interaction.editReply({
        embeds: [embeds.error(`Não consegui criar o canal do ${noun}. Verifique minhas permissões.`)],
      });
    }

    dbApi.addOpen(guild.id, channel.id, { userId: member.id, number });

    const staffMention = t.staffRoleId ? `<@&${t.staffRoleId}>` : '';
    const welcome = embeds
      .base()
      .setTitle(`${labels.welcomeEmoji || '🎫'} ${Noun} #${String(number).padStart(4, '0')} • ${labels.systemName}`)
      .setDescription(
        labels.welcomeDescription(member) +
          '\n\nQuando o atendimento terminar, use o botão **Fechar** abaixo.',
      )
      .addFields({ name: '👤 Aberto por', value: `${member} \`${member.user.tag}\``, inline: true });

    const controls = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${prefix}:claim`)
        .setLabel('Assumir')
        .setEmoji('🙋')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${prefix}:close`)
        .setLabel('Fechar')
        .setEmoji('🔒')
        .setStyle(ButtonStyle.Danger),
    );

    await channel.send({
      content: `${member} ${staffMention}`.trim(),
      embeds: [welcome],
      components: [controls],
    });

    await sendLog(
      guild,
      embeds
        .base()
        .setTitle(`${labels.welcomeEmoji || '🎫'} ${Noun} aberto`)
        .setColor(0x2ecc71)
        .addFields(
          { name: Noun, value: `#${String(number).padStart(4, '0')} — <#${channel.id}>`, inline: true },
          { name: 'Tipo', value: labels.systemName, inline: true },
          { name: 'Membro', value: `${member} \`${member.user.tag}\``, inline: false },
        )
        .setTimestamp(),
    );

    return interaction.editReply({
      embeds: [embeds.success(`Seu ${noun} foi criado: <#${channel.id}>.`)],
    });
  }

  async function claimTicket(interaction) {
    const guild = interaction.guild;
    if (!isStaff(interaction.member)) {
      return interaction.reply(
        ephemeralPayload({ embeds: [embeds.error(`Apenas a equipe pode assumir ${labels.plural}.`)] }),
      );
    }
    const ticket = dbApi.getOpen(guild.id, interaction.channel.id);
    if (!ticket) {
      return interaction.reply(
        ephemeralPayload({ embeds: [embeds.error(`Este canal não é um ${noun} ativo.`)] }),
      );
    }
    if (ticket.claimedBy) {
      return interaction.reply(
        ephemeralPayload({
          embeds: [embeds.error(`Este ${noun} já foi assumido por <@${ticket.claimedBy}>.`)],
        }),
      );
    }
    dbApi.setClaim(guild.id, interaction.channel.id, interaction.user.id);
    await interaction.reply({
      embeds: [embeds.base().setDescription(`🙋 ${interaction.user} assumiu este atendimento.`)],
    });
  }

  async function askClose(interaction) {
    const guild = interaction.guild;
    const ticket = dbApi.getOpen(guild.id, interaction.channel.id);
    if (!ticket) {
      return interaction.reply(
        ephemeralPayload({ embeds: [embeds.error(`Este canal não é um ${noun} ativo.`)] }),
      );
    }
    const isOwner = ticket.userId === interaction.user.id;
    if (!isOwner && !isStaff(interaction.member)) {
      return interaction.reply(
        ephemeralPayload({
          embeds: [embeds.error(`Apenas quem abriu o ${noun} ou a equipe pode fechá-lo.`)],
        }),
      );
    }
    const confirm = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${prefix}:closeconfirm`)
        .setLabel('Confirmar')
        .setEmoji('🔒')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`${prefix}:closecancel`)
        .setLabel('Cancelar')
        .setStyle(ButtonStyle.Secondary),
    );
    await interaction.reply(
      ephemeralPayload({
        embeds: [
          embeds
            .base()
            .setDescription(
              `Tem certeza que deseja **fechar e apagar** este ${noun}? O histórico será enviado aos logs.`,
            ),
        ],
        components: [confirm],
      }),
    );
  }

  async function cancelClose(interaction) {
    await interaction.update({
      embeds: [embeds.base().setDescription('Fechamento cancelado.')],
      components: [],
    });
  }

  async function buildTranscript(channel) {
    const lines = [];
    let lastId;
    const collected = [];
    for (let i = 0; i < 5; i++) {
      const batch = await channel.messages
        .fetch({ limit: 100, ...(lastId ? { before: lastId } : {}) })
        .catch(() => null);
      if (!batch || batch.size === 0) break;
      collected.push(...batch.values());
      lastId = batch.last().id;
      if (batch.size < 100) break;
    }
    collected.reverse();
    for (const msg of collected) {
      const time = new Date(msg.createdTimestamp).toISOString().replace('T', ' ').slice(0, 19);
      let content = msg.content || '';
      if (msg.embeds.length) content += ` [embed: ${msg.embeds[0].title || 'sem título'}]`;
      if (msg.attachments.size) {
        content += ` [anexos: ${[...msg.attachments.values()].map((a) => a.url).join(', ')}]`;
      }
      lines.push(`[${time}] ${msg.author.tag}: ${content}`.trim());
    }
    return { text: lines.join('\n') || '(sem mensagens)', count: collected.length };
  }

  async function confirmClose(interaction) {
    const guild = interaction.guild;
    const channel = interaction.channel;
    const ticket = dbApi.getOpen(guild.id, channel.id);
    if (!ticket) {
      return interaction.update({
        embeds: [embeds.error(`Este ${noun} já não está mais ativo.`)],
        components: [],
      });
    }

    await interaction.update({
      embeds: [
        embeds.base().setDescription(`🔒 Fechando o ${noun}... o canal será apagado em instantes.`),
      ],
      components: [],
    });

    const transcript = await buildTranscript(channel);
    const durationMin = Math.max(1, Math.round((Date.now() - (ticket.openedAt || Date.now())) / 60000));

    const logEmbed = embeds
      .base()
      .setTitle(`🔒 ${Noun} fechado`)
      .setColor(0xed4245)
      .addFields(
        { name: Noun, value: `#${String(ticket.number || 0).padStart(4, '0')}`, inline: true },
        { name: 'Tipo', value: labels.systemName, inline: true },
        { name: 'Duração', value: `${durationMin} min`, inline: true },
        { name: 'Aberto por', value: `<@${ticket.userId}>`, inline: true },
        { name: 'Fechado por', value: `${interaction.user}`, inline: true },
        { name: 'Mensagens', value: String(transcript.count), inline: true },
      )
      .setTimestamp();

    const file = new AttachmentBuilder(Buffer.from(transcript.text, 'utf8'), {
      name: `transcript-${labels.channelPrefix}-${String(ticket.number || 0).padStart(4, '0')}.txt`,
    });

    await sendLog(guild, logEmbed, [file]);

    dbApi.removeOpen(guild.id, channel.id);
    setTimeout(() => {
      channel.delete(`${Noun} fechado`).catch(() => {});
    }, 3000);
  }

  async function sendLog(guild, embed, files = []) {
    const t = dbApi.get(guild.id);
    if (!t.logChannelId) return;
    const channel = guild.channels.cache.get(t.logChannelId);
    if (!channel) return;
    await channel.send({ embeds: [embed], files }).catch(() => {});
  }

  async function showEditModal(interaction) {
    const p = dbApi.get(interaction.guild.id).panel;
    const modal = new ModalBuilder()
      .setCustomId(`${prefix}:editmodal`)
      .setTitle(`Editar painel • ${labels.systemName}`.slice(0, 45));
    const mk = (id, label, val, style, max, required) =>
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(id)
          .setLabel(label)
          .setStyle(style)
          .setMaxLength(max)
          .setRequired(required)
          .setValue(val || ''),
      );
    modal.addComponents(
      mk('title', 'Título', p.title, TextInputStyle.Short, 200, true),
      mk('description', 'Descrição', p.description, TextInputStyle.Paragraph, 3000, true),
      mk('image', 'URL da imagem (opcional)', p.image, TextInputStyle.Short, 400, false),
    );
    await interaction.showModal(modal);
  }

  async function submitEditModal(interaction) {
    await ackComponent(interaction);
    await dbApi.setPanel(interaction.guild.id, {
      title: interaction.fields.getTextInputValue('title').trim() || labels.defaultTitle,
      description: interaction.fields.getTextInputValue('description').trim(),
      image: interaction.fields.getTextInputValue('image').trim() || null,
    });
    await refreshAdminPanel(interaction, interaction.guild);
  }

  async function handleCommand(interaction) {
    if (!interaction.inGuild()) {
      return ephemeralReply(interaction, 'Este comando só pode ser usado em servidores.');
    }
    if (!hasPermission(interaction.member)) {
      return ephemeralReply(
        interaction,
        `Você precisa da permissão **Gerenciar Canais** para configurar ${labels.systemName}.`,
      );
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    return interaction.editReply(buildPanel(interaction.guild));
  }

  async function syncCommand(client) {
    const commands = await client.application.commands.fetch();
    const existing = commands.find(
      (command) => command.name === SLASH_COMMAND.name && command.type === ApplicationCommandType.ChatInput,
    );
    if (!existing) {
      await client.application.commands.create(SLASH_COMMAND);
      return 'created';
    }
    if (!existing.equals(SLASH_COMMAND, true)) {
      await existing.edit(SLASH_COMMAND);
      return 'updated';
    }
    return 'unchanged';
  }

  async function denyIfNoPerm(interaction) {
    if (hasPermission(interaction.member)) return false;
    await ephemeralReply(
      interaction,
      `Você precisa da permissão **Gerenciar Canais** para configurar ${labels.systemName}.`,
    );
    return true;
  }

  async function handleButton(interaction) {
    const action = interaction.customId.split(':')[1];

    if (action === 'open') {
      await openTicket(interaction);
      return true;
    }
    if (action === 'claim') {
      await claimTicket(interaction);
      return true;
    }
    if (action === 'close') {
      await askClose(interaction);
      return true;
    }
    if (action === 'closeconfirm') {
      await confirmClose(interaction);
      return true;
    }
    if (action === 'closecancel') {
      await cancelClose(interaction);
      return true;
    }

    if (await denyIfNoPerm(interaction)) return true;
    switch (action) {
      case 'refresh':
        await ackComponent(interaction);
        await refreshAdminPanel(interaction, interaction.guild);
        return true;
      case 'editpanel':
        await showEditModal(interaction);
        return true;
      case 'publish':
        await publish(interaction);
        return true;
      default:
        return false;
    }
  }

  async function handleModal(interaction) {
    const action = interaction.customId.split(':')[1];
    if (action === 'editmodal') {
      if (await denyIfNoPerm(interaction)) return true;
      await submitEditModal(interaction);
      return true;
    }
    return false;
  }

  async function handleChannelSelect(interaction) {
    const action = interaction.customId.split(':')[1];
    const map = { setpanel: 'panelChannelId', setcategory: 'categoryId', setlog: 'logChannelId' };
    if (!map[action]) return false;

    await ackComponent(interaction);

    if (!hasPermission(interaction.member)) {
      return interaction.followUp(
        ephemeralPayload({
          embeds: [
            embeds.error(
              `Você precisa da permissão **Gerenciar Canais** para configurar ${labels.systemName}.`,
            ),
          ],
        }),
      );
    }

    await dbApi.setField(interaction.guild.id, map[action], interaction.values[0]);
    await refreshAdminPanel(interaction, interaction.guild);
    return true;
  }

  async function handleRoleSelect(interaction) {
    if (interaction.customId.split(':')[1] !== 'setstaff') return false;

    await ackComponent(interaction);

    if (!hasPermission(interaction.member)) {
      return interaction.followUp(
        ephemeralPayload({
          embeds: [
            embeds.error(
              `Você precisa da permissão **Gerenciar Canais** para configurar ${labels.systemName}.`,
            ),
          ],
        }),
      );
    }

    await dbApi.setField(interaction.guild.id, 'staffRoleId', interaction.values[0]);
    await refreshAdminPanel(interaction, interaction.guild);
    return true;
  }

  return {
    SLASH_COMMAND,
    prefix,
    storeKey,
    commandName,
    defaultStaffRoleId,
    defaultPanel,
    buildPanel,
    buildPublicMessage,
    hasPermission,
    handleCommand,
    handleButton,
    handleModal,
    handleChannelSelect,
    handleRoleSelect,
    syncCommand,
  };
}

module.exports = { createApplicationTicketSystem };
