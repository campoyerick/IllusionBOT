'use strict';

const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Collection,
  Events,
  Partials,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');

const config = require('./config');
const db = require('./database/db');
const sessions = require('./utils/sessions');
const muteScheduler = require('./utils/muteScheduler');
const embeds = require('./utils/embeds');
const instagram = require('./utils/instagram');
const autoMessage = require('./utils/autoMessage');
const inviteTracker = require('./utils/inviteTracker');
const { handleInteraction } = require('./interactions');
const moderationPanel = require('./utils/moderationPanel');
const ticketPanel = require('./utils/ticket');
const migracaoPanel = require('./utils/migracao');
const sejaStaffPanel = require('./utils/sejaStaff');
const igVerify = require('./utils/igVerify');
const instagrammodCmd = require('./commands/social/instagrammod');
const instagramCmd = require('./commands/social/instagram');
const {
  evaluateCommand,
  unknownConfiguredNames,
} = require('./utils/commandFlags');
const banner = require('./banner');

const LOCK_FILE = path.join(__dirname, '..', 'data', 'bot.lock');

/** Evita duas instâncias com o mesmo token (mensagens/duplicadas em tudo). */
function acquireInstanceLock() {
  const dataDir = path.dirname(LOCK_FILE);
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  if (fs.existsSync(LOCK_FILE)) {
    const raw = fs.readFileSync(LOCK_FILE, 'utf8').trim();
    const oldPid = Number(raw);
    if (Number.isFinite(oldPid) && oldPid > 0) {
      try {
        process.kill(oldPid, 0);
        banner.showError(
          `Já existe uma instância do bot rodando (PID ${oldPid}).\n` +
            'Feche a outra janela/terminal ou mate o processo antes de iniciar de novo.\n' +
            'Duas instâncias fazem ticket e comandos enviarem tudo em dobro.',
        );
        process.exit(1);
      } catch {
        // PID morto — lock antigo, pode sobrescrever
      }
    }
  }

  fs.writeFileSync(LOCK_FILE, String(process.pid), 'utf8');
}

function releaseInstanceLock() {
  try {
    if (!fs.existsSync(LOCK_FILE)) return;
    const owner = Number(fs.readFileSync(LOCK_FILE, 'utf8').trim());
    if (owner === process.pid) fs.unlinkSync(LOCK_FILE);
  } catch {
    /* ignore */
  }
}

if (!config.token) {
  banner.showError('DISCORD_TOKEN ausente. Copie .env.example para .env e preencha o token.');
  process.exit(1);
}

acquireInstanceLock();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.DirectMessageReactions,
  ],
  partials: [Partials.Channel, Partials.Message],
});

// ---- Carregar comandos ----
client.commands = new Collection();
client.commandStates = new Collection();
const commandsPath = path.join(__dirname, 'commands');
const discoveredCommands = [];
function loadCommands(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      loadCommands(fullPath);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      const cmd = require(fullPath);
      if (!cmd?.name) continue;
      discoveredCommands.push(cmd);
      const decision = evaluateCommand(cmd, config.commands);
      client.commandStates.set(cmd.name, { command: cmd, file: path.relative(commandsPath, fullPath), ...decision });
      if (decision.enabled && !cmd.slashOnly) client.commands.set(cmd.name, cmd);
    }
  }
}
loadCommands(commandsPath);
const unknownCommandFlags = unknownConfiguredNames(discoveredCommands, config.commands);
if (unknownCommandFlags.length) {
  console.warn(`[commands] Nomes desconhecidos no .env: ${unknownCommandFlags.join(', ')}`);
}

// Nomes ordenados do mais longo para o mais curto (casa multi-palavra primeiro)
function matchers() {
  const list = [];
  for (const cmd of client.commands.values()) {
    for (const n of [cmd.name, ...(cmd.aliases || [])]) {
      list.push({ name: n.toLowerCase(), cmd });
    }
  }
  return list.sort((a, b) => b.name.length - a.name.length);
}
let matcherList = [];

// ---- Ready ----
client.once(Events.ClientReady, async (c) => {
  matcherList = matchers();

  // Aplica overrides salvos pelo painel web (guild_stores.panelSettings).
  for (const [guildId] of c.guilds.cache) {
    const settings = db.getGuild(guildId)?.panelSettings;
    if (!settings || typeof settings !== 'object') continue;
    if (settings.prefix) config.prefix = String(settings.prefix);
    if (settings.commandsChannelId) config.commandsChannelId = String(settings.commandsChannelId);
    if (settings.commandsBypassRoleId) config.commandsBypassRoleId = String(settings.commandsBypassRoleId);
    if (settings.staffModRoleId) config.staff.modRoleId = String(settings.staffModRoleId);
    if (settings.staffAdminRoleId) config.staff.adminRoleId = String(settings.staffAdminRoleId);
    if (settings.registrarRoleId) config.staff.registrarRoleId = String(settings.registrarRoleId);
    if (settings.vipOuroRoleId) config.vips.ouro = String(settings.vipOuroRoleId);
    if (settings.vipPrataRoleId) config.vips.prata = String(settings.vipPrataRoleId);
    if (settings.vipBronzeRoleId) config.vips.bronze = String(settings.vipBronzeRoleId);
    if (settings.brandName) config.brand.name = String(settings.brandName);
    if (settings.brandColorHex) config.brand.colorHex = String(settings.brandColorHex);
    if (settings.brandIcon !== undefined) config.brand.icon = settings.brandIcon || null;
    console.log(`   Painel: settings aplicados (guild ${guildId}).`);
  }

  const activeCommands = [...client.commandStates.values()]
    .filter((state) => state.enabled)
    .map((state) => state.command.name)
    .sort();
  const inactiveCommands = [...client.commandStates.values()]
    .filter((state) => !state.enabled)
    .map((state) => state.command.name)
    .sort();

  const readyStats = {
    tag: c.user.tag,
    commandCount: client.commands.size,
    activeCommands,
    inactiveCommands,
  };

  // Registra/atualiza o comando que abre o painel efêmero de moderação.
  moderationPanel.syncCommand(c).then((status) => {
    if (status !== 'unchanged') console.log(`   /moderar: ${status}`);
  }).catch((error) => {
    console.warn(`   Não foi possível sincronizar /moderar: ${error.message}`);
  });

  if (client.commandStates.get('ticket')?.enabled) {
    ticketPanel.syncCommand(c).then((status) => {
      if (status !== 'unchanged') console.log(`   /ticket: ${status}`);
    }).catch((error) => {
      console.warn(`   Não foi possível sincronizar /ticket: ${error.message}`);
    });
  }

  if (client.commandStates.get('migracao')?.enabled) {
    migracaoPanel.syncCommand(c).then((status) => {
      if (status !== 'unchanged') console.log(`   /migracao: ${status}`);
    }).catch((error) => {
      console.warn(`   Não foi possível sincronizar /migracao: ${error.message}`);
    });
  }

  if (client.commandStates.get('sejastaff')?.enabled) {
    sejaStaffPanel.syncCommand(c).then((status) => {
      if (status !== 'unchanged') console.log(`   /sejastaff: ${status}`);
    }).catch((error) => {
      console.warn(`   Não foi possível sincronizar /sejastaff: ${error.message}`);
    });
  }

  if (client.commandStates.get('instagrammod')?.enabled) {
    instagrammodCmd.syncCommand(c).then((status) => {
      if (status !== 'unchanged') console.log(`   /instagramod: ${status}`);
    }).catch((error) => {
      console.warn(`   Não foi possível sincronizar /instagramod: ${error.message}`);
    });
  }

  if (client.commandStates.get('instagram')?.enabled) {
    instagramCmd.syncCommand(c).then((status) => {
      if (status !== 'unchanged') console.log(`   /instagramperfil: ${status}`);
    }).catch((error) => {
      console.warn(`   Não foi possível sincronizar /instagramperfil: ${error.message}`);
    });
  }

  // Atualiza periodicamente a lista de verificadores online no painel público.
  if (client.commandStates.get('instagrammod')?.enabled) {
    igVerify.startPanelRefresher(c);
  }

  // Hidrata sessões de quem já está em call
  let restored = 0;
  for (const guild of c.guilds.cache.values()) {
    for (const [, vs] of guild.voiceStates.cache) {
      if (!vs.channelId || !vs.member || vs.member.user.bot) continue;
      if (vs.channelId === guild.afkChannelId) continue;
      if (db.isChannelIgnored(guild.id, vs.channelId)) continue;
      sessions.start(guild.id, vs.id);
      restored++;
    }
  }
  readyStats.restoredSessions = restored;

  // Fotografa os contadores para atribuir cada nova entrada ao link utilizado.
  if (client.commands.has('convite')) {
    readyStats.inviteCount = await inviteTracker.hydrateAll(c);
  }

  // Revalida config de registro (impede bypass/staff/VIP como cargo de gênero).
  for (const guild of c.guilds.cache.values()) {
    db.getRegistration(guild.id);
  }

  // Reagenda os mutes temporários pendentes
  const rescheduled = muteScheduler.restoreAll(client);
  readyStats.rescheduledMutes = rescheduled;

  banner.showReady(readyStats);

  // Persiste sessões ativas periodicamente (protege contra quedas)
  setInterval(() => sessions.flushAll(), 60 * 1000);
  setInterval(() => sessions.flushAll(), 60 * 60 * 1000);

  // Auto-mensagem de divulgação do Instagram (a cada 2-3h)
  if (client.commands.has('instagram')) autoMessage.start(client);
});

// ---- Rastreamento de voz ----
client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  const guildId = (newState.guild || oldState.guild).id;
  const member = newState.member || oldState.member;
  if (!member || member.user.bot) return;

  const afkId = (newState.guild || oldState.guild).afkChannelId;
  const countsFor = (channelId) =>
    channelId && channelId !== afkId && !db.isChannelIgnored(guildId, channelId);

  const wasCounting = countsFor(oldState.channelId);
  const isCounting = countsFor(newState.channelId);

  if (!wasCounting && isCounting) {
    sessions.start(guildId, member.id);
  } else if (wasCounting && !isCounting) {
    sessions.end(guildId, member.id);
  }
  // Se continua contando (trocou entre canais válidos), a sessão segue rodando.
});

// ---- Reaplica o mute em quem sai e volta (anti-evasão) ----
client.on(Events.GuildMemberAdd, async (member) => {
  if (member.user.bot) return;
  if (client.commands.has('convite')) {
    inviteTracker.handleMemberAdd(member).catch((error) => {
      console.error(`[convites:${member.guild.id}]`, error);
    });
  }
  if (!db.getMute(member.guild.id, member.id)) return;
  const roleId = db.getMutedRoleId(member.guild.id);
  if (!roleId) return;
  const role = member.guild.roles.cache.get(roleId);
  if (role && member.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    await member.roles.add(role, 'Reaplicando mute ativo (anti-evasão)').catch(() => {});
  }
});

client.on(Events.GuildMemberRemove, (member) => {
  if (!member.user.bot && client.commands.has('convite')) {
    inviteTracker.handleMemberRemove(member);
  }
});

client.on(Events.InviteCreate, (invite) => {
  if (client.commands.has('convite')) inviteTracker.handleInviteCreate(invite);
});

client.on(Events.InviteDelete, (invite) => {
  if (client.commands.has('convite')) inviteTracker.handleInviteDelete(invite);
});

// ---- Comandos por prefixo ----
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;

  // ---- Instagram: transforma foto/vídeo nos canais boy/girl numa postagem ----
  if (
    (client.commands.has('instagram') || client.commandStates.get('instagram')?.enabled) &&
    db.isIgChannel(message.guild.id, message.channel.id) &&
    !message.content.startsWith(config.prefix)
  ) {
    const handled = await instagram
      .handlePost(message, client)
      .catch((err) => {
        console.error('[instagram]', err);
        return false;
      });
    if (handled) return;
  }

  if (!message.content.startsWith(config.prefix)) return;

  const content = message.content.slice(config.prefix.length).trim();
  const lower = content.toLowerCase();

  const found = matcherList.find(
    (m) => lower === m.name || lower.startsWith(m.name + ' '),
  );
  if (!found) return;

  // Restringe comandos ao canal definido, exceto para quem tem o cargo de bypass.
  const hasBypass = message.member?.roles.cache.has(config.commandsBypassRoleId);
  if (message.channel.id !== config.commandsChannelId && !hasBypass) {
    await message
      .reply({ embeds: [embeds.error(`Os comandos só podem ser usados em <#${config.commandsChannelId}>.`)] })
      .catch(() => {});
    return;
  }

  const rawArgs = content.slice(found.name.length).trim();
  const args = rawArgs.split(/\s+/).filter(Boolean);

  try {
    await found.cmd.execute({ message, args, rawArgs, client, commandName: found.name });
  } catch (err) {
    console.error(`[cmd:${found.name}]`, err);
    message.reply({ embeds: [embeds.error('Ocorreu um erro ao executar o comando.')] }).catch(() => {});
  }
});

// ---- Interações (botões / menus) ----
client.on(Events.InteractionCreate, async (interaction) => {
  try {
    await handleInteraction(interaction, client);
  } catch (err) {
    if (err?.code === 10062 || err?.code === 40060) return;
    console.error('[interaction]', err);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      interaction.reply({ embeds: [embeds.error('Erro ao processar a interação.')], flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
});

// ---- Encerramento gracioso ----
let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n💾 Salvando dados...');
  sessions.flushAll();
  try {
    await db.flushAsync();
  } catch (err) {
    console.error('[shutdown] flush:', err.message);
  }
  releaseInstanceLock();
  client.destroy();
  process.exit(0);
}
process.on('SIGINT', () => {
  shutdown();
});
process.on('SIGTERM', () => {
  shutdown();
});
process.on('exit', releaseInstanceLock);

global.client = client;

(async () => {
  await db.load();
  banner.show();
  // Painel web pode alterar o MySQL — sincroniza a cada 15s.
  setInterval(() => {
    db.syncFromMysqlIfNeeded().catch(() => {});
  }, 15_000);
  await client.login(config.token);
})().catch((err) => {
  banner.showError(`Falha ao iniciar: ${err.message}`);
  releaseInstanceLock();
  process.exit(1);
});
