'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const embeds = require('./embeds');
const { renderModCard } = require('./canvas');

/** Extrai um ID de usuário de uma menção <@id> ou ID puro. */
function parseUserId(token) {
  if (!token) return null;
  const m = token.match(/^<@!?(\d+)>$/) || token.match(/^(\d{16,20})$/);
  return m ? m[1] : null;
}

/**
 * Resolve o alvo a partir dos args. Retorna { member, user, id } ou null.
 * Para ban, o alvo pode não estar no servidor (usa user).
 */
async function resolveTarget(message, token) {
  const mentioned = message.mentions.members?.first();
  if (mentioned) return { member: mentioned, user: mentioned.user, id: mentioned.id };

  const id = parseUserId(token);
  if (!id) return null;

  const member = await message.guild.members.fetch(id).catch(() => null);
  if (member) return { member, user: member.user, id };

  const user = await message.client.users.fetch(id).catch(() => null);
  if (user) return { member: null, user, id };
  return null;
}

/** Botão de reversão para a ação (unban/unmute/untimeout). */
function reverseButton(action, userId, privateOwnerId = null) {
  const map = {
    ban: { id: 'unban', label: 'Revogar Ban', emoji: '♻️', style: ButtonStyle.Success },
    mute: { id: 'unmute', label: 'Desmutar', emoji: '🔊', style: ButtonStyle.Success },
    tempmute: { id: 'unmute', label: 'Desmutar', emoji: '🔊', style: ButtonStyle.Success },
    castigo: { id: 'untimeout', label: 'Remover Castigo', emoji: '🕊️', style: ButtonStyle.Success },
  };
  const cfg = map[action];
  if (!cfg) return null;
  const customId = privateOwnerId
    ? `modpanel:quick:${privateOwnerId}:${cfg.id}:${userId}`
    : `mod:${cfg.id}:${userId}`;
  return new ButtonBuilder()
    .setCustomId(customId)
    .setLabel(cfg.label)
    .setEmoji(cfg.emoji)
    .setStyle(cfg.style);
}

/** Monta o payload final (imagem + embed + botão) de uma ação de moderação. */
async function buildActionPayload({
  action,
  target,
  moderator,
  reason,
  duration,
  title,
  privateOwnerId = null,
}) {
  const displayName = target.member ? target.member.displayName : target.user.username;
  const avatarURL = (target.member || target.user).displayAvatarURL({
    extension: 'png',
    size: 256,
    forceStatic: true,
  });

  const buffer = await renderModCard({
    action,
    displayName,
    avatarURL,
    moderatorName: moderator.user.username,
    reason,
    duration,
  });
  const file = new AttachmentBuilder(buffer, { name: 'mod.png' });

  const embed = embeds
    .base()
    .setTitle(title)
    .setImage('attachment://mod.png')
    .addFields(
      { name: '👤 Membro', value: `<@${target.id}>`, inline: true },
      { name: '🛡️ Moderador', value: `${moderator}`, inline: true },
    );
  if (duration) embed.addFields({ name: '⏱️ Duração', value: duration, inline: true });
  embed.addFields({ name: '📝 Motivo', value: reason || 'Não informado' });

  const btn = reverseButton(action, target.id, privateOwnerId);
  const components = btn ? [new ActionRowBuilder().addComponents(btn)] : [];

  return { embeds: [embed], files: [file], components };
}

module.exports = { parseUserId, resolveTarget, buildActionPayload };
