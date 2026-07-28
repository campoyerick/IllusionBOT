'use strict';

const config = require('../../config');
const embeds = require('../../utils/embeds');
const registrationPanel = require('../../utils/registrationPanel');
const { resolveTarget } = require('../../utils/modActions');
const moderationPanel = require('../../utils/moderationPanel');

module.exports = {
  name: 'registrarmembro',
  aliases: ['regmanual', 'registrarm'],
  async execute({ message, args }) {
    if (!moderationPanel.isRegistrar(message.member)) {
      return message.reply({ embeds: [embeds.error('Você não tem permissão para registrar membros manualmente.')] });
    }

    const target = await resolveTarget(message, args[0]);
    if (!target || !target.member) {
      return message.reply({ embeds: [embeds.error(`Uso: \`${config.prefix}registrarmembro @membro\``)] });
    }

    try {
      await message.delete();
    } catch {
      /* ignora */
    }

    const panel = registrationPanel.buildPanel(message.guild, message.author.id, target.member);
    await message.channel.send(panel);
  },
};
