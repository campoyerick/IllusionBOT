'use strict';

const config = require('../../config');
const embeds = require('../../utils/embeds');
const { normalizeCommandName } = require('../../utils/commandFlags');

const SOURCE_LABELS = {
  individual: 'sobrescrita individual',
  disabled_list: 'lista de bloqueio',
  enabled_list: 'lista permitida',
  not_allowlisted: 'fora da lista permitida',
  all: 'padrão global',
};

function findState(client, input) {
  const wanted = normalizeCommandName(input);
  if (!wanted) return null;
  return [...client.commandStates.values()].find((state) => (
    [state.command.name, ...(state.command.aliases || [])]
      .map(normalizeCommandName)
      .includes(wanted)
  )) || null;
}

function commandList(states) {
  return states.length
    ? states.map((state) => `\`${config.prefix}${state.command.name}\``).join(', ')
    : '_nenhum_';
}

module.exports = {
  name: 'comandos',
  aliases: ['commands', 'cmds', 'statuscomandos'],
  async execute({ message, args, client }) {
    const query = args.join(' ').trim();
    if (query) {
      const state = findState(client, query);
      if (!state) {
        return message.reply({
          embeds: [embeds.error(`Não encontrei o comando \`${query}\`.`)],
          allowedMentions: { repliedUser: false },
        });
      }
      const aliases = state.command.aliases?.length
        ? state.command.aliases.map((alias) => `\`${alias}\``).join(', ')
        : '_nenhum_';
      return message.reply({
        embeds: [embeds.base()
          .setTitle(`⚙️ Comando ${state.command.name}`)
          .setDescription([
            `Estado: **${state.enabled ? 'ativado' : 'desativado'}**`,
            `Origem: ${SOURCE_LABELS[state.source] || state.source}`,
            `Variável individual: \`${state.envKey}\``,
            `Aliases: ${aliases}`,
          ].join('\n'))
          .setFooter({ text: 'Alterações no .env exigem reiniciar o bot.' })],
        allowedMentions: { repliedUser: false },
      });
    }

    const states = [...client.commandStates.values()]
      .sort((a, b) => a.command.name.localeCompare(b.command.name, 'pt-BR'));
    const active = states.filter((state) => state.enabled);
    const inactive = states.filter((state) => !state.enabled);
    return message.reply({
      embeds: [embeds.base()
        .setTitle('⚙️ Estado dos comandos')
        .setDescription([
          `**Ativos (${active.length})**`,
          commandList(active),
          '',
          `**Desativados (${inactive.length})**`,
          commandList(inactive),
          '',
          `Consulte detalhes com \`${config.prefix}comandos <nome>\`.`,
        ].join('\n'))
        .setFooter({ text: 'Configuração carregada do .env na inicialização.' })],
      allowedMentions: { repliedUser: false },
    });
  },
  findState,
};
