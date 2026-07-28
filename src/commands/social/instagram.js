'use strict';

const {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  MessageFlags,
} = require('discord.js');
const db = require('../../database/db');
const embeds = require('../../utils/embeds');

const INSTAGRAMPERFIL_COMMAND = {
  name: 'instagramperfil',
  description: 'Vincula ou consulta o @ / link do seu Instagram nas postagens.',
  type: ApplicationCommandType.ChatInput,
  dmPermission: false,
  options: [
    {
      name: 'instagram',
      description: 'Seu @ ou link do Instagram (ex.: illusion ou https://instagram.com/illusion)',
      type: ApplicationCommandOptionType.String,
      required: false,
    },
  ],
};

function normalize(raw) {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  return v.replace(/^@/, '').replace(/\s+/g, '');
}

function toUrl(handle) {
  if (/^https?:\/\//i.test(handle)) return handle;
  return 'https://instagram.com/' + handle;
}

function setProfileReply(userId, handle) {
  db.setIgProfile(userId, handle);
  return embeds.success(
    `Instagram vinculado: [${handle}](${toUrl(handle)}) — já aparece nas suas postagens!`,
  );
}

function viewProfileReply(userId) {
  const current = db.getIgProfile(userId);
  const desc = current
    ? `📷 Seu Instagram vinculado: [${current}](${toUrl(current)})\n\n` +
      'Para trocar: `/instagramperfil instagram:@seuuser` ou `!instagram <novo_@>`'
    : 'Você ainda não vinculou um Instagram.\n' +
      'Use `/instagramperfil instagram:@seuuser` (ex.: `/instagramperfil instagram:illusion`).';
  return embeds.base().setDescription(desc);
}

async function handleCommand(interaction) {
  if (!interaction.inGuild()) {
    return interaction.reply({
      embeds: [embeds.error('Este comando só pode ser usado em servidores.')],
      flags: MessageFlags.Ephemeral,
    });
  }

  const raw = interaction.options.getString('instagram');
  if (!raw) {
    return interaction.reply({
      embeds: [viewProfileReply(interaction.user.id)],
      flags: MessageFlags.Ephemeral,
    });
  }

  const handle = normalize(raw);
  if (!handle) {
    return interaction.reply({
      embeds: [embeds.error('Informe um @ ou link válido.')],
      flags: MessageFlags.Ephemeral,
    });
  }

  return interaction.reply({
    embeds: [setProfileReply(interaction.user.id, handle)],
    flags: MessageFlags.Ephemeral,
  });
}

async function syncCommand(client) {
  const commands = await client.application.commands.fetch();
  const existing = commands.find(
    (command) =>
      command.name === INSTAGRAMPERFIL_COMMAND.name &&
      command.type === ApplicationCommandType.ChatInput,
  );
  if (!existing) {
    await client.application.commands.create(INSTAGRAMPERFIL_COMMAND);
    return 'created';
  }
  if (!existing.equals(INSTAGRAMPERFIL_COMMAND, true)) {
    await existing.edit(INSTAGRAMPERFIL_COMMAND);
    return 'updated';
  }
  return 'unchanged';
}

module.exports = {
  name: 'instagram',
  aliases: ['insta', 'instagramperfil'],
  INSTAGRAMPERFIL_COMMAND,
  normalize,
  toUrl,
  async execute({ message, args }) {
    if (!args.length) {
      return message.reply({ embeds: [viewProfileReply(message.author.id)] });
    }

    const handle = normalize(args.join(' '));
    if (!handle) {
      return message.reply({ embeds: [embeds.error('Informe um @ ou link válido.')] });
    }

    return message.reply({ embeds: [setProfileReply(message.author.id, handle)] });
  },
  handleCommand,
  syncCommand,
};
