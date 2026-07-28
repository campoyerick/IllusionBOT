'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  UserSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
  PermissionFlagsBits,
} = require('discord.js');
const db = require('../database/db');
const embeds = require('../utils/embeds');
const canvas = require('../utils/canvas');

const MAX_LEN = 500;
const FLOW_TTL = 5 * 60 * 1000; // 5 min para completar o fluxo
const APPROVAL_ROLE_ID = '1527359101552558121'; // cargo que aprova os Tellonym

function hasPermission(member) {
  return (
    member.permissions.has(PermissionFlagsBits.ManageGuild) ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  );
}

function jumpUrl(guildId, channelId, messageId) {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

// ---------- Painel de configuração ----------

function buildPanel(guild) {
  const channelId = db.getTnyChannel(guild.id);
  const embed = embeds
    .base()
    .setTitle('💌 Configuração • Tellonym')
    .setDescription(
      'Escolha o canal onde as mensagens do **Tellonym** serão postadas.\n' +
        'Os membros enviam com `!tellonym` e escolhem o destinatário em um menu privado.\n' +
        'Podem enviar **anônimo** ou **com o nome**, e também **para ninguém** (mural anônimo).',
    )
    .addFields({
      name: '📍 Canal do Tellonym',
      value: channelId ? `<#${channelId}>` : '*nenhum — selecione abaixo*',
    });

  const select = new ChannelSelectMenuBuilder()
    .setCustomId('tny:setchannel')
    .setPlaceholder('📍 Canal onde as mensagens serão postadas')
    .addChannelTypes(ChannelType.GuildText);

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] };
}

async function handleChannelSelect(interaction) {
  if (interaction.customId !== 'tny:setchannel') return false;
  if (!hasPermission(interaction.member)) {
    return interaction.reply({
      embeds: [embeds.error('Você precisa da permissão **Gerenciar Servidor** para isso.')],
      ephemeral: true,
    });
  }
  db.setTnyChannel(interaction.guild.id, interaction.values[0]);
  await interaction.update(buildPanel(interaction.guild));
  return true;
}

// ---------- Estado do fluxo de envio ----------
// pending: id -> { senderId, targetId(nullable), text(nullable), timeout }

const pending = new Map();

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function schedule(id) {
  const data = pending.get(id);
  if (!data) return;
  if (data.timeout) clearTimeout(data.timeout);
  data.timeout = setTimeout(() => pending.delete(id), FLOW_TTL);
}

// ---------- Início do fluxo (comando !tellonym) ----------

/** Posta um starter público com botão que abre o formulário efêmero. */
async function startPanel(message) {
  const guildId = message.guild.id;
  if (!db.getTnyChannel(guildId)) {
    return message.reply({
      embeds: [embeds.error('O canal do Tellonym ainda não foi configurado. Peça a um administrador para usar `!tellonymmod`.')],
    });
  }

  const embed = embeds
    .base()
    .setTitle('💌 Tellonym')
    .setDescription(
      'Envie uma mensagem **anônima** ou **com seu nome** para alguém — ou para **ninguém** (mural anônimo).\n\n' +
        'Clique abaixo para começar. O destinatário e a mensagem ficam **privados** só para você.',
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('tny:start')
      .setLabel('Enviar Tellonym')
      .setEmoji('💌')
      .setStyle(ButtonStyle.Primary),
  );

  await message.channel.send({ embeds: [embed], components: [row] }).catch(() => {});
  await message.delete().catch(() => {});
}

/** Botão "Enviar Tellonym" → abre o seletor efêmero. */
async function handleStart(interaction) {
  if (!db.getTnyChannel(interaction.guild.id)) {
    return interaction.reply({
      embeds: [embeds.error('O canal do Tellonym não está configurado.')],
      ephemeral: true,
    });
  }

  const id = makeId();
  pending.set(id, { senderId: interaction.user.id, targetId: null, text: null, timeout: null });
  schedule(id);

  const embed = embeds
    .base()
    .setTitle('💌 Para quem?')
    .setDescription(
      'Escolha uma pessoa no menu abaixo, ou clique em **Para ninguém** para postar no mural anônimo.',
    );

  const rows = [
    new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`tny:pickuser:${id}`)
        .setPlaceholder('👤 Escolha o destinatário')
        .setMinValues(1)
        .setMaxValues(1),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`tny:none:${id}`)
        .setLabel('Para ninguém (mural)')
        .setEmoji('🌫️')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];

  await interaction.reply({ embeds: [embed], components: rows, ephemeral: true });
}

/** Seleção de usuário → valida e abre o modal da mensagem. */
async function handleUserSelect(interaction) {
  const parts = interaction.customId.split(':'); // tny:pickuser:<id>
  if (parts[1] !== 'pickuser') return false;
  const id = parts[2];
  const data = pending.get(id);
  if (!data || interaction.user.id !== data.senderId) {
    return interaction.reply({
      embeds: [embeds.error('Este formulário expirou. Use `!tellonym` novamente.')],
      ephemeral: true,
    });
  }

  const targetId = interaction.values[0];
  if (targetId === interaction.user.id) {
    return interaction.reply({ embeds: [embeds.error('Você não pode enviar para si mesmo.')], ephemeral: true });
  }
  const targetMember = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!targetMember) {
    return interaction.reply({ embeds: [embeds.error('Esse membro não está no servidor.')], ephemeral: true });
  }
  if (targetMember.user.bot) {
    return interaction.reply({ embeds: [embeds.error('Você não pode enviar para um bot.')], ephemeral: true });
  }

  data.targetId = targetId;
  schedule(id);
  await showMessageModal(interaction, id);
  return true;
}

/** Botão "Para ninguém" → abre o modal da mensagem. */
async function handleNone(interaction, id) {
  const data = pending.get(id);
  if (!data || interaction.user.id !== data.senderId) {
    return interaction.reply({
      embeds: [embeds.error('Este formulário expirou. Use `!tellonym` novamente.')],
      ephemeral: true,
    });
  }
  data.targetId = null;
  schedule(id);
  await showMessageModal(interaction, id);
}

async function showMessageModal(interaction, id) {
  const modal = new ModalBuilder().setCustomId(`tny:msg:${id}`).setTitle('Escreva sua mensagem');
  const input = new TextInputBuilder()
    .setCustomId('text')
    .setLabel('Mensagem')
    .setPlaceholder('Digite aqui...')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(MAX_LEN)
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

/** Modal enviado → guarda texto e mostra confirmação anônimo/nome. */
async function handleMessageModal(interaction, id) {
  const data = pending.get(id);
  if (!data || interaction.user.id !== data.senderId) {
    return interaction.reply({
      embeds: [embeds.error('Este formulário expirou. Use `!tellonym` novamente.')],
      ephemeral: true,
    });
  }

  const text = interaction.fields.getTextInputValue('text').replace(/\s+/g, ' ').trim();
  if (!text) {
    return interaction.reply({ embeds: [embeds.error('A mensagem não pode ficar vazia.')], ephemeral: true });
  }
  data.text = text;
  schedule(id);

  const toLine = data.targetId ? `Para: <@${data.targetId}>` : 'Para: **ninguém** (mural anônimo)';
  const embed = embeds
    .base()
    .setTitle('💌 Como deseja enviar?')
    .setDescription(`${toLine}\n\n> ${text.slice(0, 300)}\n\nEscolha abaixo.`);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`tny:go:anon:${id}`).setLabel('Enviar anônimo').setEmoji('🕵️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`tny:go:named:${id}`).setLabel('Enviar com meu nome').setEmoji('🙋').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`tny:go:cancel:${id}`).setLabel('Cancelar').setEmoji('✖️').setStyle(ButtonStyle.Secondary),
  );

  await interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
}

/** Confirmação final → posta o card. */
async function handleGo(interaction, mode, id) {
  const data = pending.get(id);
  if (!data || interaction.user.id !== data.senderId) {
    return interaction.update({
      embeds: [embeds.error('Este formulário expirou. Use `!tellonym` novamente.')],
      components: [],
    });
  }

  if (mode === 'cancel') {
    if (data.timeout) clearTimeout(data.timeout);
    pending.delete(id);
    return interaction.update({ embeds: [embeds.base().setDescription('❌ Envio cancelado.')], components: [] });
  }

  if (data.timeout) clearTimeout(data.timeout);
  pending.delete(id);
  await interaction.update({ embeds: [embeds.base().setDescription('⏳ Enviando para aprovação...')], components: [] });

  const result = await submitForApproval(interaction, data, mode === 'anon');
  if (result.ok) {
    await interaction.editReply({
      embeds: [embeds.success('Sua mensagem foi enviada para aprovação dos administradores. Você será avisado quando for revisada. 💌')],
      components: [],
    });
  } else {
    await interaction.editReply({ embeds: [embeds.error(result.error)], components: [] });
  }
}

// ---------- Aprovação (DM dos admins) ----------

/** Envia o pedido de aprovação por DM a todos os admins com o cargo. Retorna { ok, error }. */
async function submitForApproval(interaction, data, anonymous) {
  const guild = interaction.guild;

  // Renderiza o card para prévia (valida destinatário de quebra).
  const built = await buildCardBuffer(guild, data, anonymous);
  if (built.error) return { ok: false, error: built.error };

  // Localiza os administradores aprovadores.
  const members = await guild.members.fetch().catch(() => null);
  const approvers = members
    ? [...members.values()].filter((m) => !m.user.bot && m.roles.cache.has(APPROVAL_ROLE_ID))
    : [];
  if (!approvers.length) {
    return { ok: false, error: 'Nenhum administrador com o cargo de aprovação foi encontrado. Avise a equipe.' };
  }

  const id = makeId();
  db.addTnyApproval(guild.id, id, {
    senderId: data.senderId,
    targetId: data.targetId,
    text: data.text,
    anonymous,
  });

  const toLine = built.target ? built.target.displayName : 'ninguém (mural anônimo)';
  const fromLine = built.sender ? built.sender.displayName : 'Alguém';
  const infoEmbed = embeds
    .base()
    .setTitle('💌 Tellonym aguardando aprovação')
    .setDescription(
      `**De:** ${fromLine}\n**Para:** ${toLine}\n**Modo:** ${anonymous ? 'Anônimo' : 'Com o nome'}\n**Servidor:** ${guild.name}`,
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`tny:appr:ok:${guild.id}:${id}`).setLabel('Aprovar').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`tny:appr:no:${guild.id}:${id}`).setLabel('Recusar').setEmoji('⛔').setStyle(ButtonStyle.Danger),
  );

  const refs = [];
  for (const admin of approvers) {
    const file = new AttachmentBuilder(built.buffer, { name: 'tellonym.png' });
    const dm = await admin
      .send({ embeds: [infoEmbed], files: [file], components: [row] })
      .catch(() => null);
    if (dm) refs.push({ userId: admin.id, messageId: dm.id });
  }

  if (!refs.length) {
    return { ok: false, error: 'Não consegui enviar DM para nenhum administrador (talvez estejam com DMs fechadas).' };
  }
  db.setTnyApprovalDmRefs(guild.id, id, refs);
  return { ok: true };
}

/** Desabilita os botões nas DMs dos outros admins após a resolução. */
async function disableOtherDms(client, approval, exceptUserId, resultLabel) {
  for (const ref of approval.dmRefs || []) {
    if (ref.userId === exceptUserId) continue;
    try {
      const user = await client.users.fetch(ref.userId);
      const dm = await user.createDM();
      const msg = await dm.messages.fetch(ref.messageId);
      await msg.edit({
        embeds: [embeds.base().setDescription(`Este Tellonym já foi **${resultLabel}**.`)],
        components: [],
        files: [],
      });
    } catch {
      /* DM indisponível — ignora */
    }
  }
}

async function handleApproval(interaction) {
  const parts = interaction.customId.split(':'); // tny:appr:<ok|no>:<guildId>:<id>
  const decision = parts[2];
  const guildId = parts[3];
  const id = parts[4];

  const guild = await interaction.client.guilds.fetch(guildId).catch(() => null);
  if (!guild) {
    return interaction.reply({ content: 'Servidor indisponível.', ephemeral: true });
  }
  const adminMember = await guild.members.fetch(interaction.user.id).catch(() => null);
  if (!adminMember || !adminMember.roles.cache.has(APPROVAL_ROLE_ID)) {
    return interaction.reply({ content: 'Você não tem permissão para aprovar Tellonyms.', ephemeral: true });
  }

  const approval = db.getTnyApproval(guildId, id);
  if (!approval) {
    return interaction.update({ embeds: [embeds.error('Este pedido não existe mais.')], components: [], files: [] });
  }
  if (approval.status !== 'pending') {
    return interaction.update({
      embeds: [embeds.base().setDescription(`Este Tellonym já foi **${approval.status === 'approved' ? 'aprovado' : 'recusado'}**.`)],
      components: [],
      files: [],
    });
  }

  const status = decision === 'ok' ? 'approved' : 'rejected';
  if (!db.resolveTnyApproval(guildId, id, status, interaction.user.id)) {
    return interaction.update({
      embeds: [embeds.base().setDescription('Este Tellonym já foi revisado por outro administrador.')],
      components: [],
      files: [],
    });
  }

  const data = { senderId: approval.senderId, targetId: approval.targetId, text: approval.text };

  if (status === 'rejected') {
    await interaction.update({
      embeds: [embeds.error(`❌ Você **recusou** este Tellonym.`)],
      components: [],
      files: [],
    });
    await disableOtherDms(interaction.client, approval, interaction.user.id, 'recusado');
    await notifySender(interaction.client, data.senderId, false);
    return;
  }

  // Aprovado → publica no canal.
  const result = await postCard(interaction.client, guild, data, approval.anonymous);
  if (result.ok) {
    await interaction.update({
      embeds: [embeds.success('✅ Você **aprovou** este Tellonym. Ele foi publicado no canal.')],
      components: [],
      files: [],
    });
    await disableOtherDms(interaction.client, approval, interaction.user.id, 'aprovado');
    await notifySender(interaction.client, data.senderId, true);
  } else {
    await interaction.update({ embeds: [embeds.error(result.error)], components: [], files: [] });
  }
}

async function notifySender(client, senderId, approved) {
  const user = await client.users.fetch(senderId).catch(() => null);
  if (!user) return;
  const embed = approved
    ? embeds.success('✅ Seu Tellonym foi **aprovado** e publicado no canal!')
    : embeds.error('❌ Seu Tellonym foi **recusado** pelos administradores.');
  await user.send({ embeds: [embed] }).catch(() => {});
}

// ---------- Componentes da postagem ----------

function buildComponents(messageId, post) {
  const answered = !!post.answer;
  const row = new ActionRowBuilder();

  // Botão "Responder" só existe quando há destinatário.
  if (post.targetId) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`tny:answer:${messageId}`)
        .setLabel(answered ? 'Respondido' : 'Responder')
        .setEmoji('↩️')
        .setStyle(ButtonStyle.Success)
        .setDisabled(answered),
    );
  }

  row.addComponents(
    new ButtonBuilder()
      .setCustomId(`tny:comment:${messageId}`)
      .setLabel(String(post.comments.length))
      .setEmoji('🗨️')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`tny:menu:${messageId}`)
      .setLabel('Ver comentários')
      .setEmoji('📋')
      .setStyle(ButtonStyle.Secondary),
  );

  return [row];
}

/** Renderiza o card e resolve os membros. Retorna { buffer, target, sender } ou { error }. */
async function buildCardBuffer(guild, data, anonymous) {
  const sender = await guild.members.fetch(data.senderId).catch(() => null);
  let target = null;
  if (data.targetId) {
    target = await guild.members.fetch(data.targetId).catch(() => null);
    if (!target) return { error: 'O destinatário não está mais no servidor.' };
  }

  let buffer;
  if (target) {
    buffer = await canvas.renderTellonymCard({
      targetName: target.displayName,
      targetAvatarURL: target.displayAvatarURL({ extension: 'png', size: 256 }),
      senderName: sender ? sender.displayName : 'Alguém',
      senderAvatarURL: sender ? sender.displayAvatarURL({ extension: 'png', size: 128 }) : null,
      anonymous,
      message: data.text,
    });
  } else {
    buffer = await canvas.renderTellonymOpenCard({
      senderName: sender ? sender.displayName : 'Alguém',
      senderAvatarURL: sender ? sender.displayAvatarURL({ extension: 'png', size: 128 }) : null,
      anonymous,
      message: data.text,
    });
  }

  return { buffer, target, sender };
}

/** Renderiza e posta o card no canal configurado. Retorna { ok, error }. */
async function postCard(client, guild, data, anonymous) {
  const channelId = db.getTnyChannel(guild.id);
  const channel = channelId ? await guild.channels.fetch(channelId).catch(() => null) : null;
  if (!channel || !channel.isTextBased()) {
    return { ok: false, error: 'O canal do Tellonym não está disponível. Avise um administrador.' };
  }

  const built = await buildCardBuffer(guild, data, anonymous);
  if (built.error) return { ok: false, error: built.error };
  const { buffer, target, sender } = built;

  const file = new AttachmentBuilder(buffer, { name: 'tellonym.png' });
  const content = target ? `${target}` : undefined;
  const sent = await channel
    .send({
      content,
      files: [file],
      allowedMentions: target ? { users: [target.id] } : { parse: [] },
    })
    .catch(() => null);
  if (!sent) {
    return { ok: false, error: 'Não consegui postar no canal do Tellonym. Confira minhas permissões lá.' };
  }

  db.addTnyPost(guild.id, sent.id, {
    targetId: data.targetId,
    senderId: data.senderId,
    anonymous,
  });
  const post = db.getTnyPost(guild.id, sent.id);
  await sent.edit({ components: buildComponents(sent.id, post) }).catch(() => {});

  // Avisa o destinatário no privado (sem revelar quem enviou, se anônimo).
  if (data.targetId) {
    const dmUser = await client.users.fetch(data.targetId).catch(() => null);
    if (dmUser) {
      await dmUser
        .send({
          embeds: [
            embeds
              .base()
              .setTitle('💌 Você recebeu um Tellonym!')
              .setDescription(
                `${anonymous ? 'Alguém' : `${sender}`} te enviou uma mensagem.\n[Ver e responder](${jumpUrl(guild.id, sent.channelId, sent.id)})`,
              ),
          ],
        })
        .catch(() => {});
    }
  }

  return { ok: true };
}

// ---------- Interações da postagem (responder / comentar / menu) ----------

async function handleAnswerButton(interaction, messageId) {
  const post = db.getTnyPost(interaction.guild.id, messageId);
  if (!post) {
    return interaction.reply({ embeds: [embeds.error('Esta mensagem não está mais disponível.')], ephemeral: true });
  }
  if (!post.targetId || interaction.user.id !== post.targetId) {
    return interaction.reply({ embeds: [embeds.error('Apenas quem recebeu esta mensagem pode responder.')], ephemeral: true });
  }
  if (post.answer) {
    return interaction.reply({ embeds: [embeds.error('Você já respondeu esta mensagem.')], ephemeral: true });
  }

  const modal = new ModalBuilder().setCustomId(`tny:answermodal:${messageId}`).setTitle('Responder mensagem');
  const input = new TextInputBuilder()
    .setCustomId('text')
    .setLabel('Sua resposta')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(500)
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

async function handleAnswerModal(interaction, messageId) {
  const guildId = interaction.guild.id;
  const post = db.getTnyPost(guildId, messageId);
  if (!post) {
    return interaction.reply({ embeds: [embeds.error('Esta mensagem não está mais disponível.')], ephemeral: true });
  }
  if (!post.targetId || interaction.user.id !== post.targetId) {
    return interaction.reply({ embeds: [embeds.error('Apenas quem recebeu esta mensagem pode responder.')], ephemeral: true });
  }

  const text = interaction.fields.getTextInputValue('text').trim();
  if (!db.setTnyAnswer(guildId, messageId, text)) {
    return interaction.reply({ embeds: [embeds.error('Não foi possível salvar (talvez você já tenha respondido).')], ephemeral: true });
  }

  const updated = db.getTnyPost(guildId, messageId);
  const answerEmbed = embeds
    .base()
    .setColor(0x2ecc71)
    .setAuthor({
      name: `${interaction.member?.displayName || interaction.user.username} respondeu`,
      iconURL: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
    })
    .setDescription(`↩️ ${text.slice(0, 4000)}`)
    .setTimestamp();

  const msg = await interaction.channel.messages.fetch(messageId).catch(() => null);
  if (msg) {
    await msg.edit({ embeds: [answerEmbed], components: buildComponents(messageId, updated) }).catch(() => {});
  }

  return interaction.reply({ embeds: [embeds.success('Resposta publicada! ↩️')], ephemeral: true });
}

async function handleCommentButton(interaction, messageId) {
  if (!db.getTnyPost(interaction.guild.id, messageId)) {
    return interaction.reply({ embeds: [embeds.error('Esta mensagem não está mais disponível.')], ephemeral: true });
  }
  const modal = new ModalBuilder().setCustomId(`tny:commentmodal:${messageId}`).setTitle('Comentar');
  const input = new TextInputBuilder()
    .setCustomId('text')
    .setLabel('Seu comentário')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(300)
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

async function handleCommentModal(interaction, messageId) {
  const guildId = interaction.guild.id;
  const post = db.getTnyPost(guildId, messageId);
  if (!post) {
    return interaction.reply({ embeds: [embeds.error('Esta mensagem não está mais disponível.')], ephemeral: true });
  }

  const text = interaction.fields.getTextInputValue('text').trim();
  db.addTnyComment(guildId, messageId, interaction.user.id, text);
  const updated = db.getTnyPost(guildId, messageId);

  const msg = await interaction.channel.messages.fetch(messageId).catch(() => null);
  if (msg) await msg.edit({ components: buildComponents(messageId, updated) }).catch(() => {});

  return interaction.reply({ embeds: [embeds.success('Comentário publicado!')], ephemeral: true });
}

async function handleMenu(interaction, messageId) {
  const post = db.getTnyPost(interaction.guild.id, messageId);
  if (!post) {
    return interaction.reply({ embeds: [embeds.error('Esta mensagem não está mais disponível.')], ephemeral: true });
  }
  const embed = embeds.base().setTitle('🗨️ Comentários');
  embed.setDescription(
    post.comments.length
      ? post.comments.map((c) => `<@${c.userId}>: ${c.text}`).join('\n').slice(0, 4000)
      : 'Nenhum comentário ainda.',
  );
  return interaction.reply({ embeds: [embed], ephemeral: true });
}

// ---------- Roteamento ----------

async function handleButton(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[1];
  switch (action) {
    case 'start':
      await handleStart(interaction);
      return true;
    case 'none':
      await handleNone(interaction, parts[2]);
      return true;
    case 'go':
      await handleGo(interaction, parts[2], parts[3]);
      return true;
    case 'appr':
      await handleApproval(interaction);
      return true;
    case 'answer':
      await handleAnswerButton(interaction, parts[2]);
      return true;
    case 'comment':
      await handleCommentButton(interaction, parts[2]);
      return true;
    case 'menu':
      await handleMenu(interaction, parts[2]);
      return true;
    default:
      return false;
  }
}

async function handleModal(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[1];
  if (action === 'msg') {
    await handleMessageModal(interaction, parts[2]);
    return true;
  }
  if (action === 'answermodal') {
    await handleAnswerModal(interaction, parts[2]);
    return true;
  }
  if (action === 'commentmodal') {
    await handleCommentModal(interaction, parts[2]);
    return true;
  }
  return false;
}

module.exports = {
  MAX_LEN,
  hasPermission,
  buildPanel,
  startPanel,
  handleChannelSelect,
  handleUserSelect,
  handleButton,
  handleModal,
};
