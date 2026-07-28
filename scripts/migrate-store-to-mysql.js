'use strict';

/**
 * Importa data/store.json para MySQL (guild_stores + ig_profiles).
 * Uso: node scripts/migrate-store-to-mysql.js
 * Requer DATABASE_URL no .env
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { PrismaClient } = require('@prisma/client');

const STORE = path.join(__dirname, '..', 'data', 'store.json');

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL ausente no .env');
    process.exit(1);
  }
  if (!fs.existsSync(STORE)) {
    console.error('Arquivo não encontrado:', STORE);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(STORE, 'utf8'));
  const guilds = raw.guilds || {};
  const igProfiles = raw.igProfiles || {};
  const prisma = new PrismaClient();

  console.log(`Guilds: ${Object.keys(guilds).length}`);
  console.log(`Perfis IG: ${Object.keys(igProfiles).length}`);

  for (const [guildId, data] of Object.entries(guilds)) {
    await prisma.guildStore.upsert({
      where: { guildId },
      create: { guildId, data, version: 1 },
      update: { data, version: { increment: 1 } },
    });
    console.log(`  ✓ guild ${guildId}`);
  }

  for (const [userId, handle] of Object.entries(igProfiles)) {
    if (!handle) continue;
    await prisma.igProfile.upsert({
      where: { userId },
      create: { userId, handle: String(handle) },
      update: { handle: String(handle) },
    });
  }
  console.log(`  ✓ ${Object.keys(igProfiles).length} perfis IG`);

  // Snapshot de backup
  const backup = path.join(__dirname, '..', 'data', `store.pre-mysql.${Date.now()}.json`);
  fs.copyFileSync(STORE, backup);
  console.log('Backup:', backup);
  console.log('Migração concluída.');
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
