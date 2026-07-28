'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDuration, humanizeDuration } = require('../src/utils/moderation');
const {
  MODERATION_COMMAND,
  buildPanel,
  parsePanelId,
  validateDuration,
} = require('../src/utils/moderationPanel');

test('interpreta durações compostas e rejeita texto parcial', () => {
  assert.equal(parseDuration('30m'), 30 * 60 * 1000);
  assert.equal(parseDuration('1h30m'), 90 * 60 * 1000);
  assert.equal(parseDuration('2 horas 15 minutos'), 135 * 60 * 1000);
  assert.equal(parseDuration('15'), 15 * 60 * 1000);
  assert.equal(parseDuration('1h qualquer coisa'), null);
  assert.equal(parseDuration('0m'), null);
  assert.equal(humanizeDuration(90 * 60 * 1000), '1 hora 30 minutos');
});

test('limita a duração do painel a 28 dias e permite mute permanente', () => {
  assert.deepEqual(validateDuration('', false), { ok: true, durationMs: null });
  assert.equal(validateDuration('', true).ok, false);
  assert.equal(validateDuration('28d', true).ok, true);
  assert.equal(validateDuration('28d1s', true).ok, false);
});

test('identifica componentes do painel e mantém o moderador proprietário', () => {
  assert.deepEqual(parsePanelId('modpanel:user:111'), {
    kind: 'user',
    ownerId: '111',
  });
  assert.deepEqual(parsePanelId('modpanel:submit:111:castigo:222'), {
    kind: 'submit',
    ownerId: '111',
    action: 'castigo',
    targetId: '222',
  });
  assert.equal(parsePanelId('mod:unmute:222'), null);
});

test('painel inicial bloqueia ações sem alvo', () => {
  const guild = {
    id: 'guild',
    members: { cache: new Map() },
  };
  const payload = buildPanel(guild, '111');
  const jsonRows = payload.components.map((row) => row.toJSON());

  assert.equal(MODERATION_COMMAND.name, 'moderar');
  assert.equal(MODERATION_COMMAND.dmPermission, false);
  assert.equal(jsonRows[0].components[0].custom_id, 'modpanel:user:111');

  const firstButtonRow = jsonRows[1];
  assert.equal(firstButtonRow.components[0].disabled, true);
  assert.ok(firstButtonRow.components.some((c) => c.custom_id?.startsWith('modpanel:open:111:mute')));
});
