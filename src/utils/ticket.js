'use strict';

const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder,
  ApplicationCommandType,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  AttachmentBuilder,
} = require('discord.js');
const db = require('../database/db');
const embeds = require('../utils/embeds');
const { brand } = require('../config');

const BANNER_TICKET_PATH = path.join(__dirname, '..', '..', 'public', 'banner-ticket.png');

const TICKET_COMMAND = {
  name: 'ticket',
  description: 'Abre o painel de configuração do sistema de tickets.',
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
    // Interação expirada ou já respondida — evita crash em retry do gateway.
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

/** Atualiza o painel admin sem estourar o timeout de 3s da interação. */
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

function parseEmoji(str) {
  if (!str) return null;
  const m = String(str).match(/<(a?):(\w+):(\d+)>/);
  if (m) return { animated: !!m[1], name: m[2], id: m[3] };
  return str;
}

/** Verifica se o membro é staff do ticket (cargo configurado ou gerencia canais). */
function isStaff(member) {
  const staffRoleId = db.getTicket(member.guild.id).staffRoleId;
  if (staffRoleId && member.roles.cache.has(staffRoleId)) return true;
  return hasPermission(member);
}

// ---------- Painel de configuração (admin) ----------

function channelValue(guild, id) {
  if (!id) return '*não definido*';
  return guild.channels.cache.has(id) ? `<#${id}>` : '*canal apagado*';
}

function buildPanel(guild) {
  const t = db.getTicket(guild.id);

  const ready = t.panelChannelId && t.categoryId;
  const catList = t.categories.map((c) => `${c.emoji} **${c.label}**`).join(' • ');

  const embed = embeds
    .base()
    .setTitle('🎫 Configuração • Tickets')
    .setDescription(
      'Configure o sistema de atendimento. Ao terminar, clique em **Publicar painel** para enviar a mensagem com o menu de categorias.\n\n' +
        (ready
          ? '🟢 Pronto para publicar.'
          : '🟠 Defina ao menos o **canal do painel** e a **categoria dos tickets** antes de publicar.'),
    )
    .addFields(
      { name: '📍 Canal do painel', value: channelValue(guild, t.panelChannelId), inline: true },
      { name: '📁 Categoria dos tickets', value: channelValue(guild, t.categoryId), inline: true },
      { name: '📋 Canal de logs', value: channelValue(guild, t.logChannelId), inline: true },
      {
        name: '🛡️ Cargo da equipe',
        value: t.staffRoleId ? `<@&${t.staffRoleId}>` : '*nenhum (só admins veem os tickets)*',
        inline: false,
      },
      { name: '🗂️ Categorias de atendimento', value: catList || '*nenhuma*' },
    );

  const panelSelect = new ChannelSelectMenuBuilder()
    .setCustomId('tk:setpanel')
    .setPlaceholder('📍 Canal onde fica a mensagem do painel')
    .addChannelTypes(ChannelType.GuildText);

  const catSelect = new ChannelSelectMenuBuilder()
    .setCustomId('tk:setcategory')
    .setPlaceholder('📁 Categoria onde os tickets serão criados')
    .addChannelTypes(ChannelType.GuildCategory);

  const logSelect = new ChannelSelectMenuBuilder()
    .setCustomId('tk:setlog')
    .setPlaceholder('📋 Canal de logs (opcional)')
    .addChannelTypes(ChannelType.GuildText);

  const staffSelect = new RoleSelectMenuBuilder()
    .setCustomId('tk:setstaff')
    .setPlaceholder('🛡️ Cargo da equipe de atendimento')
    .setMaxValues(1);

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('tk:editpanel')
      .setLabel('Editar textos')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('tk:publish')
      .setLabel('Publicar painel')
      .setEmoji('📤')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('tk:refresh')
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

// ---------- Mensagem pública (menu de categorias) ----------

function buildPublicMessage(guild) {
  const t = db.getTicket(guild.id);
  const p = t.panel;
  const files = [];

  const authorIcon =
    brand.icon ||
    guild.iconURL({ extension: 'png', size: 128 }) ||
    undefined;

  const embed = embeds
    .base()
    .setAuthor({ name: p.title || 'Suporte', ...(authorIcon ? { iconURL: authorIcon } : {}) })
    .setDescription(p.description)
    .setFooter({ text: 'Todos os direitos reservados. © Illusion' });

  // Banner local tem prioridade; URL customizada no painel fica como fallback.
  if (fs.existsSync(BANNER_TICKET_PATH)) {
    files.push(new AttachmentBuilder(BANNER_TICKET_PATH, { name: 'banner-ticket.png' }));
    embed.setImage('attachment://banner-ticket.png');
  } else if (p.image) {
    try {
      embed.setImage(p.image);
    } catch {
      /* url inválida, ignora */
    }
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId('tk:open')
    .setPlaceholder(p.placeholder || 'Escolha o tipo de suporte...')
    .addOptions(
      t.categories.slice(0, 25).map((c) => {
        const opt = { label: c.label, value: c.id };
        if (c.description) opt.description = c.description.slice(0, 100);
        const emoji = parseEmoji(c.emoji);
        if (emoji) opt.emoji = emoji;
        return opt;
      }),
    );

  return {
    embeds: [embed],
    files,
    components: [new ActionRowBuilder().addComponents(menu)],
  };
}

async function upsertPublicPanel(channel, guild, previousMessageId, botUserId) {
  const payload = buildPublicMessage(guild);

  // Remove painéis antigos do bot no canal (ex.: publicados antes do messageId existir).
  const recent = await channel.messages.fetch({ limit: 25 }).catch(() => null);
  if (recent) {
    for (const msg of recent.values()) {
      if (msg.author.id !== botUserId) continue;
      if (previousMessageId && msg.id === previousMessageId) continue;
      const isTicketPanel = msg.components.some((row) =>
        row.components.some((component) => component.customId === 'tk:open'),
      );
      if (isTicketPanel) await msg.delete().catch(() => {});
    }
  }

  if (previousMessageId) {
    const oldMessage = await channel.messages.fetch(previousMessageId).catch(() => null);
    if (oldMessage) {
      // Mensagens com anexo (banner) costumam falhar no edit — apaga e reenvia.
      const edited = await oldMessage.edit(payload).catch(() => null);
      if (edited) return edited;
      await oldMessage.delete().catch(() => {});
    }
  }

  return channel.send(payload).catch(() => null);
}

async function publish(interaction) {
  const guild = interaction.guild;
  const t = db.getTicket(guild.id);
  if (!t.panelChannelId) {
    return ephemeralReply(interaction, 'Defina o **canal do painel** antes de publicar.');
  }
  if (!t.categoryId) {
    return ephemeralReply(interaction, 'Defina a **categoria dos tickets** antes de publicar.');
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
      embeds: [embeds.error('Não consegui enviar no canal. Confira minhas permissões de **Enviar Mensagens** lá.')],
    });
  }

  db.setTicketField(guild.id, 'messageId', panelMessage.id);
  const verb = previousMessageId && panelMessage.id === previousMessageId ? 'atualizado' : 'publicado';
  return interaction.editReply({
    embeds: [embeds.success(`Painel de tickets ${verb} em <#${t.panelChannelId}>.`)],
  });
}

// ---------- Abertura de ticket ----------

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
  const t = db.getTicket(guild.id);
  const categoryId = interaction.values[0];
  const category = t.categories.find((c) => c.id === categoryId) || t.categories[0];

  // Já tem um ticket aberto?
  const existing = db.findOpenTicketByUser(guild.id, member.id);
  if (existing && guild.channels.cache.has(existing.channelId)) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error(`Você já tem um ticket aberto: <#${existing.channelId}>. Feche-o antes de abrir outro.`)],
      }),
    );
  }
  if (existing) db.removeOpenTicket(guild.id, existing.channelId); // canal sumiu

  const parent = guild.channels.cache.get(t.categoryId);
  if (!parent) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('A categoria dos tickets não existe mais. Avise a administração.')],
      }),
    );
  }

  const me = guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('Não tenho a permissão **Gerenciar Canais** para criar o ticket.')],
      }),
    );
  }

  await interaction.deferReply(ephemeralPayload({}));

  const number = db.nextTicketNumber(guild.id);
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
      name: `${String(number).padStart(4, '0')}-${sanitizeName(member.user.username)}`,
      type: ChannelType.GuildText,
      parent: parent.id,
      permissionOverwrites: overwrites,
      topic: `Ticket de ${member.user.tag} • ${category.label}`,
    });
  } catch (err) {
    console.error('[ticket] falha ao criar canal:', err.message);
    return interaction.editReply({
      embeds: [embeds.error('Não consegui criar o canal do ticket. Verifique minhas permissões.')],
    });
  }

  db.addOpenTicket(guild.id, channel.id, { userId: member.id, categoryId: category.id, number });

  const staffMention = t.staffRoleId ? `<@&${t.staffRoleId}>` : '';
  const welcome = embeds
    .base()
    .setTitle(`${category.emoji} Ticket #${String(number).padStart(4, '0')} • ${category.label}`)
    .setDescription(
      `Olá ${member}! Descreva com detalhes o que você precisa e a equipe irá te atender em breve.\n\n` +
        'Quando o atendimento terminar, use o botão **Fechar ticket** abaixo.',
    )
    .addFields(
      { name: '👤 Aberto por', value: `${member} \`${member.user.tag}\``, inline: true },
      { name: '🗂️ Categoria', value: category.label, inline: true },
    );

  const controls = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('tk:claim').setLabel('Assumir').setEmoji('🙋').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('tk:close').setLabel('Fechar ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger),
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
      .setTitle('🎫 Ticket aberto')
      .setColor(0x2ecc71)
      .addFields(
        { name: 'Ticket', value: `#${String(number).padStart(4, '0')} — <#${channel.id}>`, inline: true },
        { name: 'Categoria', value: category.label, inline: true },
        { name: 'Membro', value: `${member} \`${member.user.tag}\``, inline: false },
      )
      .setTimestamp(),
  );

  return interaction.editReply({
    embeds: [embeds.success(`Seu ticket foi criado: <#${channel.id}>.`)],
  });
}

// ---------- Assumir ----------

async function claimTicket(interaction) {
  const guild = interaction.guild;
  if (!isStaff(interaction.member)) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('Apenas a equipe pode assumir tickets.')] }),
    );
  }
  const ticket = db.getOpenTicket(guild.id, interaction.channel.id);
  if (!ticket) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('Este canal não é um ticket ativo.')] }),
    );
  }
  if (ticket.claimedBy) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error(`Este ticket já foi assumido por <@${ticket.claimedBy}>.`)],
      }),
    );
  }
  db.setTicketClaim(guild.id, interaction.channel.id, interaction.user.id);
  await interaction.reply({
    embeds: [embeds.base().setDescription(`🙋 ${interaction.user} assumiu este atendimento.`)],
  });
}

// ---------- Fechamento ----------

async function askClose(interaction) {
  const guild = interaction.guild;
  const ticket = db.getOpenTicket(guild.id, interaction.channel.id);
  if (!ticket) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('Este canal não é um ticket ativo.')] }),
    );
  }
  const isOwner = ticket.userId === interaction.user.id;
  if (!isOwner && !isStaff(interaction.member)) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('Apenas quem abriu o ticket ou a equipe pode fechá-lo.')],
      }),
    );
  }
  const confirm = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('tk:closeconfirm').setLabel('Confirmar').setEmoji('🔒').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('tk:closecancel').setLabel('Cancelar').setStyle(ButtonStyle.Secondary),
  );
  await interaction.reply(
    ephemeralPayload({
      embeds: [embeds.base().setDescription('Tem certeza que deseja **fechar e apagar** este ticket? O histórico será enviado aos logs.')],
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
  // Busca em lotes (até ~500 mensagens) do mais recente ao mais antigo
  for (let i = 0; i < 5; i++) {
    const batch = await channel.messages.fetch({ limit: 100, ...(lastId ? { before: lastId } : {}) }).catch(() => null);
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
    if (msg.attachments.size) content += ` [anexos: ${[...msg.attachments.values()].map((a) => a.url).join(', ')}]`;
    lines.push(`[${time}] ${msg.author.tag}: ${content}`.trim());
  }
  return { text: lines.join('\n') || '(sem mensagens)', count: collected.length };
}

async function confirmClose(interaction) {
  const guild = interaction.guild;
  const channel = interaction.channel;
  const ticket = db.getOpenTicket(guild.id, channel.id);
  if (!ticket) {
    return interaction.update({ embeds: [embeds.error('Este ticket já não está mais ativo.')], components: [] });
  }
  const t = db.getTicket(guild.id);
  const category = t.categories.find((c) => c.id === ticket.categoryId);

  await interaction.update({
    embeds: [embeds.base().setDescription('🔒 Fechando o ticket... o canal será apagado em instantes.')],
    components: [],
  });

  const transcript = await buildTranscript(channel);
  const durationMin = Math.max(1, Math.round((Date.now() - (ticket.openedAt || Date.now())) / 60000));

  const logEmbed = embeds
    .base()
    .setTitle('🔒 Ticket fechado')
    .setColor(0xed4245)
    .addFields(
      { name: 'Ticket', value: `#${String(ticket.number || 0).padStart(4, '0')}`, inline: true },
      { name: 'Categoria', value: category ? category.label : ticket.categoryId, inline: true },
      { name: 'Duração', value: `${durationMin} min`, inline: true },
      { name: 'Aberto por', value: `<@${ticket.userId}>`, inline: true },
      { name: 'Fechado por', value: `${interaction.user}`, inline: true },
      { name: 'Mensagens', value: String(transcript.count), inline: true },
    )
    .setTimestamp();

  const file = new AttachmentBuilder(Buffer.from(transcript.text, 'utf8'), {
    name: `transcript-${String(ticket.number || 0).padStart(4, '0')}.txt`,
  });

  await sendLog(guild, logEmbed, [file]);

  db.removeOpenTicket(guild.id, channel.id);
  setTimeout(() => {
    channel.delete('Ticket fechado').catch(() => {});
  }, 3000);
}

// ---------- Logs ----------

async function sendLog(guild, embed, files = []) {
  const t = db.getTicket(guild.id);
  if (!t.logChannelId) return;
  const channel = guild.channels.cache.get(t.logChannelId);
  if (!channel) return;
  await channel.send({ embeds: [embed], files }).catch(() => {});
}

// ---------- Modal de edição do painel ----------

async function showEditModal(interaction) {
  const p = db.getTicket(interaction.guild.id).panel;
  const modal = new ModalBuilder().setCustomId('tk:editmodal').setTitle('Editar painel de tickets');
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
    mk('placeholder', 'Texto do menu', p.placeholder, TextInputStyle.Short, 100, true),
    mk('image', 'URL da imagem (opcional)', p.image, TextInputStyle.Short, 400, false),
  );
  await interaction.showModal(modal);
}

async function submitEditModal(interaction) {
  await ackComponent(interaction);
  await db.setTicketPanel(interaction.guild.id, {
    title: interaction.fields.getTextInputValue('title').trim() || 'Suporte',
    description: interaction.fields.getTextInputValue('description').trim(),
    placeholder:
      interaction.fields.getTextInputValue('placeholder').trim() || 'Escolha o tipo de suporte...',
    image: interaction.fields.getTextInputValue('image').trim() || null,
  });
  await refreshAdminPanel(interaction, interaction.guild);
}

// ---------- Slash command ----------

async function handleCommand(interaction) {
  if (!interaction.inGuild()) {
    return ephemeralReply(interaction, 'Este comando só pode ser usado em servidores.');
  }
  if (!hasPermission(interaction.member)) {
    return ephemeralReply(interaction, 'Você precisa da permissão **Gerenciar Canais** para configurar os tickets.');
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  return interaction.editReply(buildPanel(interaction.guild));
}

async function syncCommand(client) {
  const commands = await client.application.commands.fetch();
  const existing = commands.find(
    (command) => command.name === TICKET_COMMAND.name && command.type === ApplicationCommandType.ChatInput,
  );
  if (!existing) {
    await client.application.commands.create(TICKET_COMMAND);
    return 'created';
  }
  if (!existing.equals(TICKET_COMMAND, true)) {
    await existing.edit(TICKET_COMMAND);
    return 'updated';
  }
  return 'unchanged';
}

// ---------- Roteamento tk:* ----------

async function denyIfNoPerm(interaction) {
  if (hasPermission(interaction.member)) return false;
  await ephemeralReply(interaction, 'Você precisa da permissão **Gerenciar Canais** para configurar os tickets.');
  return true;
}

async function handleButton(interaction) {
  const action = interaction.customId.split(':')[1];

  // Ações dentro de um ticket (membro/staff)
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

  // Ações administrativas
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
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Canais** para configurar os tickets.')],
      }),
    );
  }

  await db.setTicketField(interaction.guild.id, map[action], interaction.values[0]);
  await refreshAdminPanel(interaction, interaction.guild);
  return true;
}

async function handleRoleSelect(interaction) {
  if (interaction.customId.split(':')[1] !== 'setstaff') return false;

  await ackComponent(interaction);

  if (!hasPermission(interaction.member)) {
    return interaction.followUp(
      ephemeralPayload({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Canais** para configurar os tickets.')],
      }),
    );
  }

  await db.setTicketField(interaction.guild.id, 'staffRoleId', interaction.values[0]);
  await refreshAdminPanel(interaction, interaction.guild);
  return true;
}

async function handleSelect(interaction) {
  if (interaction.customId === 'tk:open') {
    await openTicket(interaction);
    return true;
  }
  return false;
}

module.exports = {
  TICKET_COMMAND,
  buildPanel,
  buildPublicMessage,
  hasPermission,
  handleCommand,
  handleButton,
  handleModal,
  handleChannelSelect,
  handleRoleSelect,
  handleSelect,
  syncCommand,
};
