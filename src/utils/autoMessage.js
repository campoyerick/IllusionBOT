'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const embeds = require('./embeds');

const CHANNEL_ID = '1523775003898810562';
const INSTAGRAM_URL = 'https://www.instagram.com/illusioncomunity';

const MIN_MS = 2 * 60 * 60 * 1000; // 2 horas
const MAX_MS = 3 * 60 * 60 * 1000; // 3 horas

/** Sorteia um intervalo entre 2 e 3 horas. */
function nextDelay() {
  return MIN_MS + Math.floor(Math.random() * (MAX_MS - MIN_MS + 1));
}

function buildMessage() {
  const embed = embeds
    .base()
    .setTitle('📸 Siga a gente no Instagram!')
    .setDescription(
      `Não perca nenhuma novidade da **Illusion Community**!\n` +
        `Siga o nosso Instagram e fique por dentro de tudo. 💙\n\n` +
        `👉 ${INSTAGRAM_URL}`,
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setURL(INSTAGRAM_URL)
      .setLabel('Seguir no Instagram')
      .setEmoji('📷'),
  );

  return { embeds: [embed], components: [row] };
}

async function send(client) {
  const channel = await client.channels.fetch(CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    console.warn('[autoMessage] Canal não encontrado ou não é de texto:', CHANNEL_ID);
    return;
  }
  await channel.send(buildMessage()).catch((err) => {
    console.error('[autoMessage] falha ao enviar:', err.message);
  });
}

/** Agenda o próximo envio recursivamente com intervalo aleatório de 2-3h. */
function scheduleNext(client) {
  const delay = nextDelay();
  const mins = Math.round(delay / 60000);
  console.log(`   Próxima auto-mensagem de Instagram em ~${mins} min`);
  setTimeout(async () => {
    await send(client);
    scheduleNext(client);
  }, delay);
}

/** Inicia o ciclo de auto-mensagens. */
function start(client) {
  scheduleNext(client);
}

module.exports = { start };
