'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildCommandPolicy,
  envKeyForCommand,
  evaluateCommand,
  unknownConfiguredNames,
} = require('../src/utils/commandFlags');
const { interactionCommand } = require('../src/interactions');

const topcall = { name: 'top call', aliases: ['topcall'] };
const ban = { name: 'ban', aliases: ['banir'] };

test('ativa todos os comandos quando não há lista explícita', () => {
  const decision = evaluateCommand(ban, buildCommandPolicy({}));
  assert.equal(decision.enabled, true);
  assert.equal(decision.source, 'all');
});

test('allowlist aceita nome canônico e alias', () => {
  const byAlias = evaluateCommand(topcall, buildCommandPolicy({ COMMANDS_ENABLED: 'topcall, ia' }));
  assert.equal(byAlias.enabled, true);
  assert.equal(byAlias.source, 'enabled_list');

  const missing = evaluateCommand(ban, buildCommandPolicy({ COMMANDS_ENABLED: 'topcall, ia' }));
  assert.equal(missing.enabled, false);
  assert.equal(missing.source, 'not_allowlisted');
});

test('lista de bloqueio prevalece sobre lista permitida', () => {
  const policy = buildCommandPolicy({
    COMMANDS_ENABLED: '*',
    COMMANDS_DISABLED: 'banir',
  });
  const decision = evaluateCommand(ban, policy);
  assert.equal(decision.enabled, false);
  assert.equal(decision.source, 'disabled_list');
});

test('aceita desligar todos e reativar somente uma exceção', () => {
  const allOff = buildCommandPolicy({
    COMMANDS_ENABLED: '*',
    COMMANDS_DISABLED: '*',
    COMMAND_BAN_ENABLED: 'true',
  });
  assert.equal(evaluateCommand(topcall, allOff).enabled, false);
  assert.equal(evaluateCommand(ban, allOff).enabled, true);

  const none = buildCommandPolicy({ COMMANDS_ENABLED: 'nenhum' });
  assert.equal(evaluateCommand(topcall, none).enabled, false);
  assert.deepEqual(unknownConfiguredNames([ban, topcall], none), []);
});

test('sobrescrita individual tem prioridade máxima', () => {
  const enabled = evaluateCommand(ban, buildCommandPolicy({
    COMMANDS_ENABLED: 'ia',
    COMMANDS_DISABLED: 'ban',
    COMMAND_BAN_ENABLED: 'true',
  }));
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.source, 'individual');

  const disabled = evaluateCommand(ban, buildCommandPolicy({
    COMMANDS_ENABLED: '*',
    COMMAND_BAN_ENABLED: 'off',
  }));
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.source, 'individual');
});

test('gera nome de variável estável para comandos com espaço e acento', () => {
  assert.equal(envKeyForCommand('top call'), 'COMMAND_TOP_CALL_ENABLED');
  assert.equal(envKeyForCommand('avaliação'), 'COMMAND_AVALIACAO_ENABLED');
});

test('informa nomes configurados que não existem', () => {
  const policy = buildCommandPolicy({
    COMMANDS_ENABLED: 'ban,comando-inexistente',
    COMMANDS_DISABLED: 'topcall,outro-erro',
  });
  assert.deepEqual(
    unknownConfiguredNames([ban, topcall], policy).sort(),
    ['comando-inexistente', 'outro-erro'],
  );
});

test('associa componentes interativos ao comando que controla o sistema', () => {
  assert.equal(interactionCommand('reg:open'), 'registro');
  assert.equal(interactionCommand('topcall:week'), 'top call');
  assert.equal(interactionCommand('ig:setemojis'), 'instagrammod');
  assert.equal(interactionCommand('ig:like:123'), 'instagram');
  assert.equal(interactionCommand('tny:setchannel'), 'tellonymmod');
  assert.equal(interactionCommand('tny:start'), 'tellonym');
  assert.equal(interactionCommand('mod:unban:123'), null);
  assert.equal(interactionCommand('fun:react:hug:1:2:3'), null);
});
