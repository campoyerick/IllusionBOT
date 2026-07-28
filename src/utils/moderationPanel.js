'use strict';

const {
  ActionRowBuilder,
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require('discord.js');
const { staff } = require('../config');
const db = require('../database/db');
const embeds = require('./embeds');
const muteScheduler = require('./muteScheduler');
const {
  canModerate,
  ensureMutedRole,
  humanizeDuration,
  parseDuration,
} = require('./moderation');
const { buildActionPayload, parseUserId } = require('./modActions');

const MAX_DURATION_MS = 28 * 24 * 60 * 60 * 1000;
const MODERATION_COMMAND = {
  name: 'moderar',
  description: 'Abre seu painel privado de moderação.',
  type: ApplicationCommandType.ChatInput,
  dmPermission: false,
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: 'usuario',
      description: 'Membro que você deseja moderar.',
      type: ApplicationCommandOptionType.User,
      required: false,
    },
  ],
};

const MOD_ACTIONS = [
  { key: 'castigo', label: 'Castigar', emoji: '⛔', style: ButtonStyle.Primary, admin: true, needsTarget: true },
  { key: 'ban', label: 'Banir', emoji: '🔨', style: ButtonStyle.Danger, admin: true, needsTarget: true },
  { key: 'unban', label: 'Desbanir por ID', emoji: '♻️', style: ButtonStyle.Secondary, admin: true, needsTarget: false },
  { key: 'mute', label: 'Mutar', emoji: '🔇', style: ButtonStyle.Secondary, admin: false, needsTarget: true },
  { key: 'unmute', label: 'Desmutar', emoji: '🔊', style: ButtonStyle.Success, admin: false, needsTarget: true },
  { key: 'warn', label: 'Avisar', emoji: '⚠️', style: ButtonStyle.Secondary, admin: false, needsTarget: true },
  { key: 'unwarn', label: 'Remover aviso', emoji: '🧹', style: ButtonStyle.Secondary, admin: false, needsTarget: true },
  { key: 'disconnect', label: 'Desconectar da call', emoji: '📴', style: ButtonStyle.Secondary, admin: false, needsTarget: true },
];

function hasRole(member, roleId) {
  return Boolean(member?.roles?.cache?.has?.(roleId));
}

function isAdmin(member) {
  return (
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    hasRole(member, staff.adminRoleId)
  );
}

function isStaff(member) {
  return (
    isAdmin(member) ||
    hasRole(member, staff.modRoleId)
  );
}

function isRegistrar(member) {
  return (
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    hasRole(member, staff.registrarRoleId)
  );
}

function hasPanelPermission(member) {
  return isStaff(member);
}

function availableActions(member) {
  const admin = isAdmin(member);
  return MOD_ACTIONS.filter((a) => !a.admin || admin);
}

function parsePanelId(customId) {
  const parts = String(customId || '').split(':');
  if (parts[0] !== 'modpanel') return null;
  if (parts[1] === 'user' && parts.length === 3) {
    return { kind: 'user', ownerId: parts[2] };
  }
  if (['open', 'quick', 'submit', 'confirm'].includes(parts[1]) && parts.length >= 5) {
    const result = {
      kind: parts[1],
      ownerId: parts[2],
      action: parts[3],
      targetId: parts[4] || '0',
    };
    if (parts[5]) result.extra = parts[5];
    return result;
  }
  return null;
}

function privateActionId(ownerId, action, targetId, extra = '') {
  return ['modpanel', 'quick', ownerId, action, targetId, extra].filter(Boolean).join(':');
}

function openActionId(ownerId, action, targetId, extra = '') {
  return ['modpanel', 'open', ownerId, action, targetId, extra].filter(Boolean).join(':');
}

function targetStatus(guild, member) {
  if (!member) return 'Selecione um membro para liberar as ações.';

  const mute = db.getMute(guild.id, member.id);
  const roleId = db.getMutedRoleId(guild.id);
  const hasMutedRole = Boolean(roleId && member.roles.cache.has(roleId));
  const timeoutUntil = Number(member.communicationDisabledUntilTimestamp) || 0;
  const warnings = db.getWarnings(guild.id, member.id);
  const lines = [];

  if (hasMutedRole || mute) {
    if (mute?.expiresAt) {
      lines.push(`🔇 Mute até <t:${Math.floor(mute.expiresAt / 1000)}:F>`);
    } else {
      lines.push('🔇 Mute permanente ativo');
    }
  } else {
    lines.push('🔊 Sem mute');
  }

  if (timeoutUntil > Date.now()) {
    lines.push(`⛔ Castigo até <t:${Math.floor(timeoutUntil / 1000)}:F>`);
  } else {
    lines.push('🕊️ Sem castigo');
  }

  const inVoice = member.voice?.channelId ? `<#${member.voice.channelId}>` : 'Nenhuma';
  lines.push(`🎧 Call: ${inVoice}`);

  const warnText = warnings.length
    ? `${warnings.length} ${warnings.length === 1 ? 'aviso' : 'avisos'}`
    : 'Nenhum aviso';
  lines.push(`⚠️ ${warnText}`);

  return lines.join('\n');
}

function buildPanel(guild, ownerId, targetMember = null) {
  const targetId = targetMember?.id || '0';
  const selected = Boolean(targetMember);
  const owner = guild?.members?.cache?.get?.(ownerId) || null;
  const actions = owner ? availableActions(owner) : MOD_ACTIONS.filter((a) => !a.admin);

  const embed = embeds
    .base()
    .setTitle('🛡️ Painel de moderação')
    .setDescription(
      'Somente você consegue interagir com este painel. Selecione um membro e escolha uma ação.\n\n' +
        'Durações: `30m`, `2h`, `1d` ou `1h30m`. Deixe em branco para mute permanente.',
    )
    .addFields(
      {
        name: '👤 Usuário selecionado',
        value: targetMember
          ? `${targetMember} — ${targetMember.user.tag}`
          : '*nenhum — escolha no menu abaixo*',
      },
      { name: '📋 Situação atual', value: targetStatus(guild, targetMember) },
    );

  const userSelect = new UserSelectMenuBuilder()
    .setCustomId(`modpanel:user:${ownerId}`)
    .setPlaceholder(targetMember ? `Trocar usuário: ${targetMember.displayName}` : 'Selecione um usuário')
    .setMinValues(1)
    .setMaxValues(1);

  const buttons = actions.map((a) =>
    new ButtonBuilder()
      .setCustomId(openActionId(ownerId, a.key, a.needsTarget ? targetId : '0'))
      .setLabel(a.label)
      .setEmoji(a.emoji)
      .setStyle(a.style)
      .setDisabled(a.needsTarget && !selected),
  );

  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + 5)));
  }

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(userSelect), ...rows],
  };
}

function buildReasonInput(label = 'Motivo') {
  return new TextInputBuilder()
    .setCustomId('reason')
    .setLabel(label)
    .setPlaceholder('Opcional — ficará registrado no log')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(400)
    .setRequired(false);
}

function buildActionModal(ownerId, action, targetId) {
  const titles = {
    castigo: 'Aplicar castigo',
    mute: 'Aplicar mute',
    ban: 'Banir usuário',
    unban: 'Desbanir por ID',
    warn: 'Aplicar aviso',
    unwarn: 'Remover aviso',
  };
  const modal = new ModalBuilder()
    .setCustomId(privateActionId(ownerId, action, targetId))
    .setTitle(titles[action] || 'Moderação');

  if (action === 'castigo' || action === 'mute') {
    const duration = new TextInputBuilder()
      .setCustomId('duration')
      .setLabel(action === 'mute' ? 'Duração (vazio = permanente)' : 'Duração')
      .setPlaceholder('Ex.: 30m, 2h, 1d ou 1h30m')
      .setStyle(TextInputStyle.Short)
      .setMaxLength(30)
      .setRequired(action === 'castigo');
    modal.addComponents(new ActionRowBuilder().addComponents(duration));
  }

  if (action === 'unban') {
    const userId = new TextInputBuilder()
      .setCustomId('user_id')
      .setLabel('ID do usuário banido')
      .setPlaceholder('Cole o ID do usuário')
      .setStyle(TextInputStyle.Short)
      .setMinLength(16)
      .setMaxLength(24)
      .setRequired(true);
    modal.addComponents(new ActionRowBuilder().addComponents(userId));
  }

  modal.addComponents(new ActionRowBuilder().addComponents(buildReasonInput()));
  return modal;
}

function ephemeralError(interaction, description) {
  const payload = { embeds: [embeds.error(description)], ephemeral: true };
  if (interaction.deferred) return interaction.editReply({ embeds: payload.embeds, components: [] });
  if (interaction.replied) return interaction.followUp(payload);
  return interaction.reply(payload);
}

function validateOwner(interaction, parsed) {
  if (!parsed || interaction.user.id !== parsed.ownerId) {
    return 'Este painel pertence a outro moderador ou expirou.';
  }
  if (!hasPanelPermission(interaction.member)) {
    return 'Você não tem permissão para usar este painel.';
  }
  return null;
}

function canDoAction(member, action) {
  const available = availableActions(member);
  return available.some((a) => a.key === action);
}

async function openPanel(channel, member, targetMember = null) {
  return channel.send({
    ...buildPanel(channel.guild, member.id, targetMember),
  });
}

async function handleCommand(interaction) {
  if (!interaction.inGuild()) {
    return ephemeralError(interaction, 'Este painel só pode ser usado dentro de um servidor.');
  }
  if (!hasPanelPermission(interaction.member)) {
    return ephemeralError(interaction, 'Você não tem permissão para usar este painel.');
  }

  const selectedUser = interaction.options.getUser('usuario');
  const targetMember = selectedUser
    ? await interaction.guild.members.fetch(selectedUser.id).catch(() => null)
    : null;
  if (selectedUser && !targetMember) {
    return ephemeralError(interaction, 'O usuário selecionado não está mais no servidor.');
  }

  return interaction.reply({
    ...buildPanel(interaction.guild, interaction.user.id, targetMember),
    ephemeral: true,
  });
}

async function handleUserSelect(interaction) {
  const parsed = parsePanelId(interaction.customId);
  const error = validateOwner(interaction, parsed);
  if (error) return ephemeralError(interaction, error);

  const targetId = interaction.values[0];
  const targetMember = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!targetMember) return ephemeralError(interaction, 'Esse membro não está mais no servidor.');

  return interaction.update(buildPanel(interaction.guild, interaction.user.id, targetMember));
}

async function handleButton(interaction, client) {
  const parsed = parsePanelId(interaction.customId);
  const error = validateOwner(interaction, parsed);
  if (error) return ephemeralError(interaction, error);

  if (!canDoAction(interaction.member, parsed.action)) {
    return ephemeralError(interaction, 'Você não tem permissão para essa ação.');
  }

  if (parsed.kind === 'open') {
    if (parsed.action === 'unban') {
      return interaction.showModal(buildActionModal(interaction.user.id, 'unban', '0'));
    }
    if (parsed.targetId === '0') {
      return ephemeralError(interaction, 'Selecione um usuário antes de aplicar a ação.');
    }
    return interaction.showModal(buildActionModal(
      interaction.user.id,
      parsed.action,
      parsed.targetId,
    ));
  }

  if (parsed.kind === 'quick') {
    if (parsed.targetId === '0') {
      return ephemeralError(interaction, 'Selecione um usuário antes de aplicar a ação.');
    }
    await interaction.deferReply({ ephemeral: true });
    return executeQuickAction(interaction, client, parsed.action, parsed.targetId);
  }

  return ephemeralError(interaction, 'Ação de moderação inválida.');
}

function cleanReason(interaction, required = false) {
  const value = interaction.fields.fields.has('reason')
    ? interaction.fields.getTextInputValue('reason')
    : '';
  const clean = value.replace(/\s+/g, ' ').trim().slice(0, 400);
  return clean || (required ? 'Não informado' : '');
}

function auditReason(reason, moderator) {
  return `${reason} — por ${moderator.tag}`.slice(0, 512);
}

function validateDuration(value, required) {
  const clean = String(value || '').trim();
  if (!clean && !required) return { ok: true, durationMs: null };
  const durationMs = parseDuration(clean);
  if (!durationMs) {
    return { ok: false, reason: 'Tempo inválido. Use algo como `30m`, `2h`, `1d` ou `1h30m`.' };
  }
  if (durationMs > MAX_DURATION_MS) {
    return { ok: false, reason: 'O tempo máximo é de **28 dias**.' };
  }
  return { ok: true, durationMs };
}

function validateTarget(interaction, member) {
  if (!member) return { ok: false, reason: 'O membro não está mais no servidor.' };
  return canModerate(interaction.member, member, interaction.guild.members.me);
}

function botPermissionError(interaction, action) {
  const me = interaction.guild.members.me;
  if (action === 'ban' || action === 'unban') {
    return me.permissions.has(PermissionFlagsBits.BanMembers)
      ? null
      : 'Eu preciso da permissão **Banir Membros**.';
  }
  if (action === 'mute' || action === 'unmute') {
    return me.permissions.has(PermissionFlagsBits.ManageRoles)
      ? null
      : 'Eu preciso da permissão **Gerenciar Cargos**.';
  }
  if (action === 'warn' || action === 'unwarn') {
    return null;
  }
  return me.permissions.has(PermissionFlagsBits.ModerateMembers)
    ? null
    : 'Eu preciso da permissão **Moderar Membros**.';
}

async function privateActionPayload({
  action,
  target,
  interaction,
  reason,
  duration,
  title,
}) {
  return buildActionPayload({
    action,
    target,
    moderator: interaction.member,
    reason,
    duration,
    title,
    privateOwnerId: interaction.user.id,
  });
}

async function executeBan(interaction, targetId, reason) {
  const permissionError = botPermissionError(interaction, 'ban');
  if (permissionError) return ephemeralError(interaction, permissionError);

  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  const check = validateTarget(interaction, member);
  if (!check.ok) return ephemeralError(interaction, check.reason);

  await interaction.guild.bans.create(targetId, {
    reason: auditReason(reason, interaction.user),
    deleteMessageSeconds: 0,
  });
  const payload = await privateActionPayload({
    action: 'ban',
    target: { member, user: member.user, id: member.id },
    interaction,
    reason,
    title: '🔨 Membro banido',
  });
  return interaction.editReply(payload);
}

async function executeTimeout(interaction, targetId, reason, durationMs) {
  const permissionError = botPermissionError(interaction, 'castigo');
  if (permissionError) return ephemeralError(interaction, permissionError);

  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  const check = validateTarget(interaction, member);
  if (!check.ok) return ephemeralError(interaction, check.reason);

  await member.timeout(durationMs, auditReason(reason, interaction.user));
  const payload = await privateActionPayload({
    action: 'castigo',
    target: { member, user: member.user, id: member.id },
    interaction,
    reason,
    duration: humanizeDuration(durationMs),
    title: '⛔ Membro de castigo',
  });
  return interaction.editReply(payload);
}

async function executeMute(interaction, client, targetId, reason, durationMs) {
  const permissionError = botPermissionError(interaction, 'mute');
  if (permissionError) return ephemeralError(interaction, permissionError);

  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  const check = validateTarget(interaction, member);
  if (!check.ok) return ephemeralError(interaction, check.reason);

  const role = await ensureMutedRole(interaction.guild);
  if (role.position >= interaction.guild.members.me.roles.highest.position) {
    return ephemeralError(
      interaction,
      'O cargo **Mutado** está acima do meu cargo. Ajuste a hierarquia do servidor.',
    );
  }
  if (!member.roles.cache.has(role.id)) {
    await member.roles.add(role, auditReason(reason, interaction.user));
  }

  const expiresAt = durationMs ? Date.now() + durationMs : null;
  muteScheduler.cancel(interaction.guild.id, targetId);
  db.addMute(interaction.guild.id, targetId, expiresAt);
  if (expiresAt) muteScheduler.schedule(client, interaction.guild.id, targetId, expiresAt);

  const action = expiresAt ? 'tempmute' : 'mute';
  const payload = await privateActionPayload({
    action,
    target: { member, user: member.user, id: member.id },
    interaction,
    reason,
    duration: durationMs ? humanizeDuration(durationMs) : null,
    title: expiresAt ? '⏳ Mute temporário' : '🔇 Membro mutado',
  });
  return interaction.editReply(payload);
}

async function executeUnban(interaction, reason) {
  const permissionError = botPermissionError(interaction, 'unban');
  if (permissionError) return ephemeralError(interaction, permissionError);

  const rawId = interaction.fields.getTextInputValue('user_id').trim();
  const targetId = parseUserId(rawId);
  if (!targetId) {
    return ephemeralError(interaction, 'ID inválido. Ative o modo desenvolvedor e copie o ID do usuário banido.');
  }
  const ban = await interaction.guild.bans.fetch(targetId).catch(() => null);
  if (!ban) return ephemeralError(interaction, 'Esse usuário não está banido neste servidor.');

  await interaction.guild.bans.remove(targetId, auditReason(reason, interaction.user));
  return interaction.editReply({
    embeds: [embeds.success(`**${ban.user.tag}** (<@${targetId}>) foi desbanido.`)],
    components: [],
  });
}

async function executeWarn(interaction, targetId, reason) {
  if (!reason) {
    return ephemeralError(interaction, 'Informe o motivo do aviso.');
  }
  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  const check = validateTarget(interaction, member);
  if (!check.ok) return ephemeralError(interaction, check.reason);

  db.addWarning(interaction.guild.id, targetId, reason, interaction.user.id);
  const warnings = db.getWarnings(interaction.guild.id, targetId);

  return interaction.editReply({
    embeds: [embeds.success(`${member} recebeu um aviso. Total: **${warnings.length}**.`)],
    components: [],
  });
}

async function executeUnwarn(interaction, targetId) {
  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!member) return ephemeralError(interaction, 'Membro não encontrado.');

  const removed = db.removeWarning(interaction.guild.id, targetId);
  if (!removed) {
    return ephemeralError(interaction, 'Esse membro não tem avisos para remover.');
  }
  const warnings = db.getWarnings(interaction.guild.id, targetId);
  return interaction.editReply({
    embeds: [embeds.success(`Aviso removido de ${member}. Restantes: **${warnings.length}**.`)],
    components: [],
  });
}

async function executeDisconnect(interaction, targetId) {
  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!member) return ephemeralError(interaction, 'Membro não encontrado.');
  if (!member.voice?.channelId) {
    return ephemeralError(interaction, 'Esse membro não está em uma call.');
  }
  if (!member.voice.disconnectable) {
    return ephemeralError(interaction, 'Não consigo desconectar esse membro.');
  }
  await member.voice.disconnect(`Desconectado por ${interaction.user.tag}`);
  return interaction.editReply({
    embeds: [embeds.success(`${member} foi desconectado da call.`)],
    components: [],
  });
}

async function executeQuickAction(interaction, client, action, targetId) {
  try {
    const permissionError = botPermissionError(interaction, action);
    if (permissionError) return ephemeralError(interaction, permissionError);

    if (action === 'unban') {
      const ban = await interaction.guild.bans.fetch(targetId).catch(() => null);
      if (!ban) return ephemeralError(interaction, 'Esse usuário não está mais banido.');
      await interaction.guild.bans.remove(targetId, `Ban revogado por ${interaction.user.tag}`);
      return interaction.editReply({
        embeds: [embeds.success(`O ban de **${ban.user.tag}** (<@${targetId}>) foi **revogado**.`)],
        components: [],
      });
    }

    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    const check = validateTarget(interaction, member);
    if (!check.ok) return ephemeralError(interaction, check.reason);

    if (action === 'unmute') {
      const roleId = db.getMutedRoleId(interaction.guild.id);
      const hasRole = Boolean(roleId && member.roles.cache.has(roleId));
      const mute = db.getMute(interaction.guild.id, targetId);
      if (!hasRole && !mute) return ephemeralError(interaction, 'Esse membro não está mutado.');

      if (hasRole) {
        await member.roles.remove(roleId, `Desmutado por ${interaction.user.tag}`);
      }
      muteScheduler.cancel(interaction.guild.id, targetId);
      db.removeMute(interaction.guild.id, targetId);
      return interaction.editReply({
        embeds: [embeds.success(`${member} foi **desmutado**.`)],
        components: [],
      });
    }

    const timeoutUntil = Number(member.communicationDisabledUntilTimestamp) || 0;
    if (timeoutUntil <= Date.now()) {
      return ephemeralError(interaction, 'Esse membro não está de castigo.');
    }
    await member.timeout(null, `Castigo removido por ${interaction.user.tag}`);
    return interaction.editReply({
      embeds: [embeds.success(`O castigo de ${member} foi **removido**.`)],
      components: [],
    });
  } catch (error) {
    console.error(`[modpanel:${action}]`, error);
    return ephemeralError(interaction, 'Não consegui concluir a ação. Confira minhas permissões e a hierarquia de cargos.');
  }
}

async function handleModal(interaction, client) {
  const parsed = parsePanelId(interaction.customId);
  const error = validateOwner(interaction, parsed);
  if (error) return ephemeralError(interaction, error);

  if (!canDoAction(interaction.member, parsed.action)) {
    return ephemeralError(interaction, 'Você não tem permissão para essa ação.');
  }

  if (parsed.kind !== 'submit') {
    return ephemeralError(interaction, 'Formulário de moderação inválido.');
  }

  await interaction.deferReply({ ephemeral: true });
  const reason = cleanReason(interaction);

  try {
    if (parsed.action === 'unban') return executeUnban(interaction, reason);
    if (parsed.targetId === '0') return ephemeralError(interaction, 'Selecione um usuário antes de aplicar a ação.');

    if (parsed.action === 'warn') return executeWarn(interaction, parsed.targetId, reason || 'Não informado');
    if (parsed.action === 'unwarn') return executeUnwarn(interaction, parsed.targetId);
    if (parsed.action === 'disconnect') return executeDisconnect(interaction, parsed.targetId);
    if (parsed.action === 'ban') return executeBan(interaction, parsed.targetId, reason || 'Não informado');

    const durationValue = interaction.fields.getTextInputValue('duration');
    const duration = validateDuration(durationValue, parsed.action === 'castigo');
    if (!duration.ok) return ephemeralError(interaction, duration.reason);
    if (parsed.action === 'castigo') {
      return executeTimeout(interaction, parsed.targetId, reason || 'Não informado', duration.durationMs);
    }
    return executeMute(interaction, client, parsed.targetId, reason || 'Não informado', duration.durationMs);
  } catch (actionError) {
    console.error(`[modpanel:${parsed.action}]`, actionError);
    return ephemeralError(
      interaction,
      'Não consegui concluir a ação. Confira minhas permissões e a hierarquia de cargos.',
    );
  }
}

async function syncCommand(client) {
  const commands = await client.application.commands.fetch();
  const existing = commands.find(
    (command) => command.name === MODERATION_COMMAND.name && command.type === ApplicationCommandType.ChatInput,
  );
  if (!existing) {
    await client.application.commands.create(MODERATION_COMMAND);
    return 'created';
  }

  if (!existing.equals(MODERATION_COMMAND, true)) {
    await existing.edit(MODERATION_COMMAND);
    return 'updated';
  }
  return 'unchanged';
}

module.exports = {
  MODERATION_COMMAND,
  buildPanel,
  handleButton,
  handleCommand,
  handleModal,
  handleUserSelect,
  hasPanelPermission,
  isRegistrar,
  isStaff,
  isAdmin,
  parsePanelId,
  openPanel,
  syncCommand,
  validateDuration,
};
