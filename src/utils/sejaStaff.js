'use strict';

const db = require('../database/db');
const { createApplicationTicketSystem } = require('./applicationTicketFactory');

const DEFAULT_STAFF_ROLE_ID = '1523774773048377365';

const DEFAULT_PANEL = {
  title: 'Illusion - Seja Staff',
  description:
    'Gosta daqui e quer fazer parte do projeto? Você pode nos ajudar participando da staff!\n\n' +
    '**Áreas disponíveis:**\n' +
    'Registro | Mov.Call | Eventos | Designer\n\n' +
    '**Como funciona?**\n' +
    'Preencha o formulário através do botão.',
  image: null,
};

const system = createApplicationTicketSystem({
  prefix: 'ss',
  storeKey: 'sejaStaff',
  commandName: 'sejastaff',
  commandDescription: 'Abre o painel de configuração do sistema Seja Staff.',
  bannerFileName: 'banner-sejastaff.png',
  defaultStaffRoleId: DEFAULT_STAFF_ROLE_ID,
  defaultPanel: DEFAULT_PANEL,
  dbApi: {
    get: (guildId) => db.getSejaStaff(guildId),
    setField: (guildId, key, value) => db.setSejaStaffField(guildId, key, value),
    setPanel: (guildId, fields) => db.setSejaStaffPanel(guildId, fields),
    nextNumber: (guildId) => db.nextSejaStaffNumber(guildId),
    addOpen: (guildId, channelId, data) => db.addOpenSejaStaff(guildId, channelId, data),
    getOpen: (guildId, channelId) => db.getOpenSejaStaff(guildId, channelId),
    removeOpen: (guildId, channelId) => db.removeOpenSejaStaff(guildId, channelId),
    findOpenByUser: (guildId, userId) => db.findOpenSejaStaffByUser(guildId, userId),
    setClaim: (guildId, channelId, staffId) => db.setSejaStaffClaim(guildId, channelId, staffId),
  },
  labels: {
    systemName: 'Seja Staff',
    defaultTitle: DEFAULT_PANEL.title,
    adminTitle: '🛡️ Configuração • Seja Staff',
    adminDescription:
      'Configure o sistema de candidatura à staff. Ao terminar, clique em **Publicar painel** para enviar a mensagem com o botão.',
    plural: 'candidaturas',
    noun: 'candidatura',
    Noun: 'Candidatura',
    channelPrefix: 'staff',
    openButtonLabel: 'Abrir Ticket',
    welcomeEmoji: '🛡️',
    welcomeDescription: (member) =>
      `Olá ${member}! Conte um pouco sobre você, experiência e área de interesse. A equipe irá te atender em breve.`,
  },
});

module.exports = {
  ...system,
  SEJASTAFF_COMMAND: system.SLASH_COMMAND,
  DEFAULT_PANEL,
  DEFAULT_STAFF_ROLE_ID,
};
