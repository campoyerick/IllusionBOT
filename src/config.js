'use strict';

require('dotenv').config();

const { buildCommandPolicy } = require('./utils/commandFlags');

module.exports = {
  token: process.env.DISCORD_TOKEN,
  prefix: process.env.PREFIX || '!',
  commands: buildCommandPolicy(process.env),

  // Canal/cargo de comandos: só este canal aceita prefixo; o cargo bypassa.
  commandsChannelId: process.env.COMMANDS_CHANNEL_ID || '1523775005220012083',
  commandsBypassRoleId: process.env.COMMANDS_BYPASS_ROLE_ID || '1523774773048377365',

  // Identidade visual da Illusion Community
  staff: {
    modRoleId: process.env.STAFF_MOD_ROLE_ID || '1525719055477117040',
    adminRoleId: process.env.STAFF_ADMIN_ROLE_ID || '1525719215921692702',
    registrarRoleId: process.env.REGISTRAR_ROLE_ID || '1528565724052721804',
  },

  // Cargos VIP ainda bloqueados no painel de registro (não podem ser cargo de gênero).
  vips: {
    ouro: process.env.VIP_OURO_ROLE_ID || '1523774776412344340',
    prata: process.env.VIP_PRATA_ROLE_ID || '1523774778341720085',
    bronze: process.env.VIP_BRONZE_ROLE_ID || '1523774777343479879',
  },

  brand: {
    name: 'Illusion Community',
    // Azul principal
    color: 0x2B7FFF,
    // Tons auxiliares usados nas imagens
    colorHex: '#2B7FFF',
    colorDark: '#0B1220',
    colorDark2: '#111a2e',
    accent: '#5B9BFF',
    danger: 0xED4245,
    success: 0x2ECC71,
    // Coloque uma URL de logo/ícone se quiser (usada em thumbnails/footer)
    icon: null,
  },
};
