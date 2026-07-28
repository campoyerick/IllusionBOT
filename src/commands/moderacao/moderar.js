'use strict';

const embeds = require('../../utils/embeds');
const moderationPanel = require('../../utils/moderationPanel');
const { resolveTarget } = require('../../utils/modActions');

module.exports = {
  name: 'moderar',
  aliases: ['modpanel', 'painelmod'],
  async execute({ message, args, client }) {
    if (!moderationPanel.isStaff(message.member)) {
      return message.reply({ embeds: [embeds.error('Você não tem permissão para usar o painel de moderação.')] });
    }

    const target = args[0] ? await resolveTarget(message, args[0]) : null;
    const targetMember = target?.member || null;

    try {
      await message.delete();
    } catch {
      /* ignora falta de permissão para apagar */
    }

    const panel = moderationPanel.buildPanel(message.guild, message.author.id, targetMember);
    await message.channel.send(panel);
  },
};
