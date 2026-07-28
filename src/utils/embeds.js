'use strict';

const { EmbedBuilder } = require('discord.js');
const { brand } = require('../config');

/** Embed base com a identidade da Illusion Community. */
function base() {
  const e = new EmbedBuilder()
    .setColor(brand.color)
    .setFooter({ text: brand.name });
  return e;
}

function error(description) {
  return new EmbedBuilder()
    .setColor(brand.danger)
    .setDescription(`❌ ${description}`)
    .setFooter({ text: brand.name });
}

function success(description) {
  return new EmbedBuilder()
    .setColor(brand.success)
    .setDescription(`✅ ${description}`)
    .setFooter({ text: brand.name });
}

module.exports = { base, error, success };
