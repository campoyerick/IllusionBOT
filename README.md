# Illusion Community Bot

Bot Discord da Illusion Community (calls, tickets, Instagram, registro, etc.).

## Pré-requisitos

- Node.js 20+
- MySQL 8 (local, remoto ou via Docker)

```bash
# se tiver Docker:
docker compose up -d
```

## Setup rápido

1. Copie `.env.example` → `.env` e preencha:
   - `DISCORD_TOKEN`
   - `DATABASE_URL`
   - (opcional) IDs de cargos/canais conforme `.env.example`

2. Banco e client:

```bash
npm install
npm run prisma:generate
npm run prisma:push
npm run migrate:store   # importa data/store.json → MySQL (bot parado)
```

3. Rodar:

```bash
npm run dev
# ou
npm start
```

## Estrutura

| Pasta | Função |
|-------|--------|
| `src/` | Bot Discord |
| `prisma/` | Schema MySQL |
| `scripts/migrate-store-to-mysql.js` | Migração do JSON legado |
| `public/` | Banners / assets enviados pelo bot |
