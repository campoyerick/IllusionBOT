'use strict';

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
  PermissionFlagsBits,
  AttachmentBuilder,
} = require('discord.js');
const db = require('../database/db');
const config = require('../config');
const embeds = require('../utils/embeds');
const { renderRegisterCard } = require('../utils/canvas');

/** Cargos que nunca devem ser dados/configurados pelo registro. */
function protectedRoleIds() {
  return new Set(
    [
      config.commandsBypassRoleId,
      config.staff?.modRoleId,
      config.staff?.adminRoleId,
      config.staff?.registrarRoleId,
      config.vips?.ouro,
      config.vips?.prata,
      config.vips?.bronze,
    ].filter(Boolean),
  );
}

function isProtectedRole(roleId) {
  return !!roleId && protectedRoleIds().has(String(roleId));
}

/** Remove da config de registro qualquer cargo protegido (ex.: bypass/staff/VIP). */
function sanitizeProtectedRegRoles(guildId) {
  const reg = db.getRegistration(guildId);
  for (const [key, roleId] of Object.entries(reg.roles || {})) {
    if (isProtectedRole(roleId)) {
      db.setRegRole(guildId, key, null);
    }
  }
}

// Retorna a chave do slot de idade para a idade informada.
function ageRoleKey(age) {
  if (age >= 18) return 'age_18plus';
  if (age >= 16) return 'age_16_17';
  return 'age_13_15';
}

// Slots de cargo configuráveis pelo admin.
const ROLE_SLOTS = [
  { key: 'verified', label: 'Cargo de Verificado', emoji: '✅', hint: 'dado a todos ao registrar' },
  { key: 'unregistered', label: 'Cargo "Não registrado"', emoji: '🚫', hint: 'removido ao registrar' },
  { key: 'male', label: 'Cargo Masculino', emoji: '♂️', hint: 'gênero masculino' },
  { key: 'female', label: 'Cargo Feminino', emoji: '♀️', hint: 'gênero feminino' },
  { key: 'other', label: 'Cargo Outro', emoji: '🌈', hint: 'outro gênero' },
  { key: 'age_13_15', label: 'Cargo 13-15', emoji: '🧒', hint: 'idade 13 a 15' },
  { key: 'age_16_17', label: 'Cargo 16-17', emoji: '🧑', hint: 'idade 16 a 17' },
  { key: 'age_18plus', label: 'Cargo 18+', emoji: '🔞', hint: 'idade 18 ou mais' },
];

function hasPermission(member) {
  return (
    member.permissions.has(PermissionFlagsBits.ManageRoles) ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  );
}

function parseEmoji(str) {
  if (!str) return null;
  const m = String(str).match(/<(a?):(\w+):(\d+)>/);
  if (m) return { animated: !!m[1], name: m[2], id: m[3] };
  return str;
}

/** Normaliza o texto de gênero para 'male' | 'female' | 'other'. */
function parseGender(raw) {
  const s = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();
  if (/^(m|masc|masculino|homem|menino|boy|male)$/.test(s) || /masc|homem|menino/.test(s)) return 'male';
  if (/^(f|fem|feminino|mulher|menina|girl|female)$/.test(s) || /fem|mulher|menina/.test(s)) return 'female';
  return 'other';
}

const GENDER_LABEL = { male: 'Masculino', female: 'Feminino', other: 'Outro' };

// ---------- Painel de configuração (admin) ----------

function roleValue(guild, roleId) {
  if (!roleId) return '*não definido*';
  return guild.roles.cache.has(roleId) ? `<@&${roleId}>` : '*cargo apagado*';
}

function buildPanel(guild) {
  sanitizeProtectedRegRoles(guild.id);
  const reg = db.getRegistration(guild.id);

  const rolesText = ROLE_SLOTS.map(
    (s) => `${s.emoji} **${s.label}**: ${roleValue(guild, reg.roles[s.key])}`,
  ).join('\n');

  const ready = reg.channelId && reg.roles.verified;

  const embed = embeds
    .base()
    .setTitle('📝 Configuração • Registro')
    .setDescription(
      'Configure abaixo o sistema de registro. Depois clique em **Publicar registro** para enviar a mensagem com o botão no canal escolhido.\n\n' +
        (ready
          ? '🟢 Pronto para publicar.'
          : '🟠 Defina ao menos o **canal de registro** e o **cargo de verificado** antes de publicar.'),
    )
    .addFields(
      {
        name: '📍 Canal de registro',
        value: reg.channelId ? `<#${reg.channelId}>` : '*nenhum — selecione abaixo*',
        inline: true,
      },
      {
        name: '📋 Canal de logs (staff)',
        value: reg.logChannelId ? `<#${reg.logChannelId}>` : '*nenhum (opcional)*',
        inline: true,
      },
      { name: '🎭 Cargos', value: rolesText },
    );

  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId('reg:setchannel')
    .setPlaceholder('📍 Canal onde fica a mensagem de registro')
    .addChannelTypes(ChannelType.GuildText);

  const logSelect = new ChannelSelectMenuBuilder()
    .setCustomId('reg:setlog')
    .setPlaceholder('📋 Canal de logs da staff (opcional)')
    .addChannelTypes(ChannelType.GuildText);

  const roleSelect = new StringSelectMenuBuilder()
    .setCustomId('reg:pickrole')
    .setPlaceholder('🎭 Configurar um cargo...')
    .addOptions(
      ROLE_SLOTS.map((s) => ({
        label: s.label,
        value: s.key,
        description: s.hint,
        emoji: s.emoji,
      })),
    );

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('reg:editpanel')
      .setLabel('Editar textos/botão')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('reg:publish')
      .setLabel('Publicar registro')
      .setEmoji('📤')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('reg:refresh')
      .setLabel('Atualizar')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(channelSelect),
      new ActionRowBuilder().addComponents(logSelect),
      new ActionRowBuilder().addComponents(roleSelect),
      buttons,
    ],
  };
}

// ---------- Mensagem pública de registro ----------

function buildPublicMessage(guild) {
  const reg = db.getRegistration(guild.id);
  const p = reg.panel;

  const embed = embeds.base().setTitle(p.title).setDescription(p.description);
  if (p.image) {
    try {
      embed.setImage(p.image);
    } catch {
      /* url inválida, ignora */
    }
  }

  const btn = new ButtonBuilder()
    .setCustomId('reg:start')
    .setLabel(p.buttonLabel || 'Registrar-se')
    .setStyle(ButtonStyle.Primary);
  const emoji = parseEmoji(p.buttonEmoji);
  if (emoji) {
    try {
      btn.setEmoji(emoji);
    } catch {
      /* emoji inválido, ignora */
    }
  }

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(btn)],
  };
}

async function publish(interaction) {
  const guild = interaction.guild;
  const reg = db.getRegistration(guild.id);
  if (!reg.channelId) {
    return interaction.reply({
      embeds: [embeds.error('Defina o **canal de registro** antes de publicar.')],
      ephemeral: true,
    });
  }
  if (!reg.roles.verified) {
    return interaction.reply({
      embeds: [embeds.error('Defina o **cargo de verificado** antes de publicar.')],
      ephemeral: true,
    });
  }
  const channel = guild.channels.cache.get(reg.channelId);
  if (!channel) {
    return interaction.reply({
      embeds: [embeds.error('O canal de registro não existe mais. Selecione outro.')],
      ephemeral: true,
    });
  }
  const sent = await channel.send(buildPublicMessage(guild)).catch(() => null);
  if (!sent) {
    return interaction.reply({
      embeds: [embeds.error('Não consegui enviar no canal. Confira minhas permissões de **Enviar Mensagens** lá.')],
      ephemeral: true,
    });
  }
  db.setRegMessage(guild.id, sent.id);
  return interaction.reply({
    embeds: [embeds.success(`Mensagem de registro publicada em <#${reg.channelId}>.`)],
    ephemeral: true,
  });
}

// ---------- Fluxo do membro ----------

function buildForm() {
  const modal = new ModalBuilder().setCustomId('reg:form').setTitle('Registro');
  const idade = new TextInputBuilder()
    .setCustomId('idade')
    .setLabel('Sua idade')
    .setPlaceholder('Ex: 17')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(3)
    .setRequired(true);
  const genero = new TextInputBuilder()
    .setCustomId('genero')
    .setLabel('Seu gênero')
    .setPlaceholder('Masculino / Feminino / Outro')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(20)
    .setRequired(true);
  modal.addComponents(
    new ActionRowBuilder().addComponents(idade),
    new ActionRowBuilder().addComponents(genero),
  );
  return modal;
}

async function startRegistration(interaction) {
  await interaction.showModal(buildForm());
}

/** Aplica os cargos de acordo com gênero e idade. Retorna avisos (string[]). */
async function applyRoles(member, gender, age) {
  const guild = member.guild;
  sanitizeProtectedRegRoles(guild.id);
  const reg = db.getRegistration(guild.id);
  const me = guild.members.me;
  const warnings = [];

  if (!me || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    warnings.push('Não tenho a permissão **Gerenciar Cargos** — nenhum cargo foi aplicado.');
    return warnings;
  }

  const toAdd = [];
  const toRemove = [];
  if (reg.roles.verified) toAdd.push(reg.roles.verified);
  if (reg.roles.unregistered) toRemove.push(reg.roles.unregistered);
  const genderRole = reg.roles[gender];
  if (genderRole) toAdd.push(genderRole);
  const ageRole = reg.roles[ageRoleKey(age)];
  if (ageRole) toAdd.push(ageRole);

  const usable = (roleId) => {
    if (isProtectedRole(roleId)) {
      warnings.push(
        `O cargo <@&${roleId}> está bloqueado no registro (staff/VIP/bypass). Reconfigure o painel.`,
      );
      return false;
    }
    const role = guild.roles.cache.get(roleId);
    if (!role) return false;
    if (role.comparePositionTo(me.roles.highest) >= 0) {
      warnings.push(`Não consigo gerenciar o cargo **${role.name}** (está acima do meu cargo).`);
      return false;
    }
    return true;
  };

  for (const roleId of toAdd) {
    if (usable(roleId) && !member.roles.cache.has(roleId)) {
      await member.roles.add(roleId, 'Registro concluído').catch(() => {});
    }
  }
  for (const roleId of toRemove) {
    if (usable(roleId) && member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, 'Registro concluído').catch(() => {});
    }
  }
  return warnings;
}

async function sendLog(guild, member, gender, age, warnings) {
  const reg = db.getRegistration(guild.id);
  if (!reg.logChannelId) return;
  const channel = guild.channels.cache.get(reg.logChannelId);
  if (!channel) return;

  const embed = embeds
    .base()
    .setTitle('📥 Novo registro')
    .setThumbnail(member.displayAvatarURL({ extension: 'png', size: 128 }))
    .addFields(
      { name: 'Membro', value: `${member} \`${member.user.tag}\``, inline: false },
      { name: 'Idade', value: String(age), inline: true },
      { name: 'Gênero', value: GENDER_LABEL[gender], inline: true },
    )
    .setTimestamp();
  if (warnings.length) {
    embed.addFields({ name: '⚠️ Avisos', value: warnings.join('\n').slice(0, 1000) });
  }
  await channel.send({ embeds: [embed] }).catch(() => {});
}

async function submitForm(interaction) {
  const guild = interaction.guild;
  const member = interaction.member;

  const ageRaw = interaction.fields.getTextInputValue('idade').trim();
  const age = parseInt(ageRaw.replace(/\D/g, ''), 10);
  if (!Number.isFinite(age) || age < 1 || age > 120) {
    return interaction.reply({
      embeds: [embeds.error('Idade inválida. Coloque só o número (ex: `17`) e tente de novo.')],
      ephemeral: true,
    });
  }
  const gender = parseGender(interaction.fields.getTextInputValue('genero'));

  await interaction.deferReply({ ephemeral: true });

  const warnings = await applyRoles(member, gender, age);

  const reg = db.getRegistration(guild.id);
  const already = db.isRegistered(guild.id, member.id);
  const memberNumber = already
    ? Object.keys(reg.registered).indexOf(member.id) + 1
    : Object.keys(reg.registered).length + 1;
  db.addRegistered(guild.id, member.id, { age, gender });

  let files = [];
  try {
    const buffer = await renderRegisterCard({
      displayName: member.displayName,
      avatarURL: member.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true }),
      age,
      gender,
      memberNumber,
    });
    files = [new AttachmentBuilder(buffer, { name: 'registro.png' })];
  } catch (err) {
    console.error('[registro] falha ao gerar card:', err.message);
  }

  const embed = embeds
    .base()
    .setTitle('🎉 Registro concluído!')
    .setDescription(
      `Tudo certo, ${member}! Seus cargos foram aplicados.\n` +
        `**Idade:** ${age} • **Gênero:** ${GENDER_LABEL[gender]}`,
    );
  if (files.length) embed.setImage('attachment://registro.png');
  if (warnings.length) {
    embed.addFields({ name: '⚠️ Atenção', value: warnings.join('\n').slice(0, 1000) });
  }

  await interaction.editReply({ embeds: [embed], files });
  await sendLog(guild, member, gender, age, warnings);
}

// ---------- Modal de edição do painel (textos/botão) ----------

async function showEditModal(interaction) {
  const p = db.getRegistration(interaction.guild.id).panel;
  const modal = new ModalBuilder().setCustomId('reg:editmodal').setTitle('Editar mensagem de registro');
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
    mk('buttonLabel', 'Texto do botão', p.buttonLabel, TextInputStyle.Short, 60, true),
    mk('buttonEmoji', 'Emoji do botão (opcional)', p.buttonEmoji, TextInputStyle.Short, 40, false),
    mk('image', 'URL da imagem do banner (opcional)', p.image, TextInputStyle.Short, 400, false),
  );
  await interaction.showModal(modal);
}

async function submitEditModal(interaction) {
  db.setRegPanel(interaction.guild.id, {
    title: interaction.fields.getTextInputValue('title').trim(),
    description: interaction.fields.getTextInputValue('description').trim(),
    buttonLabel: interaction.fields.getTextInputValue('buttonLabel').trim() || 'Registrar-se',
    buttonEmoji: interaction.fields.getTextInputValue('buttonEmoji').trim() || null,
    image: interaction.fields.getTextInputValue('image').trim() || null,
  });
  await interaction.update(buildPanel(interaction.guild));
}

// ---------- Roteamento de interações reg:* ----------

async function denyIfNoPerm(interaction) {
  if (hasPermission(interaction.member)) return false;
  await interaction.reply({
    embeds: [embeds.error('Você precisa da permissão **Gerenciar Cargos** para isso.')],
    ephemeral: true,
  });
  return true;
}

async function handleButton(interaction) {
  const action = interaction.customId.split(':')[1];

  // Ação pública (membro)
  if (action === 'start') {
    await startRegistration(interaction);
    return true;
  }

  // Ações administrativas
  if (await denyIfNoPerm(interaction)) return true;
  switch (action) {
    case 'refresh':
      await interaction.update(buildPanel(interaction.guild));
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
  if (action === 'form') {
    await submitForm(interaction);
    return true;
  }
  if (action === 'editmodal') {
    if (await denyIfNoPerm(interaction)) return true;
    await submitEditModal(interaction);
    return true;
  }
  return false;
}

async function handleChannelSelect(interaction) {
  const action = interaction.customId.split(':')[1];
  if (await denyIfNoPerm(interaction)) return true;
  if (action === 'setchannel') {
    db.setRegChannel(interaction.guild.id, interaction.values[0]);
    await interaction.update(buildPanel(interaction.guild));
    return true;
  }
  if (action === 'setlog') {
    db.setRegLogChannel(interaction.guild.id, interaction.values[0]);
    await interaction.update(buildPanel(interaction.guild));
    return true;
  }
  return false;
}

async function handleStringSelect(interaction) {
  const action = interaction.customId.split(':')[1];
  if (action !== 'pickrole') return false;
  if (await denyIfNoPerm(interaction)) return true;

  const key = interaction.values[0];
  const slot = ROLE_SLOTS.find((s) => s.key === key);
  if (!slot) return true;

  const roleSelect = new RoleSelectMenuBuilder()
    .setCustomId(`reg:setrole:${key}`)
    .setPlaceholder(`Escolha o ${slot.label}`)
    .setMaxValues(1);

  await interaction.reply({
    embeds: [
      embeds.base().setDescription(`${slot.emoji} Selecione qual cargo será o **${slot.label}** (${slot.hint}).`),
    ],
    components: [new ActionRowBuilder().addComponents(roleSelect)],
    ephemeral: true,
  });
  return true;
}

async function handleRoleSelect(interaction) {
  const parts = interaction.customId.split(':');
  if (parts[1] !== 'setrole') return false;
  if (await denyIfNoPerm(interaction)) return true;

  const key = parts[2];
  const slot = ROLE_SLOTS.find((s) => s.key === key);
  const roleId = interaction.values[0];

  if (isProtectedRole(roleId)) {
    await interaction.update({
      embeds: [
        embeds.error(
          `O cargo <@&${roleId}> não pode ser usado no registro (é staff, VIP ou bypass de comandos). Escolha outro.`,
        ),
      ],
      components: [],
    });
    return true;
  }

  db.setRegRole(interaction.guild.id, key, roleId);

  await interaction.update({
    embeds: [embeds.success(`${slot ? slot.label : 'Cargo'} definido como <@&${roleId}>.`)],
    components: [],
  });
  return true;
}

module.exports = {
  buildPanel,
  buildPublicMessage,
  hasPermission,
  handleButton,
  handleModal,
  handleChannelSelect,
  handleStringSelect,
  handleRoleSelect,
  parseGender,
  applyRoles,
  GENDER_LABEL,
};
