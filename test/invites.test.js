'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectUsedInvite } = require('../src/utils/inviteTracker');
const { statsText } = require('../src/commands/utilitarios/convite');

function saved(code, uses, extra = {}) {
  return {
    code,
    uses,
    maxUses: 0,
    inviterId: `owner-${code}`,
    channelId: 'channel',
    createdTimestamp: 1,
    deletedAt: null,
    ...extra,
  };
}

test('detecta qual contador de convite aumentou', () => {
  const previous = new Map([
    ['alpha', saved('alpha', 2)],
    ['beta', saved('beta', 5)],
  ]);
  const current = new Map([
    ['alpha', saved('alpha', 3)],
    ['beta', saved('beta', 5)],
  ]);

  const used = detectUsedInvite(previous, current);
  assert.equal(used.code, 'alpha');
  assert.equal(used.inviterId, 'owner-alpha');
  assert.equal(used.delta, 1);
});

test('reconhece o último uso de convite limitado que desapareceu', () => {
  const now = Date.now();
  const previous = new Map([
    ['single', saved('single', 0, { maxUses: 1, deletedAt: now })],
  ]);

  const used = detectUsedInvite(previous, new Map(), now + 100);
  assert.equal(used.code, 'single');
  assert.equal(used.uses, 1);
});

test('não atribui entrada quando nenhum contador mudou', () => {
  const previous = new Map([['same', saved('same', 4)]]);
  const current = new Map([['same', saved('same', 4)]]);
  assert.equal(detectUsedInvite(previous, current), null);
});

test('formata totais, ativos, saídas e posição no ranking', () => {
  const text = statsText({ total: 7, active: 5, left: 2 }, 3);
  assert.match(text, /\*\*7\*\* convite/);
  assert.match(text, /\*\*5\*\* membro/);
  assert.match(text, /\*\*2\*\* saída/);
  assert.match(text, /\*\*#3\*\*/);
});
