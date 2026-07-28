# Illusion — Painel Staff + Bot MySQL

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
   - `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` (app OAuth no Discord Developer Portal)
   - `AUTH_SECRET` (string aleatória)
   - `DISCORD_GUILD_ID`
   - `STAFF_MOD_ROLE_ID` / `STAFF_ADMIN_ROLE_ID`

2. Redirect OAuth no Discord Portal:
   `http://localhost:3000/api/auth/callback/discord`

3. Banco e client:

```bash
npm install
npm run prisma:generate
npm run prisma:push
npm run migrate:store   # importa data/store.json → MySQL (bot parado)
```

4. Rodar:

```bash
# terminal 1 — bot
npm run dev

# terminal 2 — painel
npm run dev:panel
```

Painel: http://localhost:3000

## Estrutura

| Pasta | Função |
|-------|--------|
| `src/` | Bot Discord |
| `panel/` | Next.js + HeroUI |
| `prisma/` | Schema MySQL compartilhado |
| `scripts/migrate-store-to-mysql.js` | Migração do JSON |

## Permissões do painel

- **Mod:** acesso aos módulos operacionais
- **Admin:** Config, reset de tops, editar tempo de call, fixar Top 1

Login exige cargo mod/admin no guild configurado.

## Deploy

1. Suba MySQL e rode `prisma db push` + `migrate:store` uma vez
2. Bot e painel devem apontar para o mesmo `DATABASE_URL`
3. Configure `AUTH_URL` / `NEXTAUTH_URL` com a URL pública do painel
4. Adicione o redirect OAuth de produção no Discord Portal
