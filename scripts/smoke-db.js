'use strict';

/**
 * Smoke test: carrega a API do db sem MySQL (fallback JSON).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Força fallback JSON para o teste sem MySQL
const hadUrl = process.env.DATABASE_URL;
delete process.env.DATABASE_URL;

const db = require('../src/database/db');

async function main() {
  await db.load();
  const guildId = Object.keys(require('../data/store.json').guilds || {})[0];
  if (!guildId) throw new Error('store.json sem guild');
  const ranking = db.getTotalRanking(guildId);
  const ticket = db.getTicket(guildId);
  console.log('OK load JSON fallback');
  console.log('guild', guildId);
  console.log('call users ranked', ranking.length);
  console.log('ticket counter', ticket.counter);
  console.log('open tickets', Object.keys(ticket.open || {}).length);
  if (hadUrl) process.env.DATABASE_URL = hadUrl;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
