'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require('discord.js');
const { AttachmentBuilder } = require('discord.js');
const db = require('../database/db');
const embeds = require('./embeds');
const { renderRegisterCard } = require('./canvas');
const { parseGender, applyRoles, GENDER_LABEL } = require('./registration');

const PANEL_PREFIX = 'regpanel';
const AGE_OPTIONS = [
  { label: '13 a 15 anos', value: '13', key: 'age_13_15' },
  { label: '16 a 17 anos', value: '16', key: 'age_16_17' },
  { label: '18 anos ou mais', value: '18', key: 'age_18plus' },
];

function isOwner(interaction, ownerId) {
  return interaction.user.id === ownerId;
}

function parseId(customId) {
  const parts = String(customId || '').split(':');
  if (parts[0] !== PANEL_PREFIX || parts.length < 4) return null;
  return {
    ownerId: parts[1],
    action: parts[2],
    targetId: parts[3] || '0',
    extra: parts[4] || null,
  };
}

function actionId(ownerId, action, targetId = '0', extra = '') {
  return [PANEL_PREFIX, ownerId, action, targetId, extra].filter(Boolean).join(':');
}

async function ephemeralReply(interaction, description) {
  const payload = { embeds: [embeds.error(description)], ephemeral: true };
  if (interaction.replied || interaction.deferred) return interaction.followUp(payload);
  return interaction.reply(payload);
}

function buildPanel(guild, ownerId, targetMember = null) {
  const selected = Boolean(targetMember);
  const targetId = targetMember?.id || '0';
  const reg = db.getRegistration(guild.id);
  const ready = Boolean(reg.channelId && reg.roles.verified);

  const embed = embeds
    .base()
    .setTitle('📝 Registro manual')
    .setDescription(
      'Selecione o membro, depois a idade e o gênero para aplicar os cargos configurados.',
    )
    .addFields(
      {
        name: '👤 Membro selecionado',
        value: targetMember
          ? `${targetMember} — ${targetMember.user.tag}`
          : '*nenhum — escolha no menu abaixo*',
        inline: true,
      },
      {
        name: '🟢 Pronto',
        value: ready ? 'Sistema configurado.' : '⚠️ Sistema de registro não está configurado.',
        inline: true,
      },
    );

  const userSelect = new UserSelectMenuBuilder()
    .setCustomId(actionId(ownerId, 'user', '0'))
    .setPlaceholder(targetMember ? `Trocar membro: ${targetMember.displayName}` : 'Selecione um membro')
    .setMinValues(1)
    .setMaxValues(1);

  const ageSelect = new StringSelectMenuBuilder()
    .setCustomId(actionId(ownerId, 'age', targetId))
    .setPlaceholder('Selecione a idade')
    .setOptions(
      AGE_OPTIONS.map((o) => ({ label: o.label, value: o.value })),
    )
    .setDisabled(!selected || !ready);

  const genderButtons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(actionId(ownerId, 'gender', targetId, 'male'))
      .setLabel('Masculino')
      .setEmoji('♂️')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!selected || !ready),
    new ButtonBuilder()
      .setCustomId(actionId(ownerId, 'gender', targetId, 'female'))
      .setLabel('Feminino')
      .setEmoji('♀️')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(!selected || !ready),
    new ButtonBuilder()
      .setCustomId(actionId(ownerId, 'gender', targetId, 'other'))
      .setLabel('Outro')
      .setEmoji('🌈')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!selected || !ready),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(userSelect),
      new ActionRowBuilder().addComponents(ageSelect),
      genderButtons,
    ],
  };
}

async function applyRegistration(interaction, targetMember, age, gender) {
  const reg = db.getRegistration(interaction.guild.id);
  if (!reg.roles.verified) {
    return ephemeralReply(interaction, 'O cargo de verificado não está configurado.');
  }

  await interaction.deferReply({ ephemeral: true });

  const warnings = await applyRoles(targetMember, gender, age);

  const already = db.isRegistered(interaction.guild.id, targetMember.id);
  const memberNumber = already
    ? Object.keys(reg.registered).indexOf(targetMember.id) + 1
    : Object.keys(reg.registered).length + 1;
  db.addRegistered(interaction.guild.id, targetMember.id, { age, gender });

  let files = [];
  try {
    const buffer = await renderRegisterCard({
      displayName: targetMember.displayName,
      avatarURL: targetMember.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true }),
      age,
      gender,
      memberNumber,
    });
    files = [new AttachmentBuilder(buffer, { name: 'registro.png' })];
  } catch (err) {
    console.error('[regpanel] falha ao gerar card:', err.message);
  }

  const embed = embeds
    .base()
    .setTitle('🎉 Registro manual concluído')
    .setDescription(
      `${targetMember} foi registrado.\n` +
        `**Idade:** ${age} • **Gênero:** ${GENDER_LABEL[gender]}`,
    );
  if (files.length) embed.setImage('attachment://registro.png');
  if (warnings.length) {
    embed.addFields({ name: '⚠️ Atenção', value: warnings.join('\n').slice(0, 1000) });
  }

  return interaction.editReply({ embeds: [embed], files });
}

async function handleUserSelect(interaction) {
  const parsed = parseId(interaction.customId);
  if (!parsed || !isOwner(interaction, parsed.ownerId)) {
    return ephemeralReply(interaction, 'Este painel não é seu ou expirou.');
  }

  const targetId = interaction.values[0];
  const targetMember = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!targetMember) return ephemeralReply(interaction, 'Membro não encontrado no servidor.');

  return interaction.update(buildPanel(interaction.guild, interaction.user.id, targetMember));
}

async function handleSelect(interaction) {
  const parsed = parseId(interaction.customId);
  if (!parsed || !isOwner(interaction, parsed.ownerId)) {
    return ephemeralReply(interaction, 'Este painel não é seu ou expirou.');
  }
  if (parsed.action !== 'age' || parsed.targetId === '0') {
    return ephemeralReply(interaction, 'Selecione um membro primeiro.');
  }

  const targetMember = await interaction.guild.members.fetch(parsed.targetId).catch(() => null);
  if (!targetMember) return ephemeralReply(interaction, 'Membro não encontrado.');

  const ageMap = { '13': 14, '16': 17, '18': 18 };
  const age = ageMap[interaction.values[0]] ?? parseInt(interaction.values[0], 10);

  return interaction.showModal(buildGenderModal(parsed.ownerId, parsed.targetId, age));
}

function buildGenderModal(ownerId, targetId, age) {
  const modal = new ModalBuilder()
    .setCustomId(actionId(ownerId, 'gender_submit', targetId, String(age)))
    .setTitle('Gênero do membro');
  const genero = new TextInputBuilder()
    .setCustomId('genero')
    .setLabel('Gênero')
    .setPlaceholder('Masculino / Feminino / Outro')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(20)
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(genero));
  return modal;
}

async function handleButton(interaction) {
  const parsed = parseId(interaction.customId);
  if (!parsed || !isOwner(interaction, parsed.ownerId)) {
    return ephemeralReply(interaction, 'Este painel não é seu ou expirou.');
  }
  if (parsed.action !== 'gender' || !parsed.extra || parsed.targetId === '0') {
    return ephemeralReply(interaction, 'Ação inválida.');
  }

  const targetMember = await interaction.guild.members.fetch(parsed.targetId).catch(() => null);
  if (!targetMember) return ephemeralReply(interaction, 'Membro não encontrado.');

  const ageMap = { '13': 14, '16': 17, '18': 18 };
  const age = ageMap[parsed.extra] ?? parseInt(parsed.extra, 10);
  return applyRegistration(interaction, targetMember, age, parsed.extra);
}

async function handleModal(interaction) {
  const parsed = parseId(interaction.customId);
  if (!parsed || !isOwner(interaction, parsed.ownerId)) {
    return ephemeralReply(interaction, 'Este painel não é seu ou expirou.');
  }

  const targetMember = await interaction.guild.members.fetch(parsed.targetId).catch(() => null);
  if (!targetMember) return ephemeralReply(interaction, 'Membro não encontrado.');

  if (parsed.action === 'gender_submit') {
    const age = parseInt(parsed.extra, 10);
    const gender = parseGender(interaction.fields.getTextInputValue('genero'));
    return applyRegistration(interaction, targetMember, age, gender);
  }

  return ephemeralReply(interaction, 'Formulário inválido.');
}

module.exports = {
  PANEL_PREFIX,
  buildPanel,
  handleUserSelect,
  handleSelect,
  handleButton,
  handleModal,
};
