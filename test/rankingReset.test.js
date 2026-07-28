'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/database/db');
const sessions = require('../src/utils/sessions');
const { getWeekKey } = require('../src/utils/time');
const { buildLeaderboard } = require('../src/commands/call/topcall');
const { parseTarget } = require('../src/commands/rankings/resettops');
const {
  parseRankingTarget,
  expandRankingTarget,
  pinLeader,
} = require('../src/utils/rankings');

test('aceita nomes em português e inglês para os rankings', () => {
  assert.equal(parseTarget('CALL'), 'call');
  assert.equal(parseTarget('convites'), 'invites');
  assert.equal(parseTarget('all'), 'all');
  assert.equal(parseTarget('desconhecido'), null);
  assert.equal(parseTarget('conquistas'), null);
});

test('Top Call desconta a fotografia feita no início da temporada', () => {
  const originals = {
    getWeekRanking: db.getWeekRanking,
    getTotalRanking: db.getTotalRanking,
    getCallRankingReset: db.getCallRankingReset,
  };
  const active = new Map(sessions.active);

  try {
    sessions.active.clear();
    db.getWeekRanking = () => [
      { userId: 'a', seconds: 150 },
      { userId: 'b', seconds: 75 },
    ];
    db.getTotalRanking = () => [
      { userId: 'a', seconds: 1_100 },
      { userId: 'b', seconds: 200 },
    ];
    db.getCallRankingReset = () => ({
      at: Date.now(),
      weekKey: getWeekKey(),
      baselines: {
        a: { week: 100, total: 1_000 },
        b: { week: 75, total: 150 },
      },
    });

    assert.deepEqual(buildLeaderboard('guild', 'week'), [
      { userId: 'a', seconds: 50 },
    ]);
    assert.deepEqual(buildLeaderboard('guild', 'total'), [
      { userId: 'a', seconds: 100 },
      { userId: 'b', seconds: 50 },
    ]);
    assert.equal(buildLeaderboard('guild', 'week', false)[0].seconds, 150);
  } finally {
    Object.assign(db, originals);
    sessions.active.clear();
    for (const [key, value] of active) sessions.active.set(key, value);
  }
});

test('fixa um líder sem alterar a pontuação nem a lista original', () => {
  const original = [
    { userId: 'a', seconds: 300 },
    { userId: 'b', seconds: 100 },
  ];
  const pinned = pinLeader(original, 'b');

  assert.deepEqual(pinned, [
    { userId: 'b', seconds: 100 },
    { userId: 'a', seconds: 300 },
  ]);
  assert.equal(original[0].userId, 'a');

  assert.deepEqual(pinLeader(original, 'c', (userId) => ({ userId, seconds: 0 }))[0], {
    userId: 'c',
    seconds: 0,
  });
});

test('normaliza o tipo usado pelo comando Top 1', () => {
  assert.equal(parseRankingTarget('conquistas'), null);
  assert.equal(parseRankingTarget('convites'), 'invites');
  assert.deepEqual(expandRankingTarget('all'), ['call', 'invites']);
});
