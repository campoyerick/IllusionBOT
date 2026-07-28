'use strict';

const db = require('../database/db');
const { createApplicationTicketSystem } = require('./applicationTicketFactory');

const DEFAULT_STAFF_ROLE_ID = '1511929999429599423';

const DEFAULT_PANEL = {
  title: 'Illusion - Migração',
  description:
    'Já participa de alguma equipe e quer migrar? Clique no botão e preencha o formulário.\n\n' +
    '**Lembre-se de ter anotado:**\n' +
    '`01` O servidor de onde você está migrando;\n' +
    '`02` Os seus cargos e áreas de staff no servidor.',
  image: null,
};

const system = createApplicationTicketSystem({
  prefix: 'mg',
  storeKey: 'migracao',
  commandName: 'migracao',
  commandDescription: 'Abre o painel de configuração do sistema de migração.',
  bannerFileName: 'banner-migracao.png',
  defaultStaffRoleId: DEFAULT_STAFF_ROLE_ID,
  defaultPanel: DEFAULT_PANEL,
  dbApi: {
    get: (guildId) => db.getMigracao(guildId),
    setField: (guildId, key, value) => db.setMigracaoField(guildId, key, value),
    setPanel: (guildId, fields) => db.setMigracaoPanel(guildId, fields),
    nextNumber: (guildId) => db.nextMigracaoNumber(guildId),
    addOpen: (guildId, channelId, data) => db.addOpenMigracao(guildId, channelId, data),
    getOpen: (guildId, channelId) => db.getOpenMigracao(guildId, channelId),
    removeOpen: (guildId, channelId) => db.removeOpenMigracao(guildId, channelId),
    findOpenByUser: (guildId, userId) => db.findOpenMigracaoByUser(guildId, userId),
    setClaim: (guildId, channelId, staffId) => db.setMigracaoClaim(guildId, channelId, staffId),
  },
  labels: {
    systemName: 'Migração',
    defaultTitle: DEFAULT_PANEL.title,
    adminTitle: '🔄 Configuração • Migração',
    adminDescription:
      'Configure o sistema de migração de staff. Ao terminar, clique em **Publicar painel** para enviar a mensagem com o botão.',
    plural: 'tickets de migração',
    noun: 'ticket de migração',
    Noun: 'Migração',
    channelPrefix: 'mig',
    openButtonLabel: 'Abrir Ticket',
    welcomeEmoji: '🧳',
    welcomeDescription: (member) =>
      `Olá ${member}! Informe o servidor de origem, seus cargos e áreas de staff. A equipe irá te atender em breve.`,
  },
});

module.exports = {
  ...system,
  MIGRACAO_COMMAND: system.SLASH_COMMAND,
  DEFAULT_PANEL,
  DEFAULT_STAFF_ROLE_ID,
};
