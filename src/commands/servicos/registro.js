'use strict';

const embeds = require('../../utils/embeds');
const registration = require('../../utils/registration');

module.exports = {
  name: 'registro',
  aliases: ['registromod', 'setregistro', 'registro admin', 'regconfig'],
  async execute({ message }) {
    if (!registration.hasPermission(message.member)) {
      return message.reply({
        embeds: [embeds.error('Você precisa da permissão **Gerenciar Cargos** para configurar o registro.')],
      });
    }
    await message.reply(registration.buildPanel(message.guild));
  },
};
