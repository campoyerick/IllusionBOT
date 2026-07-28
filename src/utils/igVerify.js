'use strict';

const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder,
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
  PresenceUpdateStatus,
} = require('discord.js');
const db = require('../database/db');
const embeds = require('../utils/embeds');
const { brand } = require('../config');

const BANNER_PATH = path.join(__dirname, '..', '..', 'public', 'banner-verificar.png');
const PREFIX = 'igv';
const ONLINE_STATUSES = new Set([
  PresenceUpdateStatus.Online,
  PresenceUpdateStatus.Idle,
  PresenceUpdateStatus.DoNotDisturb,
  'online',
  'idle',
  'dnd',
]);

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

function channelValue(guild, id) {
  if (!id) return '*não definido*';
  return guild.channels.cache.has(id) ? `<#${id}>` : '*canal apagado*';
}

function roleValue(guild, id) {
  if (!id) return '*não definido*';
  return guild.roles.cache.has(id) ? `<@&${id}>` : '*cargo apagado*';
}

function isVerifierStaff(member) {
  const v = db.getIgVerify(member.guild.id);
  if (v.verifierRoleId && member.roles.cache.has(v.verifierRoleId)) return true;
  return hasPermission(member);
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

/** Membros online com o cargo de verificador (até 25). */
async function getOnlineVerifiers(guild) {
  const v = db.getIgVerify(guild.id);
  if (!v.verifierRoleId) return [];

  const role = guild.roles.cache.get(v.verifierRoleId);
  if (!role) return [];

  // Garante cache de membros do cargo.
  if (role.members.size === 0) {
    await guild.members.fetch().catch(() => null);
  }

  const withRole = [...role.members.values()].filter((m) => !m.user.bot);
  const online = [];
  let unknownPresence = 0;

  for (const member of withRole) {
    const status = member.presence?.status;
    if (!status) {
      unknownPresence += 1;
      continue;
    }
    if (ONLINE_STATUSES.has(status)) online.push(member);
  }

  // Sem dados de presença (intent desligado / cache vazio): lista todos do cargo.
  const list =
    online.length > 0
      ? online
      : unknownPresence === withRole.length && withRole.length > 0
        ? withRole
        : online;

  return list
    .slice(0, 25)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' }));
}

function formatVerifierMentions(verifiers) {
  if (!verifiers.length) return '*Nenhum verificador online no momento.*';
  return verifiers.map((m) => `<@${m.id}>`).join(' | ');
}

// ---------- Painel admin (aba verificação) ----------

function buildVerifyAdminPanel(guild) {
  const v = db.getIgVerify(guild.id);
  const ready = v.panelChannelId && v.categoryId && v.verifierRoleId && v.verifiedRoleId;

  const embed = embeds
    .base()
    .setTitle('✅ Configuração • Verificação Instagram')
    .setDescription(
      'Configure o canal de verificação (estilo ticket, separado do suporte).\n' +
        'No painel público, só aparecem staffs **online** com o cargo de verificador.\n\n' +
        (ready
          ? '🟢 Pronto para publicar.'
          : '🟠 Defina o **canal do painel**, a **categoria**, o cargo **Verificador** e o cargo **Verificado**.'),
    )
    .addFields(
      { name: '📍 Canal do painel', value: channelValue(guild, v.panelChannelId), inline: true },
      { name: '📁 Categoria', value: channelValue(guild, v.categoryId), inline: true },
      { name: '📋 Logs', value: channelValue(guild, v.logChannelId), inline: true },
      { name: '✅ Cargo Verificado', value: roleValue(guild, v.verifiedRoleId), inline: true },
      { name: '🛡️ Cargo Verificador', value: roleValue(guild, v.verifierRoleId), inline: true },
      {
        name: '🎫 Abertos',
        value: String(Object.keys(v.open || {}).length),
        inline: true,
      },
    );

  const panelSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setpanel`)
    .setPlaceholder('📍 Canal onde fica o painel de verificação')
    .addChannelTypes(ChannelType.GuildText);

  const catSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setcategory`)
    .setPlaceholder('📁 Categoria dos canais de verificação')
    .addChannelTypes(ChannelType.GuildCategory);

  const logSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setlog`)
    .setPlaceholder('📋 Canal de logs (opcional)')
    .addChannelTypes(ChannelType.GuildText);

  const rolePick = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:pickrole`)
    .setPlaceholder('🎭 Configurar um cargo...')
    .addOptions(
      {
        label: 'Cargo Verificado',
        value: 'verifiedRoleId',
        description: 'Quem pode postar no canal de Instagram',
        emoji: '✅',
      },
      {
        label: 'Cargo Verificador',
        value: 'verifierRoleId',
        description: 'Staffs que aparecem no menu (se online)',
        emoji: '🛡️',
      },
    );

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:editpanel`)
      .setLabel('Editar textos')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:publish`)
      .setLabel('Publicar painel')
      .setEmoji('📤')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:refreshlist`)
      .setLabel('Atualizar lista')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('ig:page:posts')
      .setLabel('Voltar')
      .setEmoji('◀️')
      .setStyle(ButtonStyle.Primary),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(panelSelect),
      new ActionRowBuilder().addComponents(catSelect),
      new ActionRowBuilder().addComponents(logSelect),
      new ActionRowBuilder().addComponents(rolePick),
      buttons,
    ],
  };
}

async function refreshVerifyAdminPanel(interaction, guild) {
  const payload = buildVerifyAdminPanel(guild);
  if (interaction.deferred || interaction.replied) return interaction.editReply(payload);
  return interaction.update(payload);
}

// ---------- Painel público ----------

async function buildPublicMessage(guild) {
  const v = db.getIgVerify(guild.id);
  const p = v.panel;
  const verifiers = await getOnlineVerifiers(guild);
  const files = [];

  const description = String(p.description || '')
    .replace(/\{\{verifiers\}\}/gi, formatVerifierMentions(verifiers))
    .slice(0, 4096);

  const authorIcon =
    brand.icon || guild.iconURL({ extension: 'png', size: 128 }) || undefined;

  const embed = embeds
    .base()
    .setAuthor({ name: p.title || 'Verificação', ...(authorIcon ? { iconURL: authorIcon } : {}) })
    .setDescription(description)
    .setFooter({ text: 'Todos os direitos reservados. © Illusion' });

  if (fs.existsSync(BANNER_PATH)) {
    files.push(new AttachmentBuilder(BANNER_PATH, { name: 'banner-verificar.png' }));
    embed.setImage('attachment://banner-verificar.png');
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:open`)
    .setPlaceholder(p.placeholder || 'Selecione um verificador...')
    .setDisabled(verifiers.length === 0);

  const dot = parseEmoji(db.VERIFIER_DOT_EMOJI);
  if (verifiers.length === 0) {
    menu.addOptions({
      label: 'Nenhum verificador online',
      value: 'none',
      description: 'Tente novamente mais tarde',
    });
  } else {
    menu.addOptions(
      verifiers.map((m) => {
        const opt = {
          label: m.displayName.slice(0, 100),
          value: m.id,
        };
        if (dot) opt.emoji = dot;
        return opt;
      }),
    );
  }

  return {
    embeds: [embed],
    files,
    components: [new ActionRowBuilder().addComponents(menu)],
  };
}

async function upsertPublicPanel(channel, guild, previousMessageId, botUserId) {
  const payload = await buildPublicMessage(guild);

  const recent = await channel.messages.fetch({ limit: 25 }).catch(() => null);
  if (recent) {
    for (const msg of recent.values()) {
      if (msg.author.id !== botUserId) continue;
      if (previousMessageId && msg.id === previousMessageId) continue;
      const isVerifyPanel = msg.components.some((row) =>
        row.components.some((component) => component.customId === `${PREFIX}:open`),
      );
      if (isVerifyPanel) await msg.delete().catch(() => {});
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

async function refreshPublicPanel(guild) {
  const v = db.getIgVerify(guild.id);
  if (!v.panelChannelId || !v.messageId) return null;
  const channel = guild.channels.cache.get(v.panelChannelId);
  if (!channel) return null;
  const msg = await upsertPublicPanel(channel, guild, v.messageId, guild.client.user.id);
  if (msg && msg.id !== v.messageId) db.setIgVerifyField(guild.id, 'messageId', msg.id);
  return msg;
}

async function publish(interaction) {
  const guild = interaction.guild;
  const v = db.getIgVerify(guild.id);

  if (!v.panelChannelId) return ephemeralReply(interaction, 'Defina o **canal do painel** antes de publicar.');
  if (!v.categoryId) return ephemeralReply(interaction, 'Defina a **categoria** antes de publicar.');
  if (!v.verifierRoleId) return ephemeralReply(interaction, 'Defina o **cargo Verificador** antes de publicar.');
  if (!v.verifiedRoleId) return ephemeralReply(interaction, 'Defina o **cargo Verificado** antes de publicar.');

  const channel = guild.channels.cache.get(v.panelChannelId);
  if (!channel) return ephemeralReply(interaction, 'O canal do painel não existe mais. Selecione outro.');

  await interaction.deferReply(ephemeralPayload({}));

  const previousMessageId = v.messageId;
  const panelMessage = await upsertPublicPanel(channel, guild, previousMessageId, guild.client.user.id);
  if (!panelMessage) {
    return interaction.editReply({
      embeds: [embeds.error('Não consegui enviar no canal. Confira minhas permissões de **Enviar Mensagens** lá.')],
    });
  }

  db.setIgVerifyField(guild.id, 'messageId', panelMessage.id);
  const verb = previousMessageId && panelMessage.id === previousMessageId ? 'atualizado' : 'publicado';
  return interaction.editReply({
    embeds: [embeds.success(`Painel de verificação ${verb} em <#${v.panelChannelId}>.`)],
  });
}

// ---------- Abrir verificação ----------

async function openVerify(interaction) {
  const guild = interaction.guild;
  const member = interaction.member;
  const v = db.getIgVerify(guild.id);
  const verifierId = interaction.values[0];

  if (verifierId === 'none') {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('Nenhum verificador está online agora. Tente novamente em instantes.')],
      }),
    );
  }

  if (v.verifiedRoleId && member.roles.cache.has(v.verifiedRoleId)) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('Você já está verificado e pode postar no canal de Instagram.')],
      }),
    );
  }

  const existing = db.findOpenIgVerifyByUser(guild.id, member.id);
  if (existing && guild.channels.cache.has(existing.channelId)) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [
          embeds.error(
            `Você já tem uma verificação aberta: <#${existing.channelId}>. Feche-a antes de abrir outra.`,
          ),
        ],
      }),
    );
  }
  if (existing) db.removeOpenIgVerify(guild.id, existing.channelId);

  const verifier = await guild.members.fetch(verifierId).catch(() => null);
  if (!verifier || (v.verifierRoleId && !verifier.roles.cache.has(v.verifierRoleId))) {
    await refreshPublicPanel(guild).catch(() => null);
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('Esse verificador não está mais disponível. Escolha outro na lista atualizada.')],
      }),
    );
  }

  const parent = guild.channels.cache.get(v.categoryId);
  if (!parent) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('A categoria de verificação não existe mais. Avise a administração.')],
      }),
    );
  }

  const me = guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('Não tenho a permissão **Gerenciar Canais** para criar a verificação.')],
      }),
    );
  }

  await interaction.deferReply(ephemeralPayload({}));

  const number = db.nextIgVerifyNumber(guild.id);
  const channelAllow = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.AttachFiles,
  ];

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: member.id, allow: channelAllow },
    { id: verifier.id, allow: channelAllow },
    {
      id: me.id,
      allow: [
        ...channelAllow,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageMessages,
      ],
    },
  ];

  let channel;
  try {
    channel = await guild.channels.create({
      name: `verif-${String(number).padStart(4, '0')}-${sanitizeName(member.user.username)}`,
      type: ChannelType.GuildText,
      parent: parent.id,
      permissionOverwrites: overwrites,
      topic: `Verificação Instagram • ${member.user.tag} → ${verifier.user.tag}`,
    });
  } catch (err) {
    console.error('[igVerify] falha ao criar canal:', err.message);
    return interaction.editReply({
      embeds: [embeds.error('Não consegui criar o canal de verificação. Verifique minhas permissões.')],
    });
  }

  db.addOpenIgVerify(guild.id, channel.id, {
    userId: member.id,
    verifierId: verifier.id,
    number,
  });

  const welcome = embeds
    .base()
    .setTitle(`✅ Verificação #${String(number).padStart(4, '0')}`)
    .setDescription(
      `Olá ${member}! Você escolheu ${verifier} para te verificar.\n\n` +
        'Envie uma **foto original do seu rosto** aqui. Somente você, o verificador e a administração têm acesso a este canal.\n\n' +
        'Quando a verificação for concluída, o verificador usará o botão **Aprovar**.',
    )
    .addFields(
      { name: '👤 Membro', value: `${member} \`${member.user.tag}\``, inline: true },
      { name: '🛡️ Verificador', value: `${verifier}`, inline: true },
    );

  const controls = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:approve`)
      .setLabel('Aprovar')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:close`)
      .setLabel('Fechar')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger),
  );

  await channel.send({
    content: `${member} ${verifier}`,
    embeds: [welcome],
    components: [controls],
  });

  await sendLog(
    guild,
    embeds
      .base()
      .setTitle('✅ Verificação aberta')
      .setColor(0x2ecc71)
      .addFields(
        { name: 'Canal', value: `#${String(number).padStart(4, '0')} — <#${channel.id}>`, inline: true },
        { name: 'Membro', value: `${member} \`${member.user.tag}\``, inline: true },
        { name: 'Verificador', value: `${verifier}`, inline: true },
      )
      .setTimestamp(),
  );

  await refreshPublicPanel(guild).catch(() => null);

  return interaction.editReply({
    embeds: [embeds.success(`Sua verificação foi criada: <#${channel.id}>.`)],
  });
}

// ---------- Aprovar / Fechar ----------

async function approveVerify(interaction) {
  const guild = interaction.guild;
  const ticket = db.getOpenIgVerify(guild.id, interaction.channel.id);
  if (!ticket) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('Este canal não é uma verificação ativa.')] }),
    );
  }

  const isAssigned = ticket.verifierId === interaction.user.id;
  if (!isAssigned && !isVerifierStaff(interaction.member)) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('Apenas o verificador escolhido (ou a equipe) pode aprovar.')] }),
    );
  }

  const v = db.getIgVerify(guild.id);
  if (!v.verifiedRoleId || !guild.roles.cache.has(v.verifiedRoleId)) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('O cargo **Verificado** não está configurado corretamente.')] }),
    );
  }

  const target = await guild.members.fetch(ticket.userId).catch(() => null);
  if (!target) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('O membro não está mais no servidor.')] }),
    );
  }

  await interaction.deferReply();

  try {
    await target.roles.add(v.verifiedRoleId, `Verificação Instagram por ${interaction.user.tag}`);
  } catch (err) {
    console.error('[igVerify] falha ao dar cargo:', err.message);
    return interaction.editReply({
      embeds: [embeds.error('Não consegui atribuir o cargo. Verifique a hierarquia e minhas permissões.')],
    });
  }

  await interaction.editReply({
    embeds: [
      embeds.success(
        `${target} foi **verificado** por ${interaction.user}!\nO canal será fechado em alguns segundos.`,
      ),
    ],
  });

  await sendLog(
    guild,
    embeds
      .base()
      .setTitle('✅ Verificação aprovada')
      .setColor(0x2ecc71)
      .addFields(
        { name: 'Verificação', value: `#${String(ticket.number || 0).padStart(4, '0')}`, inline: true },
        { name: 'Membro', value: `${target} \`${target.user.tag}\``, inline: true },
        { name: 'Aprovado por', value: `${interaction.user}`, inline: true },
      )
      .setTimestamp(),
  );

  const channel = interaction.channel;
  db.removeOpenIgVerify(guild.id, channel.id);
  await refreshPublicPanel(guild).catch(() => null);

  setTimeout(() => {
    channel.delete('Verificação aprovada').catch(() => {});
  }, 5000);
}

async function askClose(interaction) {
  const ticket = db.getOpenIgVerify(interaction.guild.id, interaction.channel.id);
  if (!ticket) {
    return interaction.reply(
      ephemeralPayload({ embeds: [embeds.error('Este canal não é uma verificação ativa.')] }),
    );
  }
  const isOwner = ticket.userId === interaction.user.id;
  const isAssigned = ticket.verifierId === interaction.user.id;
  if (!isOwner && !isAssigned && !isVerifierStaff(interaction.member)) {
    return interaction.reply(
      ephemeralPayload({
        embeds: [embeds.error('Apenas quem abriu, o verificador ou a equipe podem fechar.')],
      }),
    );
  }

  const confirm = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:closeconfirm`)
      .setLabel('Confirmar')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:closecancel`)
      .setLabel('Cancelar')
      .setStyle(ButtonStyle.Secondary),
  );

  await interaction.reply(
    ephemeralPayload({
      embeds: [
        embeds
          .base()
          .setDescription('Tem certeza que deseja **fechar e apagar** esta verificação? O histórico será enviado aos logs.'),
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
  const ticket = db.getOpenIgVerify(guild.id, channel.id);
  if (!ticket) {
    return interaction.update({
      embeds: [embeds.error('Esta verificação já não está mais ativa.')],
      components: [],
    });
  }

  await interaction.update({
    embeds: [embeds.base().setDescription('🔒 Fechando a verificação... o canal será apagado em instantes.')],
    components: [],
  });

  const transcript = await buildTranscript(channel);
  const durationMin = Math.max(1, Math.round((Date.now() - (ticket.openedAt || Date.now())) / 60000));

  const logEmbed = embeds
    .base()
    .setTitle('🔒 Verificação fechada')
    .setColor(0xed4245)
    .addFields(
      { name: 'Verificação', value: `#${String(ticket.number || 0).padStart(4, '0')}`, inline: true },
      { name: 'Duração', value: `${durationMin} min`, inline: true },
      { name: 'Mensagens', value: String(transcript.count), inline: true },
      { name: 'Aberto por', value: `<@${ticket.userId}>`, inline: true },
      { name: 'Verificador', value: `<@${ticket.verifierId}>`, inline: true },
      { name: 'Fechado por', value: `${interaction.user}`, inline: true },
    )
    .setTimestamp();

  const file = new AttachmentBuilder(Buffer.from(transcript.text, 'utf8'), {
    name: `verif-${String(ticket.number || 0).padStart(4, '0')}.txt`,
  });

  await sendLog(guild, logEmbed, [file]);
  db.removeOpenIgVerify(guild.id, channel.id);
  await refreshPublicPanel(guild).catch(() => null);

  setTimeout(() => {
    channel.delete('Verificação fechada').catch(() => {});
  }, 3000);
}

async function sendLog(guild, embed, files = []) {
  const v = db.getIgVerify(guild.id);
  if (!v.logChannelId) return;
  const channel = guild.channels.cache.get(v.logChannelId);
  if (!channel) return;
  await channel.send({ embeds: [embed], files }).catch(() => {});
}

async function showEditModal(interaction) {
  const p = db.getIgVerify(interaction.guild.id).panel;
  const modal = new ModalBuilder().setCustomId(`${PREFIX}:editmodal`).setTitle('Editar painel de verificação');
  const mk = (id, label, val, style, max, required) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setStyle(style)
        .setMaxLength(max)
        .setRequired(required)
        .setValue((val || '').slice(0, max)),
    );
  modal.addComponents(
    mk('title', 'Título', p.title, TextInputStyle.Short, 200, true),
    mk(
      'description',
      'Descrição (use {{verifiers}} na lista)',
      p.description,
      TextInputStyle.Paragraph,
      3000,
      true,
    ),
    mk('placeholder', 'Texto do menu', p.placeholder, TextInputStyle.Short, 100, true),
  );
  await interaction.showModal(modal);
}

async function submitEditModal(interaction) {
  await ackComponent(interaction);
  await db.setIgVerifyPanel(interaction.guild.id, {
    title: interaction.fields.getTextInputValue('title').trim() || 'Verificação',
    description: interaction.fields.getTextInputValue('description').trim(),
    placeholder:
      interaction.fields.getTextInputValue('placeholder').trim() || 'Selecione um verificador...',
  });
  await refreshVerifyAdminPanel(interaction, interaction.guild);
}

async function denyIfNoPerm(interaction) {
  if (hasPermission(interaction.member)) return false;
  await ephemeralReply(interaction, 'Você precisa da permissão **Gerenciar Canais** para configurar a verificação.');
  return true;
}

async function handleButton(interaction) {
  const action = interaction.customId.split(':')[1];

  if (action === 'approve') {
    await approveVerify(interaction);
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
    case 'editpanel':
      await showEditModal(interaction);
      return true;
    case 'publish':
      await publish(interaction);
      return true;
    case 'refreshlist': {
      await ackComponent(interaction);
      await refreshPublicPanel(interaction.guild).catch(() => null);
      await refreshVerifyAdminPanel(interaction, interaction.guild);
      if (!interaction.replied && !interaction.deferred) return true;
      await interaction.followUp(
        ephemeralPayload({
          embeds: [embeds.success('Lista de verificadores online atualizada no painel público.')],
        }),
      ).catch(() => null);
      return true;
    }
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
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Canais** para configurar a verificação.')],
      }),
    );
  }

  await db.setIgVerifyField(interaction.guild.id, map[action], interaction.values[0]);
  await refreshVerifyAdminPanel(interaction, interaction.guild);
  return true;
}

async function handleStringSelect(interaction) {
  const action = interaction.customId.split(':')[1];

  if (action === 'open') {
    await openVerify(interaction);
    return true;
  }

  if (action !== 'pickrole') return false;
  if (await denyIfNoPerm(interaction)) return true;

  const key = interaction.values[0];
  const labels = {
    verifiedRoleId: 'Cargo Verificado',
    verifierRoleId: 'Cargo Verificador',
  };
  if (!labels[key]) return true;

  const roleSelect = new RoleSelectMenuBuilder()
    .setCustomId(`${PREFIX}:setrole:${key}`)
    .setPlaceholder(`Escolha o ${labels[key]}`)
    .setMaxValues(1);

  await interaction.reply(
    ephemeralPayload({
      embeds: [embeds.base().setDescription(`Selecione qual cargo será o **${labels[key]}**.`)],
      components: [new ActionRowBuilder().addComponents(roleSelect)],
    }),
  );
  return true;
}

async function handleRoleSelect(interaction) {
  const parts = interaction.customId.split(':');
  if (parts[1] !== 'setrole') return false;
  if (await denyIfNoPerm(interaction)) return true;

  const key = parts[2];
  if (key !== 'verifiedRoleId' && key !== 'verifierRoleId') return true;

  await db.setIgVerifyField(interaction.guild.id, key, interaction.values[0]);
  await interaction.update({
    embeds: [embeds.success(`Cargo atualizado: <@&${interaction.values[0]}>.`)],
    components: [],
  });
  return true;
}

/** Atualiza painéis públicos de todos os guilds (lista online). */
async function refreshAllPanels(client) {
  for (const guild of client.guilds.cache.values()) {
    const v = db.getIgVerify(guild.id);
    if (!v.panelChannelId || !v.messageId) continue;
    await refreshPublicPanel(guild).catch((err) => {
      console.warn(`[igVerify] refresh ${guild.id}:`, err.message);
    });
  }
}

function startPanelRefresher(client) {
  const tick = () => {
    refreshAllPanels(client).catch(() => {});
  };
  // Primeira atualização após 30s; depois a cada 3 min.
  setTimeout(tick, 30_000);
  setInterval(tick, 3 * 60_000);
}

module.exports = {
  PREFIX,
  buildVerifyAdminPanel,
  buildPublicMessage,
  refreshPublicPanel,
  refreshAllPanels,
  startPanelRefresher,
  getOnlineVerifiers,
  hasPermission,
  handleButton,
  handleModal,
  handleChannelSelect,
  handleStringSelect,
  handleRoleSelect,
};
