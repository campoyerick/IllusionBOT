'use strict';

/**
 * API de domínio do bot. Persistência: MySQL (Prisma) via ./mysql.js,
 * com backup em data/store.json.
 */

const mysql = require('./mysql');
const { state, save, flush, flushAsync } = mysql;

async function load() {
  await mysql.load();
  sanitizeAllRegistrationRoles();
}

/** Remove cargos protegidos (bypass/staff/VIP) de todos os slots de registro. */
function sanitizeAllRegistrationRoles() {
  const blocked = protectedRegRoleIds();
  let cleared = false;
  for (const [guildId, g] of Object.entries(state.guilds || {})) {
    const roles = g?.registration?.roles;
    if (!roles) continue;
    for (const k of Object.keys(roles)) {
      if (roles[k] && blocked.has(String(roles[k]))) {
        console.warn(
          `[db] Registro: removido cargo protegido ${roles[k]} do slot "${k}" (guild ${guildId}).`,
        );
        roles[k] = null;
        cleared = true;
      }
    }
  }
  if (cleared) save();
  return cleared;
}

function getGuild(guildId) {
  if (!state.guilds[guildId]) {
    state.guilds[guildId] = {
      ignoredChannels: [],
      users: {},
      mutes: {},
      warnings: {},
      mod: { mutedRoleId: null },
    };
  }
  const g = state.guilds[guildId];
  if (!g.ignoredChannels) g.ignoredChannels = [];
  if (!g.users) g.users = {};
  if (!g.mutes) g.mutes = {};
  if (!g.warnings) g.warnings = {};
  if (!g.mod) g.mod = { mutedRoleId: null };
  if (!g.rankingResets || typeof g.rankingResets !== 'object') g.rankingResets = {};
  if (!g.rankingLeaders || typeof g.rankingLeaders !== 'object') g.rankingLeaders = {};
  return g;
}

// ----- Sistema de Avisos (warns) -----

function getWarnings(guildId, userId) {
  const g = getGuild(guildId);
  if (!Array.isArray(g.warnings[userId])) return [];
  return g.warnings[userId].map((w) => ({
    reason: w.reason || 'Não informado',
    moderatorId: w.moderatorId || null,
    at: Number(w.at) || 0,
  }));
}

function addWarning(guildId, userId, reason, moderatorId) {
  const g = getGuild(guildId);
  if (!Array.isArray(g.warnings[userId])) g.warnings[userId] = [];
  g.warnings[userId].push({
    reason: String(reason || 'Não informado').trim().slice(0, 400),
    moderatorId: String(moderatorId || ''),
    at: Date.now(),
  });
  save();
}

function removeWarning(guildId, userId, index) {
  const g = getGuild(guildId);
  const list = g.warnings[userId];
  if (!Array.isArray(list) || list.length === 0) return null;
  const i = Number.isFinite(index) ? index : list.length - 1;
  if (i < 0 || i >= list.length) return null;
  const removed = list.splice(i, 1)[0];
  if (list.length === 0) delete g.warnings[userId];
  save();
  return removed || null;
}

// ----- Moderação: cargo Mutado -----

function getMutedRoleId(guildId) {
  return getGuild(guildId).mod.mutedRoleId || null;
}

function setMutedRoleId(guildId, roleId) {
  getGuild(guildId).mod.mutedRoleId = roleId;
  save();
}

// ----- Moderação: mutes temporários -----

/** Registra um mute temporário. expiresAt em ms (null = permanente). */
function addMute(guildId, userId, expiresAt) {
  getGuild(guildId).mutes[userId] = { expiresAt: expiresAt || null };
  save();
}

function removeMute(guildId, userId) {
  const g = getGuild(guildId);
  if (g.mutes[userId]) {
    delete g.mutes[userId];
    save();
  }
}

function getMute(guildId, userId) {
  return getGuild(guildId).mutes[userId] || null;
}

/** Retorna [{ guildId, userId, expiresAt }] de todos os mutes temporários. */
function getAllTempMutes() {
  const out = [];
  for (const [guildId, g] of Object.entries(state.guilds)) {
    for (const [userId, m] of Object.entries(g.mutes || {})) {
      if (m.expiresAt) out.push({ guildId, userId, expiresAt: m.expiresAt });
    }
  }
  return out;
}

function getUser(guildId, userId) {
  const g = getGuild(guildId);
  if (!g.users[userId]) {
    g.users[userId] = { weeks: {}, total: 0, messages: 0 };
  }
  const u = g.users[userId];
  if (!u.weeks) u.weeks = {};
  if (typeof u.total !== 'number') u.total = 0;
  if (!Number.isFinite(u.messages) || u.messages < 0) u.messages = 0;
  return u;
}

// ----- Canais ignorados -----

function isChannelIgnored(guildId, channelId) {
  return getGuild(guildId).ignoredChannels.includes(channelId);
}

function toggleIgnoredChannel(guildId, channelId) {
  const g = getGuild(guildId);
  const idx = g.ignoredChannels.indexOf(channelId);
  let ignored;
  if (idx === -1) {
    g.ignoredChannels.push(channelId);
    ignored = true;
  } else {
    g.ignoredChannels.splice(idx, 1);
    ignored = false;
  }
  save();
  return ignored;
}

function getIgnoredChannels(guildId) {
  return [...getGuild(guildId).ignoredChannels];
}

// ----- Tempo em call -----

/** Adiciona `seconds` ao usuário na semana informada. */
function addTime(guildId, userId, weekKey, seconds) {
  if (!seconds || seconds <= 0) return;
  const u = getUser(guildId, userId);
  u.weeks[weekKey] = (u.weeks[weekKey] || 0) + seconds;
  u.total += seconds;
  save();
}

function getUserWeek(guildId, userId, weekKey) {
  const u = getUser(guildId, userId);
  return u.weeks[weekKey] || 0;
}

function getUserTotal(guildId, userId) {
  return getUser(guildId, userId).total;
}

// ----- Mensagens -----

/** Registra uma mensagem enviada pelo membro e retorna o novo total. */
function addMessage(guildId, userId) {
  const u = getUser(guildId, userId);
  u.messages += 1;
  save();
  return u.messages;
}

function getMessageCount(guildId, userId) {
  return getUser(guildId, userId).messages;
}

/** Retorna array [{ userId, seconds }] ordenado desc para a semana. */
function getWeekRanking(guildId, weekKey) {
  const g = getGuild(guildId);
  return Object.entries(g.users)
    .map(([userId, u]) => ({ userId, seconds: u.weeks?.[weekKey] || 0 }))
    .filter((e) => e.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds);
}

/** Retorna array [{ userId, seconds }] ordenado desc no total geral. */
function getTotalRanking(guildId) {
  const g = getGuild(guildId);
  return Object.entries(g.users)
    .map(([userId, u]) => ({ userId, seconds: u.total || 0 }))
    .filter((e) => e.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds);
}

function getTrackedUserIds(guildId) {
  const g = getGuild(guildId);
  return [...new Set([
    ...Object.keys(g.users),
    ...Object.keys(g.profiles || {}),
  ])];
}

// ----- Líderes fixados dos rankings -----

const RANKING_LEADER_TYPES = new Set(['call', 'invites']);

function setRankingLeader(guildId, type, userId) {
  if (!RANKING_LEADER_TYPES.has(type) || !userId) return false;
  getGuild(guildId).rankingLeaders[type] = String(userId);
  save();
  return true;
}

function removeRankingLeader(guildId, type) {
  if (!RANKING_LEADER_TYPES.has(type)) return false;
  const leaders = getGuild(guildId).rankingLeaders;
  if (!(type in leaders)) return false;
  delete leaders[type];
  save();
  return true;
}

function getRankingLeader(guildId, type) {
  if (!RANKING_LEADER_TYPES.has(type)) return null;
  return getGuild(guildId).rankingLeaders[type] || null;
}

function getRankingLeaders(guildId) {
  const leaders = getGuild(guildId).rankingLeaders;
  return Object.fromEntries(
    [...RANKING_LEADER_TYPES]
      .filter((type) => leaders[type])
      .map((type) => [type, leaders[type]]),
  );
}

// ----- Temporadas dos rankings -----

function copyNumericBaselines(baselines, fields) {
  const out = {};
  for (const [userId, values] of Object.entries(baselines || {})) {
    out[userId] = {};
    for (const field of fields) {
      out[userId][field] = Math.max(0, Number(values?.[field]) || 0);
    }
  }
  return out;
}

/** Reinicia os placares de call sem apagar o tempo histórico dos membros. */
function setCallRankingReset(guildId, weekKey, baselines, resetAt = Date.now()) {
  const reset = {
    at: Number(resetAt) || Date.now(),
    weekKey: String(weekKey),
    baselines: copyNumericBaselines(baselines, ['week', 'total']),
  };
  getGuild(guildId).rankingResets.call = reset;
  save();
  return reset;
}

function getCallRankingReset(guildId) {
  const reset = getGuild(guildId).rankingResets.call;
  if (!reset) return null;
  return {
    at: Number(reset.at) || 0,
    weekKey: String(reset.weekKey || ''),
    baselines: copyNumericBaselines(reset.baselines, ['week', 'total']),
  };
}

/** Faz somente convites confirmados depois deste instante valerem no ranking. */
function setInviteRankingReset(guildId, resetAt = Date.now()) {
  const reset = { at: Number(resetAt) || Date.now() };
  getGuild(guildId).rankingResets.invites = reset;
  save();
  return reset;
}

function getInviteRankingReset(guildId) {
  const reset = getGuild(guildId).rankingResets.invites;
  return reset ? { at: Number(reset.at) || 0 } : null;
}

/** Semanas que possuem algum tempo registrado no servidor. */
function getGuildWeekKeys(guildId) {
  const weeks = new Set();
  for (const user of Object.values(getGuild(guildId).users)) {
    for (const [weekKey, seconds] of Object.entries(user.weeks || {})) {
      if (Number(seconds) > 0) weeks.add(weekKey);
    }
  }
  return [...weeks].sort();
}

// ----- Instagram -----

const DEFAULT_IG_VERIFY_PANEL = {
  title: 'Verificação',
  description:
    'A verificação garante a veracidade das postagens. Verifique-se para ter acesso aos canais de mídia.\n\n' +
    '**Como funciona?**\n' +
    '1. Você terá que mostrar seu rosto para um admin;\n' +
    '2. Ninguém terá acesso às provas da sua verificação.\n\n' +
    'Escolha alguma das pessoas abaixo:\n{{verifiers}}\n\n' +
    'Este canal é exclusivo para fotos **originais** do rosto. Conteúdo enganoso ou o descumprimento pode resultar em remoção da verificação.',
  placeholder: 'Selecione um verificador...',
};

const DEFAULT_VERIFIED_ROLE_ID = '1529581828669833256';
const VERIFIER_DOT_EMOJI = '<:591110glowingdotblue:1529581729248051460>';
/** Cargos de gênero exigidos além do Verificado para postar. */
const IG_GENDER_ROLES = {
  boy: '1523774908918661240',
  girl: '1523774909837344889',
};
const IG_CHANNEL_KINDS = ['boy', 'girl'];
const IG_CHANNEL_LABELS = { boy: 'Boy (masculino)', girl: 'Girl (feminino)' };

function getIg(guildId) {
  const g = getGuild(guildId);
  if (!g.instagram) {
    g.instagram = {
      boyChannelId: null,
      girlChannelId: null,
      webhooks: { boy: null, girl: null },
      emojis: { like: '', comment: '', link: '' },
      posts: {},
      verify: null,
    };
  }
  const ig = g.instagram;
  if (!ig.emojis) ig.emojis = { like: '', comment: '', link: '' };
  if (!ig.posts) ig.posts = {};
  if (!ig.webhooks) ig.webhooks = { boy: null, girl: null };
  if (ig.webhooks.boy === undefined) ig.webhooks.boy = null;
  if (ig.webhooks.girl === undefined) ig.webhooks.girl = null;

  // Migração do canal único antigo → mantém como boy se ainda não houver boy/girl.
  if (ig.channelId && !ig.boyChannelId && !ig.girlChannelId) {
    ig.boyChannelId = ig.channelId;
    if (ig.webhook && !ig.webhooks.boy) ig.webhooks.boy = ig.webhook;
    ig.channelId = null;
    ig.webhook = null;
  }

  if (ig.boyChannelId === undefined) ig.boyChannelId = null;
  if (ig.girlChannelId === undefined) ig.girlChannelId = null;

  if (!ig.verify) {
    ig.verify = {
      panelChannelId: null,
      categoryId: null,
      logChannelId: null,
      messageId: null,
      verifiedRoleId: DEFAULT_VERIFIED_ROLE_ID,
      verifierRoleId: null,
      counter: 0,
      open: {},
      panel: { ...DEFAULT_IG_VERIFY_PANEL },
    };
  }
  const v = ig.verify;
  if (!v.open) v.open = {};
  if (v.counter == null) v.counter = 0;
  if (!v.verifiedRoleId) v.verifiedRoleId = DEFAULT_VERIFIED_ROLE_ID;
  if (!v.panel) v.panel = { ...DEFAULT_IG_VERIFY_PANEL };
  for (const k of Object.keys(DEFAULT_IG_VERIFY_PANEL)) {
    if (v.panel[k] == null || v.panel[k] === '') v.panel[k] = DEFAULT_IG_VERIFY_PANEL[k];
  }
  return ig;
}

function getIgVerify(guildId) {
  return getIg(guildId).verify;
}

function setIgVerifyField(guildId, key, value) {
  getIgVerify(guildId)[key] = value;
  return flush(); // config crítica — grava na hora
}

function setIgVerifyPanel(guildId, fields) {
  const v = getIgVerify(guildId);
  for (const k of Object.keys(DEFAULT_IG_VERIFY_PANEL)) {
    if (fields[k] !== undefined) v.panel[k] = fields[k];
  }
  return flush();
}

function nextIgVerifyNumber(guildId) {
  const v = getIgVerify(guildId);
  v.counter = (v.counter || 0) + 1;
  save();
  return v.counter;
}

function addOpenIgVerify(guildId, channelId, data) {
  getIgVerify(guildId).open[channelId] = { ...data, openedAt: Date.now() };
  save();
}

function getOpenIgVerify(guildId, channelId) {
  return getIgVerify(guildId).open[channelId] || null;
}

function removeOpenIgVerify(guildId, channelId) {
  const v = getIgVerify(guildId);
  if (v.open[channelId]) {
    delete v.open[channelId];
    save();
  }
}

function findOpenIgVerifyByUser(guildId, userId) {
  const v = getIgVerify(guildId);
  for (const [channelId, data] of Object.entries(v.open)) {
    if (data.userId === userId) return { channelId, ...data };
  }
  return null;
}

function getIgChannel(guildId, kind) {
  const ig = getIg(guildId);
  if (kind === 'boy') return ig.boyChannelId || null;
  if (kind === 'girl') return ig.girlChannelId || null;
  // Compat: se chamado sem kind, devolve o primeiro configurado.
  return ig.boyChannelId || ig.girlChannelId || null;
}

/** Retorna 'boy' | 'girl' | null conforme o canal. */
function getIgChannelKind(guildId, channelId) {
  if (!channelId) return null;
  const ig = getIg(guildId);
  if (ig.boyChannelId && ig.boyChannelId === channelId) return 'boy';
  if (ig.girlChannelId && ig.girlChannelId === channelId) return 'girl';
  return null;
}

function isIgChannel(guildId, channelId) {
  return getIgChannelKind(guildId, channelId) !== null;
}

/** Define o canal boy/girl. Reseta o webhook daquele lado se o canal mudou. */
function setIgChannel(guildId, kindOrChannelId, maybeChannelId) {
  const ig = getIg(guildId);
  let kind = kindOrChannelId;
  let channelId = maybeChannelId;

  // Compat com assinatura antiga setIgChannel(guildId, channelId)
  if (maybeChannelId === undefined) {
    kind = 'boy';
    channelId = kindOrChannelId;
  }

  if (!IG_CHANNEL_KINDS.includes(kind)) return;

  const field = kind === 'boy' ? 'boyChannelId' : 'girlChannelId';
  if (ig[field] !== channelId) {
    ig.webhooks[kind] = null;
  }
  ig[field] = channelId;
  return flush(); // config crítica — grava na hora
}

function getIgWebhook(guildId, kind) {
  const ig = getIg(guildId);
  if (kind && ig.webhooks?.[kind]) return ig.webhooks[kind];
  // Compat legado
  if (!kind && ig.webhook) return ig.webhook;
  return null;
}

function setIgWebhook(guildId, kindOrCred, maybeCred) {
  const ig = getIg(guildId);
  let kind = kindOrCred;
  let cred = maybeCred;

  if (maybeCred === undefined) {
    // Assinatura antiga setIgWebhook(guildId, cred) → boy
    kind = 'boy';
    cred = kindOrCred;
  }

  if (!IG_CHANNEL_KINDS.includes(kind)) return;
  ig.webhooks[kind] = cred;
  save();
}

function getIgGenderRoleId(kind) {
  return IG_GENDER_ROLES[kind] || null;
}

function getIgEmojis(guildId) {
  return { ...getIg(guildId).emojis };
}

function setIgEmojis(guildId, emojis) {
  getIg(guildId).emojis = {
    like: emojis.like || '',
    comment: emojis.comment || '',
    link: emojis.link || '',
  };
  flush(); // grava na hora para não perder a config em restarts do --watch
}

function addIgPost(guildId, messageId, authorId, kind = null) {
  getIg(guildId).posts[messageId] = { authorId, likes: [], comments: [], kind: kind || null };
  save();
}

function getIgPost(guildId, messageId) {
  return getIg(guildId).posts[messageId] || null;
}

/** Alterna a curtida. Retorna true se passou a curtir, false se descurtiu, null se não achou o post. */
function toggleIgLike(guildId, messageId, userId) {
  const p = getIgPost(guildId, messageId);
  if (!p) return null;
  const i = p.likes.indexOf(userId);
  let liked;
  if (i === -1) {
    p.likes.push(userId);
    liked = true;
  } else {
    p.likes.splice(i, 1);
    liked = false;
  }
  save();
  return liked;
}

function addIgComment(guildId, messageId, userId, text) {
  const p = getIgPost(guildId, messageId);
  if (!p) return false;
  p.comments.push({ userId, text, at: Date.now() });
  save();
  return true;
}

// ----- Perfis de Instagram (globais por usuário) -----

function getIgProfile(userId) {
  return state.igProfiles[userId] || null;
}

function setIgProfile(userId, handle) {
  state.igProfiles[userId] = handle;
  save();
}

// ----- Sistema de Registro -----

const DEFAULT_REG_PANEL = {
  title: 'Registro • Illusion Community',
  description:
    'Bem-vindo(a)! Para liberar o servidor, clique no botão abaixo e preencha o formulário.\n\n' +
    'Vamos pedir sua **idade** e seu **gênero** para te dar os cargos certos. Leva menos de 30 segundos. 💙',
  buttonLabel: 'Registrar-se',
  buttonEmoji: '📝',
  image: null,
};

/** Cargos que nunca devem ser slots do registro (bypass/staff/VIP). */
function protectedRegRoleIds() {
  try {
    const config = require('../config');
    return new Set(
      [
        config.commandsBypassRoleId,
        config.staff?.modRoleId,
        config.staff?.adminRoleId,
        config.staff?.registrarRoleId,
        config.vips?.ouro,
        config.vips?.prata,
        config.vips?.bronze,
      ].filter(Boolean).map(String),
    );
  } catch {
    return new Set(['1523774773048377365']);
  }
}

function getRegistration(guildId) {
  const g = getGuild(guildId);
  if (!g.registration) {
    g.registration = {
      channelId: null,
      messageId: null,
      logChannelId: null,
      roles: {
        verified: null,
        unregistered: null,
        male: null,
        female: null,
        other: null,
        age_13_15: null,
        age_16_17: null,
        age_18plus: null,
      },
      panel: { ...DEFAULT_REG_PANEL },
      registered: {},
    };
  }
  const r = g.registration;
  if (!r.roles) r.roles = {};
  for (const k of ['verified', 'unregistered', 'male', 'female', 'other', 'age_13_15', 'age_16_17', 'age_18plus']) {
    if (!(k in r.roles)) r.roles[k] = null;
  }
  // Garante que bypass/staff/VIP não fiquem como cargo de registro.
  const blocked = protectedRegRoleIds();
  let cleared = false;
  for (const k of Object.keys(r.roles)) {
    if (r.roles[k] && blocked.has(String(r.roles[k]))) {
      r.roles[k] = null;
      cleared = true;
    }
  }
  if (cleared) flush();
  if (!r.panel) r.panel = { ...DEFAULT_REG_PANEL };
  for (const k of Object.keys(DEFAULT_REG_PANEL)) {
    if (!(k in r.panel)) r.panel[k] = DEFAULT_REG_PANEL[k];
  }
  if (!r.registered) r.registered = {};
  return r;
}

function setRegChannel(guildId, channelId) {
  getRegistration(guildId).channelId = channelId;
  save();
}

function setRegLogChannel(guildId, channelId) {
  getRegistration(guildId).logChannelId = channelId;
  save();
}

function setRegMessage(guildId, messageId) {
  getRegistration(guildId).messageId = messageId;
  save();
}

function setRegRole(guildId, key, roleId) {
  const r = getRegistration(guildId);
  if (key in r.roles) {
    r.roles[key] = roleId;
    flush(); // grava na hora — evita cargo errado persistir após restart
  }
}

function setRegPanel(guildId, fields) {
  const r = getRegistration(guildId);
  for (const k of Object.keys(DEFAULT_REG_PANEL)) {
    if (k in fields) r.panel[k] = fields[k];
  }
  save();
}

function addRegistered(guildId, userId, data) {
  getRegistration(guildId).registered[userId] = { ...data, at: Date.now() };
  save();
}

function isRegistered(guildId, userId) {
  return !!getRegistration(guildId).registered[userId];
}

/** Retorna os dados do registro do membro ou null. */
function getRegisteredUser(guildId, userId) {
  return getRegistration(guildId).registered[userId] || null;
}

// ----- Sistema de Tickets -----

const TICKET_ARROW_EMOJI = '<a:259419darkbluearrow:1529194992021798943>';

const DEFAULT_TICKET_CATEGORIES = [
  {
    id: 'denuncias',
    label: 'Denúncias',
    emoji: TICKET_ARROW_EMOJI,
    description: 'Reportar um membro do servidor.',
  },
  {
    id: 'apelacoes',
    label: 'Apelações',
    emoji: TICKET_ARROW_EMOJI,
    description: 'Recorrer de punições recebidas.',
  },
  {
    id: 'reportar-staff',
    label: 'Reportar Staff',
    emoji: TICKET_ARROW_EMOJI,
    description: 'Denunciar um membro da equipe.',
  },
  {
    id: 'remocao-cargo',
    label: 'Remoção de Cargo',
    emoji: TICKET_ARROW_EMOJI,
    description: 'Solicitar remoção de cargos.',
  },
];

const DEFAULT_TICKET_PANEL = {
  title: 'Suporte',
  description:
    'Alguém no servidor está te incomodando? Utilize esse sistema para reportar um membro ou pedir suporte.\n\n' +
    '**Como usar:**\n' +
    '`01` Escolha uma das opções abaixo;\n' +
    '`02` Preencha o formulário;\n' +
    '`03` Aguarde nosso atendimento.\n\n' +
    'Horário de atendimento garantido: 13:00 até às 23:00.',
  placeholder: 'Escolha o tipo de suporte...',
  image: null,
};

function getTicket(guildId) {
  const g = getGuild(guildId);
  if (!g.ticket) {
    g.ticket = {
      panelChannelId: null,
      messageId: null,
      categoryId: null,
      logChannelId: null,
      staffRoleId: null,
      categories: DEFAULT_TICKET_CATEGORIES.map((c) => ({ ...c })),
      panel: { ...DEFAULT_TICKET_PANEL },
      open: {},
      counter: 0,
    };
  }
  const t = g.ticket;
  let dirty = false;

  // Categorias fixas do painel (não há editor no admin) — mantém alinhadas ao padrão.
  const nextCategories = DEFAULT_TICKET_CATEGORIES.map((c) => ({ ...c }));
  const catsChanged =
    !Array.isArray(t.categories) ||
    t.categories.length !== nextCategories.length ||
    nextCategories.some((c, i) => {
      const cur = t.categories[i];
      return !cur || cur.id !== c.id || cur.label !== c.label || cur.emoji !== c.emoji || cur.description !== c.description;
    });
  if (catsChanged) {
    t.categories = nextCategories;
    dirty = true;
  }

  if (!t.panel) {
    t.panel = { ...DEFAULT_TICKET_PANEL };
    dirty = true;
  }
  for (const k of Object.keys(DEFAULT_TICKET_PANEL)) {
    if (!(k in t.panel)) {
      t.panel[k] = DEFAULT_TICKET_PANEL[k];
      dirty = true;
    }
  }
  // Migra painéis antigos para o layout Illusion.
  if (
    t.panel.title === '🎫 Central de Atendimento' ||
    t.panel.description === 'TEMP' ||
    (typeof t.panel.description === 'string' && t.panel.description.includes('motivo** do seu atendimento'))
  ) {
    t.panel.title = DEFAULT_TICKET_PANEL.title;
    t.panel.description = DEFAULT_TICKET_PANEL.description;
    t.panel.placeholder = DEFAULT_TICKET_PANEL.placeholder;
    dirty = true;
  }
  if (!t.open) t.open = {};
  if (typeof t.counter !== 'number') t.counter = 0;
  if (dirty) save();
  return t;
}

function setTicketField(guildId, key, value) {
  getTicket(guildId)[key] = value;
  return flush(); // config crítica — grava na hora
}

function setTicketPanel(guildId, fields) {
  const t = getTicket(guildId);
  for (const k of Object.keys(DEFAULT_TICKET_PANEL)) {
    if (k in fields) t.panel[k] = fields[k];
  }
  return flush();
}

function nextTicketNumber(guildId) {
  const t = getTicket(guildId);
  t.counter += 1;
  save();
  return t.counter;
}

function addOpenTicket(guildId, channelId, data) {
  getTicket(guildId).open[channelId] = { ...data, openedAt: Date.now() };
  save();
}

function getOpenTicket(guildId, channelId) {
  return getTicket(guildId).open[channelId] || null;
}

function removeOpenTicket(guildId, channelId) {
  const t = getTicket(guildId);
  if (t.open[channelId]) {
    delete t.open[channelId];
    save();
  }
}

/** Retorna { channelId, ...data } do ticket aberto por esse usuário, ou null. */
function findOpenTicketByUser(guildId, userId) {
  const t = getTicket(guildId);
  for (const [channelId, data] of Object.entries(t.open)) {
    if (data.userId === userId) return { channelId, ...data };
  }
  return null;
}

function setTicketClaim(guildId, channelId, staffId) {
  const t = getTicket(guildId);
  if (t.open[channelId]) {
    t.open[channelId].claimedBy = staffId;
    save();
  }
}

// ----- Sistemas estilo ticket (Migração / Seja Staff) -----

function createApplicationTicketStore(storeKey, defaults) {
  const { defaultPanel, defaultStaffRoleId = null } = defaults;

  function get(guildId) {
    const g = getGuild(guildId);
    if (!g[storeKey]) {
      g[storeKey] = {
        panelChannelId: null,
        messageId: null,
        categoryId: null,
        logChannelId: null,
        staffRoleId: defaultStaffRoleId,
        panel: { ...defaultPanel },
        open: {},
        counter: 0,
      };
    }
    const t = g[storeKey];
    let dirty = false;

    if (!t.panel) {
      t.panel = { ...defaultPanel };
      dirty = true;
    }
    for (const k of Object.keys(defaultPanel)) {
      if (!(k in t.panel)) {
        t.panel[k] = defaultPanel[k];
        dirty = true;
      }
    }
    if (!t.open) {
      t.open = {};
      dirty = true;
    }
    if (typeof t.counter !== 'number') {
      t.counter = 0;
      dirty = true;
    }
    if (!t.staffRoleId && defaultStaffRoleId) {
      t.staffRoleId = defaultStaffRoleId;
      dirty = true;
    }
    if (dirty) save();
    return t;
  }

  function setField(guildId, key, value) {
    get(guildId)[key] = value;
    return flush(); // config crítica — grava na hora (evita perder em --watch / sync)
  }

  function setPanel(guildId, fields) {
    const t = get(guildId);
    for (const k of Object.keys(defaultPanel)) {
      if (k in fields) t.panel[k] = fields[k];
    }
    return flush();
  }

  function nextNumber(guildId) {
    const t = get(guildId);
    t.counter += 1;
    save();
    return t.counter;
  }

  function addOpen(guildId, channelId, data) {
    get(guildId).open[channelId] = { ...data, openedAt: Date.now() };
    save();
  }

  function getOpen(guildId, channelId) {
    return get(guildId).open[channelId] || null;
  }

  function removeOpen(guildId, channelId) {
    const t = get(guildId);
    if (t.open[channelId]) {
      delete t.open[channelId];
      save();
    }
  }

  function findOpenByUser(guildId, userId) {
    const t = get(guildId);
    for (const [channelId, data] of Object.entries(t.open)) {
      if (data.userId === userId) return { channelId, ...data };
    }
    return null;
  }

  function setClaim(guildId, channelId, staffId) {
    const t = get(guildId);
    if (t.open[channelId]) {
      t.open[channelId].claimedBy = staffId;
      save();
    }
  }

  return { get, setField, setPanel, nextNumber, addOpen, getOpen, removeOpen, findOpenByUser, setClaim };
}

const MIGRACAO_DEFAULT_PANEL = {
  title: 'Illusion - Migração',
  description:
    'Já participa de alguma equipe e quer migrar? Clique no botão e preencha o formulário.\n\n' +
    '**Lembre-se de ter anotado:**\n' +
    '`01` O servidor de onde você está migrando;\n' +
    '`02` Os seus cargos e áreas de staff no servidor.',
  image: null,
};

const SEJASTAFF_DEFAULT_PANEL = {
  title: 'Illusion - Seja Staff',
  description:
    'Gosta daqui e quer fazer parte do projeto? Você pode nos ajudar participando da staff!\n\n' +
    '**Áreas disponíveis:**\n' +
    'Registro | Mov.Call | Eventos | Designer\n\n' +
    '**Como funciona?**\n' +
    'Preencha o formulário através do botão.',
  image: null,
};

const migracaoStore = createApplicationTicketStore('migracao', {
  defaultPanel: MIGRACAO_DEFAULT_PANEL,
  defaultStaffRoleId: '1511929999429599423',
});

const sejaStaffStore = createApplicationTicketStore('sejaStaff', {
  defaultPanel: SEJASTAFF_DEFAULT_PANEL,
  defaultStaffRoleId: '1523774773048377365',
});

function getMigracao(guildId) {
  return migracaoStore.get(guildId);
}
function setMigracaoField(guildId, key, value) {
  return migracaoStore.setField(guildId, key, value);
}
function setMigracaoPanel(guildId, fields) {
  return migracaoStore.setPanel(guildId, fields);
}
function nextMigracaoNumber(guildId) {
  return migracaoStore.nextNumber(guildId);
}
function addOpenMigracao(guildId, channelId, data) {
  return migracaoStore.addOpen(guildId, channelId, data);
}
function getOpenMigracao(guildId, channelId) {
  return migracaoStore.getOpen(guildId, channelId);
}
function removeOpenMigracao(guildId, channelId) {
  return migracaoStore.removeOpen(guildId, channelId);
}
function findOpenMigracaoByUser(guildId, userId) {
  return migracaoStore.findOpenByUser(guildId, userId);
}
function setMigracaoClaim(guildId, channelId, staffId) {
  return migracaoStore.setClaim(guildId, channelId, staffId);
}

function getSejaStaff(guildId) {
  return sejaStaffStore.get(guildId);
}
function setSejaStaffField(guildId, key, value) {
  return sejaStaffStore.setField(guildId, key, value);
}
function setSejaStaffPanel(guildId, fields) {
  return sejaStaffStore.setPanel(guildId, fields);
}
function nextSejaStaffNumber(guildId) {
  return sejaStaffStore.nextNumber(guildId);
}
function addOpenSejaStaff(guildId, channelId, data) {
  return sejaStaffStore.addOpen(guildId, channelId, data);
}
function getOpenSejaStaff(guildId, channelId) {
  return sejaStaffStore.getOpen(guildId, channelId);
}
function removeOpenSejaStaff(guildId, channelId) {
  return sejaStaffStore.removeOpen(guildId, channelId);
}
function findOpenSejaStaffByUser(guildId, userId) {
  return sejaStaffStore.findOpenByUser(guildId, userId);
}
function setSejaStaffClaim(guildId, channelId, staffId) {
  return sejaStaffStore.setClaim(guildId, channelId, staffId);
}

// ----- Contagem de eventos (legado profiles.events) -----

function getEventCount(guildId, userId) {
  const profile = getGuild(guildId).profiles?.[userId];
  return Number(profile?.events) || 0;
}

function adjustEventCount(guildId, userId, amount) {
  const g = getGuild(guildId);
  if (!g.profiles) g.profiles = {};
  if (!g.profiles[userId]) g.profiles[userId] = { events: 0 };
  const profile = g.profiles[userId];
  if (!Number.isFinite(profile.events) || profile.events < 0) profile.events = 0;
  profile.events = Math.max(0, profile.events + Math.trunc(Number(amount) || 0));
  save();
  return profile.events;
}

// ----- Sistema de Tellonym -----

function getTellonym(guildId) {
  const g = getGuild(guildId);
  if (!g.tellonym) g.tellonym = { channelId: null, posts: {}, approvals: {} };
  if (!g.tellonym.posts) g.tellonym.posts = {};
  if (!g.tellonym.approvals) g.tellonym.approvals = {};
  return g.tellonym;
}

function getTnyChannel(guildId) {
  return getTellonym(guildId).channelId || null;
}

function setTnyChannel(guildId, channelId) {
  getTellonym(guildId).channelId = channelId;
  save();
}

/** data: { targetId, senderId, anonymous } */
function addTnyPost(guildId, messageId, data) {
  getTellonym(guildId).posts[messageId] = {
    targetId: data.targetId,
    senderId: data.senderId,
    anonymous: !!data.anonymous,
    answer: null,
    comments: [],
    createdAt: Date.now(),
  };
  save();
}

function getTnyPost(guildId, messageId) {
  return getTellonym(guildId).posts[messageId] || null;
}

/** Grava a resposta do destinatário. Retorna false se já respondeu ou não existe. */
function setTnyAnswer(guildId, messageId, text) {
  const p = getTnyPost(guildId, messageId);
  if (!p || p.answer) return false;
  p.answer = { text, at: Date.now() };
  save();
  return true;
}

function addTnyComment(guildId, messageId, userId, text) {
  const p = getTnyPost(guildId, messageId);
  if (!p) return false;
  p.comments.push({ userId, text, at: Date.now() });
  save();
  return true;
}

// ----- Aprovação de Tellonym (via DM dos admins) -----

/** data: { senderId, targetId, text, anonymous } */
function addTnyApproval(guildId, id, data) {
  getTellonym(guildId).approvals[id] = {
    senderId: data.senderId,
    targetId: data.targetId,
    text: data.text,
    anonymous: !!data.anonymous,
    status: 'pending',
    dmRefs: [],
    createdAt: Date.now(),
  };
  save();
}

function getTnyApproval(guildId, id) {
  return getTellonym(guildId).approvals[id] || null;
}

function setTnyApprovalDmRefs(guildId, id, refs) {
  const a = getTnyApproval(guildId, id);
  if (!a) return;
  a.dmRefs = refs;
  save();
}

/** Marca a aprovação como resolvida. Retorna false se já não estava pendente. */
function resolveTnyApproval(guildId, id, status, adminId) {
  const a = getTnyApproval(guildId, id);
  if (!a || a.status !== 'pending') return false;
  a.status = status;
  a.resolvedBy = adminId;
  a.resolvedAt = Date.now();
  save();
  return true;
}

// ----- Sistema de Convites -----

function getInviteSystem(guildId) {
  const g = getGuild(guildId);
  if (!g.invites || typeof g.invites !== 'object') {
    g.invites = { personal: {}, referrals: {} };
  }
  if (!g.invites.personal || typeof g.invites.personal !== 'object') {
    g.invites.personal = {};
  }
  if (!g.invites.referrals || typeof g.invites.referrals !== 'object') {
    g.invites.referrals = {};
  }
  return g.invites;
}

function getPersonalInvite(guildId, userId) {
  const invite = getInviteSystem(guildId).personal[userId];
  return invite ? { ...invite } : null;
}

function setPersonalInvite(guildId, userId, data) {
  const invite = {
    code: String(data.code),
    url: String(data.url || `https://discord.gg/${data.code}`),
    channelId: String(data.channelId),
    createdAt: Number(data.createdAt) || Date.now(),
  };
  getInviteSystem(guildId).personal[userId] = invite;
  save();
  return { ...invite };
}

function removePersonalInviteByCode(guildId, code) {
  const personal = getInviteSystem(guildId).personal;
  for (const [userId, invite] of Object.entries(personal)) {
    if (invite?.code !== code) continue;
    delete personal[userId];
    save();
    return userId;
  }
  return null;
}

function findPersonalInviteOwner(guildId, code) {
  const personal = getInviteSystem(guildId).personal;
  for (const [userId, invite] of Object.entries(personal)) {
    if (invite?.code === code) return userId;
  }
  return null;
}

/**
 * A primeira atribuição é permanente para impedir que saídas e reentradas
 * inflem o ranking. Reentradas apenas voltam a contar como membro ativo.
 */
function recordInviteJoin(guildId, memberId, inviterId, code, joinedAt = Date.now()) {
  if (!memberId || !inviterId || memberId === inviterId) {
    return { counted: false, reactivated: false, referral: null };
  }

  const referrals = getInviteSystem(guildId).referrals;
  const existing = referrals[memberId];
  if (existing) {
    const reactivated = Number.isFinite(existing.leftAt);
    if (reactivated) {
      existing.leftAt = null;
      existing.rejoinedAt = Number(joinedAt) || Date.now();
      existing.rejoins = Math.max(0, Number(existing.rejoins) || 0) + 1;
      save();
    }
    return { counted: false, reactivated, referral: { ...existing } };
  }

  const referral = {
    inviterId: String(inviterId),
    code: code ? String(code) : null,
    joinedAt: Number(joinedAt) || Date.now(),
    leftAt: null,
    rejoins: 0,
  };
  referrals[memberId] = referral;
  save();
  return { counted: true, reactivated: false, referral: { ...referral } };
}

function recordInviteLeave(guildId, memberId, leftAt = Date.now()) {
  const referral = getInviteSystem(guildId).referrals[memberId];
  if (!referral || Number.isFinite(referral.leftAt)) return false;
  referral.leftAt = Number(leftAt) || Date.now();
  save();
  return true;
}

function getInviteReferral(guildId, memberId) {
  const referral = getInviteSystem(guildId).referrals[memberId];
  return referral ? { ...referral } : null;
}

function getInviteStats(guildId, inviterId) {
  let total = 0;
  let active = 0;
  const resetAt = getInviteRankingReset(guildId)?.at || 0;
  for (const referral of Object.values(getInviteSystem(guildId).referrals)) {
    if (referral?.inviterId !== inviterId) continue;
    if ((Number(referral.joinedAt) || 0) < resetAt) continue;
    total += 1;
    if (!Number.isFinite(referral.leftAt)) active += 1;
  }
  return { total, active, left: total - active };
}

function getInviteRanking(guildId) {
  const totals = new Map();
  const resetAt = getInviteRankingReset(guildId)?.at || 0;
  for (const referral of Object.values(getInviteSystem(guildId).referrals)) {
    if (!referral?.inviterId) continue;
    if ((Number(referral.joinedAt) || 0) < resetAt) continue;
    const current = totals.get(referral.inviterId) || { total: 0, active: 0 };
    current.total += 1;
    if (!Number.isFinite(referral.leftAt)) current.active += 1;
    totals.set(referral.inviterId, current);
  }
  const ranking = [...totals.entries()]
    .map(([userId, stats]) => ({ userId, ...stats, left: stats.total - stats.active }))
    .sort((a, b) => b.total - a.total || b.active - a.active || a.userId.localeCompare(b.userId));
  const leaderId = getRankingLeader(guildId, 'invites');
  if (!leaderId) return ranking;
  const index = ranking.findIndex((entry) => entry.userId === leaderId);
  const leader = index === -1
    ? { userId: leaderId, total: 0, active: 0, left: 0 }
    : ranking.splice(index, 1)[0];
  return [leader, ...ranking];
}

module.exports = {
  load,
  flush,
  flushAsync,
  sanitizeAllRegistrationRoles,
  getGuild,
  isChannelIgnored,
  toggleIgnoredChannel,
  getIgnoredChannels,
  addTime,
  getUserWeek,
  getUserTotal,
  addMessage,
  getMessageCount,
  getWeekRanking,
  getTotalRanking,
  getTrackedUserIds,
  setRankingLeader,
  removeRankingLeader,
  getRankingLeader,
  getRankingLeaders,
  setCallRankingReset,
  getCallRankingReset,
  setInviteRankingReset,
  getInviteRankingReset,
  getGuildWeekKeys,
  getMutedRoleId,
  setMutedRoleId,
  addMute,
  removeMute,
  getMute,
  getAllTempMutes,
  getWarnings,
  addWarning,
  removeWarning,
  getIgChannel,
  getIgChannelKind,
  isIgChannel,
  setIgChannel,
  getIgWebhook,
  setIgWebhook,
  getIgGenderRoleId,
  getIgEmojis,
  setIgEmojis,
  addIgPost,
  getIgPost,
  toggleIgLike,
  addIgComment,
  getIgProfile,
  setIgProfile,
  getIgVerify,
  setIgVerifyField,
  setIgVerifyPanel,
  nextIgVerifyNumber,
  addOpenIgVerify,
  getOpenIgVerify,
  removeOpenIgVerify,
  findOpenIgVerifyByUser,
  DEFAULT_IG_VERIFY_PANEL,
  DEFAULT_VERIFIED_ROLE_ID,
  VERIFIER_DOT_EMOJI,
  IG_GENDER_ROLES,
  IG_CHANNEL_KINDS,
  IG_CHANNEL_LABELS,
  getRegistration,
  setRegChannel,
  setRegLogChannel,
  setRegMessage,
  setRegRole,
  setRegPanel,
  addRegistered,
  isRegistered,
  getRegisteredUser,
  getTicket,
  setTicketField,
  setTicketPanel,
  nextTicketNumber,
  addOpenTicket,
  getOpenTicket,
  removeOpenTicket,
  findOpenTicketByUser,
  setTicketClaim,
  getMigracao,
  setMigracaoField,
  setMigracaoPanel,
  nextMigracaoNumber,
  addOpenMigracao,
  getOpenMigracao,
  removeOpenMigracao,
  findOpenMigracaoByUser,
  setMigracaoClaim,
  getSejaStaff,
  setSejaStaffField,
  setSejaStaffPanel,
  nextSejaStaffNumber,
  addOpenSejaStaff,
  getOpenSejaStaff,
  removeOpenSejaStaff,
  findOpenSejaStaffByUser,
  setSejaStaffClaim,
  MIGRACAO_DEFAULT_PANEL,
  SEJASTAFF_DEFAULT_PANEL,
  getEventCount,
  adjustEventCount,
  getTnyChannel,
  setTnyChannel,
  addTnyPost,
  getTnyPost,
  setTnyAnswer,
  addTnyComment,
  addTnyApproval,
  getTnyApproval,
  setTnyApprovalDmRefs,
  resolveTnyApproval,
  getPersonalInvite,
  setPersonalInvite,
  removePersonalInviteByCode,
  findPersonalInviteOwner,
  recordInviteJoin,
  recordInviteLeave,
  getInviteReferral,
  getInviteStats,
  getInviteRanking,
};
