'use strict';

/**
 * Persistência MySQL (Prisma) + backup JSON.
 * Exporta o mesmo objeto `state` mutável usado por db.js.
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const { PrismaClient } = require('@prisma/client');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

const prisma = new PrismaClient();

/** @type {{ guilds: Record<string, any>, igProfiles: Record<string, string> }} */
const state = { guilds: {}, igProfiles: {} };

let writeTimer = null;
let persistChain = Promise.resolve();
let loaded = false;
const lastKnownVersions = new Map();

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function replaceState(next) {
  for (const k of Object.keys(state.guilds)) delete state.guilds[k];
  for (const k of Object.keys(state.igProfiles)) delete state.igProfiles[k];
  Object.assign(state.guilds, next.guilds || {});
  Object.assign(state.igProfiles, next.igProfiles || {});
}

function loadFromJsonFile() {
  ensureDir();
  if (!fs.existsSync(DB_FILE)) {
    replaceState({ guilds: {}, igProfiles: {} });
    return false;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  const parsed = JSON.parse(raw || '{}');
  replaceState({
    guilds: parsed.guilds || {},
    igProfiles: parsed.igProfiles || {},
  });
  return true;
}

async function hydrateFromMysql() {
  const rows = await prisma.guildStore.findMany();
  const profiles = await prisma.igProfile.findMany();
  const guilds = {};
  lastKnownVersions.clear();
  for (const row of rows) {
    guilds[row.guildId] = row.data && typeof row.data === 'object' ? row.data : {};
    lastKnownVersions.set(row.guildId, row.version);
  }
  const igProfiles = {};
  for (const p of profiles) igProfiles[p.userId] = p.handle;
  replaceState({ guilds, igProfiles });
}

async function persistToMysql() {
  for (const guildId of Object.keys(state.guilds)) {
    const prev = lastKnownVersions.get(guildId) || 0;
    const next = prev + 1;
    await prisma.guildStore.upsert({
      where: { guildId },
      create: { guildId, data: state.guilds[guildId], version: next },
      update: { data: state.guilds[guildId], version: next },
    });
    lastKnownVersions.set(guildId, next);
  }

  const dbProfiles = await prisma.igProfile.findMany({ select: { userId: true } });
  const memIds = new Set(Object.keys(state.igProfiles || {}));
  for (const row of dbProfiles) {
    if (!memIds.has(row.userId)) {
      await prisma.igProfile.delete({ where: { userId: row.userId } });
    }
  }
  for (const userId of memIds) {
    const handle = String(state.igProfiles[userId] || '');
    if (!handle) continue;
    await prisma.igProfile.upsert({
      where: { userId },
      create: { userId, handle },
      update: { handle },
    });
  }
}

function backupJson() {
  try {
    ensureDir();
    fs.writeFileSync(DB_FILE, JSON.stringify(state), 'utf8');
  } catch (err) {
    console.error('[db] Backup JSON falhou:', err.message);
  }
}

async function load() {
  if (!process.env.DATABASE_URL) {
    console.warn('[db] DATABASE_URL ausente — carregando store.json (modo legado).');
    loadFromJsonFile();
    loaded = true;
    return;
  }

  try {
    await hydrateFromMysql();
    if (Object.keys(state.guilds).length === 0 && fs.existsSync(DB_FILE)) {
      console.warn('[db] MySQL vazio — importando store.json (prefira npm run migrate:store).');
      loadFromJsonFile();
      await persistToMysql();
    }
    loaded = true;
    console.log(
      `[db] MySQL OK — ${Object.keys(state.guilds).length} guild(s), ${Object.keys(state.igProfiles).length} perfis IG.`,
    );
  } catch (err) {
    console.error('[db] Falha MySQL, fallback store.json:', err.message);
    loadFromJsonFile();
    loaded = true;
  }
}

function flush() {
  if (!loaded) return persistChain;
  persistChain = persistChain
    .then(async () => {
      if (process.env.DATABASE_URL) await persistToMysql();
      backupJson();
    })
    .catch((err) => {
      console.error('[db] Falha ao persistir:', err.message);
      backupJson();
    });
  return persistChain;
}

async function flushAsync() {
  flush();
  await persistChain;
}

function save() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    flush();
  }, 1500);
}

async function syncFromMysqlIfNeeded() {
  if (!process.env.DATABASE_URL) return;
  try {
    const rows = await prisma.guildStore.findMany();
    let changed = false;
    for (const row of rows) {
      const local = lastKnownVersions.get(row.guildId) || 0;
      if (row.version > local) {
        state.guilds[row.guildId] = row.data && typeof row.data === 'object' ? row.data : {};
        lastKnownVersions.set(row.guildId, row.version);
        changed = true;
      }
    }
    const profiles = await prisma.igProfile.findMany();
    for (const k of Object.keys(state.igProfiles)) delete state.igProfiles[k];
    for (const p of profiles) state.igProfiles[p.userId] = p.handle;
    if (changed) console.log('[db] Estado sincronizado com o painel (MySQL).');
  } catch (err) {
    console.error('[db] syncFromMysqlIfNeeded:', err.message);
  }
}

module.exports = {
  prisma,
  state,
  load,
  flush,
  flushAsync,
  save,
  syncFromMysqlIfNeeded,
  ensureDir,
  DB_FILE,
};
