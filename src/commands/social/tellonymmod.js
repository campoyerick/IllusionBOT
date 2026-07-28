'use strict';

const embeds = require('../../utils/embeds');
const tellonym = require('../../utils/tellonym');

module.exports = {
  name: 'tellonymmod',
  aliases: ['tellonymconfig', 'tnyconfig', 'settellonym'],
  async execute({ message }) {
    if (!tellonym.hasPermission(message.member)) {
      return message.reply({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Servidor** para configurar o Tellonym.')],
      });
    }
    await message.reply(tellonym.buildPanel(message.guild));
  },
};
