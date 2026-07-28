'use strict';

const { PermissionFlagsBits } = require('discord.js');
const db = require('../database/db');

/**
 * Converte "10m", "2h", "1d", "30s", "1h30m" em milissegundos.
 * Retorna null se inválido. Sem unidade => assume minutos.
 */
function parseDuration(input) {
  if (!input) return null;
  const str = String(input).toLowerCase().trim().replace(/\s+/g, '');

  // só número => minutos
  if (/^\d+$/.test(str)) {
    const ms = parseInt(str, 10) * 60 * 1000;
    return Number.isSafeInteger(ms) && ms > 0 ? ms : null;
  }

  // O modo sticky garante que toda a entrada seja válida; não aceita texto solto.
  const re = /(\d+)(segundos?|seg|s|minutos?|min|m|horas?|hr|h|dias?|d)/gy;
  const units = {
    s: 1000, seg: 1000, segundo: 1000, segundos: 1000,
    m: 60000, min: 60000, minuto: 60000, minutos: 60000,
    h: 3600000, hr: 3600000, hora: 3600000, horas: 3600000,
    d: 86400000, dia: 86400000, dias: 86400000,
  };
  let ms = 0;
  let consumed = 0;
  let m;
  while ((m = re.exec(str)) !== null) {
    ms += parseInt(m[1], 10) * units[m[2]];
    consumed = re.lastIndex;
  }
  return consumed === str.length && Number.isSafeInteger(ms) && ms > 0 ? ms : null;
}

/** Formata ms em texto pt-BR: "2 dias 3 horas", "45 minutos", "30 segundos". */
function humanizeDuration(ms) {
  const s = Math.round(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d} ${d === 1 ? 'dia' : 'dias'}`);
  if (h) parts.push(`${h} ${h === 1 ? 'hora' : 'horas'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'minuto' : 'minutos'}`);
  if (sec && !d && !h) parts.push(`${sec} ${sec === 1 ? 'segundo' : 'segundos'}`);
  return parts.slice(0, 2).join(' ') || '0 segundos';
}

/**
 * Garante que exista o cargo "Mutado" e que ele bloqueie fala/mensagem
 * em todos os canais. Retorna o Role.
 */
async function ensureMutedRole(guild) {
  let roleId = db.getMutedRoleId(guild.id);
  let role = roleId ? guild.roles.cache.get(roleId) : null;

  if (!role) {
    role = guild.roles.cache.find((r) => r.name.toLowerCase() === 'mutado');
  }

  if (!role) {
    role = await guild.roles.create({
      name: 'Mutado',
      color: 0x607D8B,
      reason: 'Cargo de silenciamento da Illusion Community',
      permissions: [],
    });
  }

  db.setMutedRoleId(guild.id, role.id);

  // Aplica overwrites de negação nos canais (best-effort)
  const me = guild.members.me;
  for (const channel of guild.channels.cache.values()) {
    try {
      const perms = channel.permissionOverwrites;
      if (!perms) continue;
      const deny = {};
      if (channel.isTextBased?.()) {
        deny.SendMessages = false;
        deny.AddReactions = false;
        deny.CreatePublicThreads = false;
        deny.CreatePrivateThreads = false;
        deny.SendMessagesInThreads = false;
      }
      if (channel.isVoiceBased?.()) {
        deny.Speak = false;
        deny.Connect = false;
      }
      if (Object.keys(deny).length && me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
        await perms.edit(role, deny, { reason: 'Configuração do cargo Mutado' }).catch(() => {});
      }
    } catch {
      /* ignora canais sem overwrite */
    }
  }

  return role;
}

/**
 * Verifica se `moderator` pode aplicar ação em `target`.
 * Retorna { ok: boolean, reason?: string }.
 */
function canModerate(moderator, target, botMember) {
  if (!target) return { ok: false, reason: 'Membro não encontrado no servidor.' };
  if (target.id === moderator.id) return { ok: false, reason: 'Você não pode fazer isso com você mesmo.' };
  if (target.id === botMember.id) return { ok: false, reason: 'Não posso fazer isso comigo mesmo. 🙃' };
  if (target.id === moderator.guild.ownerId) return { ok: false, reason: 'Não é possível moderar o dono do servidor.' };

  if (moderator.id !== moderator.guild.ownerId &&
      moderator.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
    return { ok: false, reason: 'Você não pode moderar alguém com cargo igual ou superior ao seu.' };
  }
  if (target.roles.highest.comparePositionTo(botMember.roles.highest) >= 0) {
    return { ok: false, reason: 'Meu cargo é inferior ao do membro. Mova meu cargo para cima na hierarquia.' };
  }
  return { ok: true };
}

module.exports = { parseDuration, humanizeDuration, ensureMutedRole, canModerate };
