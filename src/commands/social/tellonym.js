'use strict';

const tellonym = require('../../utils/tellonym');

module.exports = {
  name: 'tellonym',
  aliases: ['tell', 'tny'],
  async execute({ message }) {
    await tellonym.startPanel(message);
  },
};
