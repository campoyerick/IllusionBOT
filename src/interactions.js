'use strict';

const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const db = require('./database/db');
const embeds = require('./utils/embeds');
const sessions = require('./utils/sessions');
const muteScheduler = require('./utils/muteScheduler');
const topcall = require('./commands/call/topcall');
const calltempo = require('./commands/call/calltempo');
const topcalladmin = require('./commands/call/topcalladmin');
const instagram = require('./utils/instagram');
const registration = require('./utils/registration');
const ticket = require('./utils/ticket');
const migracao = require('./utils/migracao');
const sejaStaff = require('./utils/sejaStaff');
const igVerify = require('./utils/igVerify');
const instagrammod = require('./commands/social/instagrammod');
const instagramCmd = require('./commands/social/instagram');
const tellonym = require('./utils/tellonym');
const moderationPanel = require('./utils/moderationPanel');
const registrationPanel = require('./utils/registrationPanel');

const INTERACTION_COMMANDS = [
  ['calltempo:', 'calltempo'],
  ['calladmin:', 'topcalladmin'],
  ['topcall:', 'top call'],
  ['reg:', 'registro'],
  ['tk:', 'ticket'],
  ['mg:', 'migracao'],
  ['ss:', 'sejastaff'],
  ['igv:', 'instagrammod'],
];

function interactionCommand(customId) {
  const id = String(customId || '');
  if (/^ig:(?:setchannel|setemojis|refreshpanel|emojismodal|page)(?::|$)/.test(id)) {
    return 'instagrammod';
  }
  if (id.startsWith('ig:')) return 'instagram';
  if (id === 'tny:setchannel') return 'tellonymmod';
  if (id.startsWith('tny:')) return 'tellonym';
  return INTERACTION_COMMANDS.find(([prefix]) => id.startsWith(prefix))?.[1] || null;
}

function isFeatureEnabled(client, commandName) {
  return client.commandStates.get(commandName)?.enabled === true;
}

async function replyFeatureDisabled(interaction, commandName) {
  if (!interaction.isRepliable?.()) return null;
  const payload = {
    embeds: [embeds.error(`O sistema \`${commandName}\` está desativado pela configuração do bot.`)],
    flags: MessageFlags.Ephemeral,
  };
  if (interaction.replied || interaction.deferred) return interaction.followUp(payload);
  return interaction.reply(payload);
}

async function handleInteraction(interaction, client) {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === 'moderar') {
      return moderationPanel.handleCommand(interaction);
    }
    if (interaction.commandName === 'ticket') {
      if (!isFeatureEnabled(client, 'ticket')) {
        return replyFeatureDisabled(interaction, 'ticket');
      }
      return ticket.handleCommand(interaction);
    }
    if (interaction.commandName === 'migracao') {
      if (!isFeatureEnabled(client, 'migracao')) {
        return replyFeatureDisabled(interaction, 'migracao');
      }
      return migracao.handleCommand(interaction);
    }
    if (interaction.commandName === 'sejastaff') {
      if (!isFeatureEnabled(client, 'sejastaff')) {
        return replyFeatureDisabled(interaction, 'sejastaff');
      }
      return sejaStaff.handleCommand(interaction);
    }
    if (interaction.commandName === 'instagramod') {
      if (!isFeatureEnabled(client, 'instagrammod')) {
        return replyFeatureDisabled(interaction, 'instagrammod');
      }
      return instagrammod.handleCommand(interaction);
    }
    if (interaction.commandName === 'instagramperfil') {
      if (!isFeatureEnabled(client, 'instagram')) {
        return replyFeatureDisabled(interaction, 'instagram');
      }
      return instagramCmd.handleCommand(interaction);
    }
  }

  const customId = interaction.customId;
  const requiredCommand = interactionCommand(customId);
  if (requiredCommand && !isFeatureEnabled(client, requiredCommand)) {
    return replyFeatureDisabled(interaction, requiredCommand);
  }

  // ----- Painel privado de moderação (prefixo modpanel:) -----
  if (customId && customId.startsWith('modpanel:')) {
    if (interaction.isButton()) return moderationPanel.handleButton(interaction, client);
    if (interaction.isModalSubmit()) return moderationPanel.handleModal(interaction, client);
    if (interaction.isUserSelectMenu()) return moderationPanel.handleUserSelect(interaction);
  }

  // ----- Painel de registro manual (prefixo regpanel:) -----
  if (customId && customId.startsWith('regpanel:')) {
    if (interaction.isButton()) return registrationPanel.handleButton(interaction);
    if (interaction.isModalSubmit()) return registrationPanel.handleModal(interaction);
    if (interaction.isUserSelectMenu()) return registrationPanel.handleUserSelect(interaction);
    if (interaction.isStringSelectMenu()) return registrationPanel.handleSelect(interaction);
  }

  // ----- Instagram (prefixo ig:) -----
  if (customId && customId.startsWith('ig:')) {
    if (interaction.isButton()) return instagram.handleButton(interaction, client);
    if (interaction.isModalSubmit()) return instagram.handleModal(interaction, client);
    if (interaction.isStringSelectMenu()) return instagram.handleSelect(interaction);
    if (interaction.isChannelSelectMenu()) return instagram.handleChannelSelect(interaction);
  }

  // ----- Verificação Instagram (prefixo igv:) -----
  if (customId && customId.startsWith('igv:')) {
    if (interaction.isButton()) return igVerify.handleButton(interaction);
    if (interaction.isModalSubmit()) return igVerify.handleModal(interaction);
    if (interaction.isChannelSelectMenu()) return igVerify.handleChannelSelect(interaction);
    if (interaction.isRoleSelectMenu()) return igVerify.handleRoleSelect(interaction);
    if (interaction.isStringSelectMenu()) return igVerify.handleStringSelect(interaction);
  }

  // ----- Registro (prefixo reg:) -----
  if (customId && customId.startsWith('reg:')) {
    if (interaction.isButton()) return registration.handleButton(interaction);
    if (interaction.isModalSubmit()) return registration.handleModal(interaction);
    if (interaction.isChannelSelectMenu()) return registration.handleChannelSelect(interaction);
    if (interaction.isRoleSelectMenu()) return registration.handleRoleSelect(interaction);
    if (interaction.isStringSelectMenu()) return registration.handleStringSelect(interaction);
  }

  // ----- Tickets (prefixo tk:) -----
  if (customId && customId.startsWith('tk:')) {
    if (interaction.isButton()) return ticket.handleButton(interaction);
    if (interaction.isModalSubmit()) return ticket.handleModal(interaction);
    if (interaction.isChannelSelectMenu()) return ticket.handleChannelSelect(interaction);
    if (interaction.isRoleSelectMenu()) return ticket.handleRoleSelect(interaction);
    if (interaction.isStringSelectMenu()) return ticket.handleSelect(interaction);
  }

  // ----- Migração (prefixo mg:) -----
  if (customId && customId.startsWith('mg:')) {
    if (interaction.isButton()) return migracao.handleButton(interaction);
    if (interaction.isModalSubmit()) return migracao.handleModal(interaction);
    if (interaction.isChannelSelectMenu()) return migracao.handleChannelSelect(interaction);
    if (interaction.isRoleSelectMenu()) return migracao.handleRoleSelect(interaction);
  }

  // ----- Seja Staff (prefixo ss:) -----
  if (customId && customId.startsWith('ss:')) {
    if (interaction.isButton()) return sejaStaff.handleButton(interaction);
    if (interaction.isModalSubmit()) return sejaStaff.handleModal(interaction);
    if (interaction.isChannelSelectMenu()) return sejaStaff.handleChannelSelect(interaction);
    if (interaction.isRoleSelectMenu()) return sejaStaff.handleRoleSelect(interaction);
  }

  // ----- Tellonym (prefixo tny:) -----
  if (customId && customId.startsWith('tny:')) {
    if (interaction.isButton()) return tellonym.handleButton(interaction);
    if (interaction.isModalSubmit()) return tellonym.handleModal(interaction);
    if (interaction.isChannelSelectMenu()) return tellonym.handleChannelSelect(interaction);
    if (interaction.isUserSelectMenu()) return tellonym.handleUserSelect(interaction);
  }

  if (interaction.isButton()) return handleButton(interaction, client);
  if (interaction.isStringSelectMenu()) return handleSelect(interaction);
}

async function handleButton(interaction, client) {
  const id = interaction.customId;

  // ----- Top Call: alternar Semana/Geral -----
  if (id === 'topcall:week' || id === 'topcall:total') {
    const mode = id === 'topcall:total' ? 'total' : 'week';
    await interaction.deferUpdate();
    return interaction.editReply(await topcall.buildRanking(interaction.guild, mode));
  }

  // ----- Call Tempo: ver ranking (efêmero) -----
  if (id === 'calltempo:ranking') {
    await interaction.deferReply({ ephemeral: true });
    const payload = await topcall.buildRanking(interaction.guild, 'week');
    return interaction.editReply(payload);
  }

  // ----- Call Tempo: atualizar card -----
  if (id.startsWith('calltempo:refresh:')) {
    const ownerId = id.split(':')[2];
    if (interaction.user.id !== ownerId) {
      return interaction.reply({
        embeds: [embeds.error('Este painel não é seu. Use `!calltempo` para ver o seu.')],
        ephemeral: true,
      });
    }
    await interaction.deferUpdate();
    const member = await interaction.guild.members.fetch(ownerId);
    const payload = await calltempo.buildCard(interaction.guild, member);
    return interaction.editReply(payload);
  }

  // ----- Admin: atualizar painel -----
  if (id === 'calladmin:refresh') {
    if (!topcalladmin.hasPermission(interaction.member)) {
      return interaction.reply({
        embeds: [embeds.error('Você não tem permissão para isso.')],
        ephemeral: true,
      });
    }
    return interaction.update(topcalladmin.buildPanel(interaction.guild));
  }

  // ----- Moderação: botões de reversão -----
  if (id.startsWith('mod:')) {
    return handleModButton(interaction, client);
  }
}

async function handleModButton(interaction, client) {
  const [, action, userId] = interaction.customId.split(':');
  const guild = interaction.guild;

  // ----- Revogar ban -----
  if (action === 'unban') {
    if (!interaction.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return interaction.reply({ embeds: [embeds.error('Você precisa da permissão **Banir Membros**.')], ephemeral: true });
    }
    try {
      await guild.bans.remove(userId, `Revogado por ${interaction.user.tag}`);
    } catch {
      return interaction.reply({ embeds: [embeds.error('Não foi possível revogar o ban (talvez já tenha sido removido).')], ephemeral: true });
    }
    await interaction.update({ components: disableRows(interaction) });
    return interaction.followUp({ embeds: [embeds.success(`Ban de <@${userId}> **revogado** por ${interaction.user}.`)] });
  }

  // ----- Desmutar -----
  if (action === 'unmute') {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return interaction.reply({ embeds: [embeds.error('Você precisa da permissão **Moderar Membros**.')], ephemeral: true });
    }
    const roleId = db.getMutedRoleId(guild.id);
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) return interaction.reply({ embeds: [embeds.error('Membro não está mais no servidor.')], ephemeral: true });
    muteScheduler.cancel(guild.id, userId);
    db.removeMute(guild.id, userId);
    if (roleId && member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, `Desmutado por ${interaction.user.tag}`).catch(() => {});
    }
    await interaction.update({ components: disableRows(interaction) });
    return interaction.followUp({ embeds: [embeds.success(`<@${userId}> foi **desmutado** por ${interaction.user}.`)] });
  }

  // ----- Remover castigo (timeout) -----
  if (action === 'untimeout') {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return interaction.reply({ embeds: [embeds.error('Você precisa da permissão **Moderar Membros**.')], ephemeral: true });
    }
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) return interaction.reply({ embeds: [embeds.error('Membro não está mais no servidor.')], ephemeral: true });
    await member.timeout(null, `Castigo removido por ${interaction.user.tag}`).catch(() => {});
    await interaction.update({ components: disableRows(interaction) });
    return interaction.followUp({ embeds: [embeds.success(`Castigo de <@${userId}> **removido** por ${interaction.user}.`)] });
  }
}

/** Retorna as rows da mensagem com todos os componentes desabilitados. */
function disableRows(interaction) {
  return interaction.message.components.map((row) => {
    const json = row.toJSON();
    json.components = json.components.map((c) => ({ ...c, disabled: true }));
    return json;
  });
}

async function handleSelect(interaction) {
  if (interaction.customId === 'calladmin:toggle') {
    if (!topcalladmin.hasPermission(interaction.member)) {
      return interaction.reply({
        embeds: [embeds.error('Você não tem permissão para isso.')],
        ephemeral: true,
      });
    }
    const channelId = interaction.values[0];
    const nowIgnored = db.toggleIgnoredChannel(interaction.guild.id, channelId);
    const channel = interaction.guild.channels.cache.get(channelId);

    // Reflete a mudança nas sessões ativas
    if (channel) {
      for (const [, m] of channel.members) {
        if (m.user.bot) continue;
        if (nowIgnored) {
          sessions.end(interaction.guild.id, m.id);
        } else if (!sessions.isActive(interaction.guild.id, m.id)) {
          sessions.start(interaction.guild.id, m.id);
        }
      }
    }

    return interaction.update(topcalladmin.buildPanel(interaction.guild));
  }
}

module.exports = { handleInteraction, interactionCommand };
