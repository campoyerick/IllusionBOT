'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const db = require('../../database/db');
const sessions = require('../../utils/sessions');
const embeds = require('../../utils/embeds');
const { getWeekKey } = require('../../utils/time');
const { pinLeader } = require('../../utils/rankings');
const { renderTopCard } = require('../../utils/canvas');

/** Junta o tempo salvo no banco com as sessões ativas ao vivo. */
function buildLeaderboard(guildId, mode, applyReset = true) {
  const map = new Map();
  const weekKey = getWeekKey();
  const base =
    mode === 'total'
      ? db.getTotalRanking(guildId)
      : db.getWeekRanking(guildId, weekKey);
  for (const { userId, seconds } of base) map.set(userId, seconds);

  // Soma o tempo das sessões ativas (pertence à semana atual e ao total)
  for (const k of sessions.active.keys()) {
    const [gid, uid] = k.split(':');
    if (gid !== guildId) continue;
    map.set(uid, (map.get(uid) || 0) + sessions.getLive(gid, uid));
  }

  const reset = applyReset ? db.getCallRankingReset(guildId) : null;
  const useBaseline = reset && (mode === 'total' || reset.weekKey === weekKey);

  const entries = [...map.entries()]
    .map(([userId, seconds]) => ({
      userId,
      seconds: Math.max(
        0,
        seconds - (useBaseline ? Number(reset.baselines[userId]?.[mode]) || 0 : 0),
      ),
    }))
    .filter((e) => e.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds || a.userId.localeCompare(b.userId));

  return pinLeader(
    entries,
    db.getRankingLeader(guildId, 'call'),
    (userId) => ({ userId, seconds: 0 }),
  );
}

function buildComponents(mode) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('topcall:week')
      .setLabel('Semana')
      .setEmoji('📅')
      .setStyle(mode === 'week' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('topcall:total')
      .setLabel('Geral')
      .setEmoji('🌐')
      .setStyle(mode === 'total' ? ButtonStyle.Primary : ButtonStyle.Secondary),
  );
  return [row];
}

/** Resolve nome + avatar de cada userId (usa cache; busca o que faltar). */
async function resolveEntries(guild, board) {
  const out = [];
  for (const { userId, seconds } of board) {
    let member = guild.members.cache.get(userId);
    if (!member) member = await guild.members.fetch(userId).catch(() => null);
    out.push({
      displayName: member ? member.displayName : 'Desconhecido',
      avatarURL: member
        ? member.displayAvatarURL({ extension: 'png', size: 64, forceStatic: true })
        : 'https://cdn.discordapp.com/embed/avatars/0.png',
      seconds,
    });
  }
  return out;
}

/** Monta o payload (imagem + embed + botões) do ranking. */
async function buildRanking(guild, mode = 'week') {
  const board = buildLeaderboard(guild.id, mode).slice(0, 10);
  const entries = await resolveEntries(guild, board);

  const title = mode === 'total' ? 'Top Call — Geral' : 'Top Call — Semana';
  const subtitle = mode === 'total' ? 'Acumulado geral' : getWeekKey();

  const buffer = await renderTopCard({ title, subtitle, entries });
  const file = new AttachmentBuilder(buffer, { name: 'topcall.png' });

  const embed = embeds
    .base()
    .setTitle(`🏆 ${title}`)
    .setImage('attachment://topcall.png');

  const reset = db.getCallRankingReset(guild.id);
  if (reset) {
    const resetDate = new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date(reset.at));
    embed.setFooter({ text: `${guild.name} • temporada iniciada em ${resetDate}` });
  }

  if (board.length === 0) {
    embed.setDescription('Ainda não há tempo de call registrado. Entra numa call! 🎧');
  }

  return { embeds: [embed], files: [file], components: buildComponents(mode) };
}

module.exports = {
  name: 'top call',
  aliases: ['topcall'],
  async execute({ message }) {
    await message.reply(await buildRanking(message.guild, 'week'));
  },
  buildRanking,
  buildLeaderboard,
};
