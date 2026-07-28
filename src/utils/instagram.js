'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  WebhookClient,
  PermissionFlagsBits,
} = require('discord.js');
const db = require('../database/db');
const embeds = require('../utils/embeds');

const MEDIA_RE = /\.(png|jpe?g|gif|webp|mp4|mov|webm|mkv)$/i;

function isMedia(att) {
  if (att.contentType) return /^image\/|^video\//.test(att.contentType);
  return MEDIA_RE.test(att.name || att.url || '');
}

/** Converte "<:nome:123>" numa forma aceita por setEmoji; devolve o unicode como está. */
function parseEmoji(str) {
  if (!str) return null;
  const m = String(str).match(/<(a?):(\w+):(\d+)>/);
  if (m) return { animated: !!m[1], name: m[2], id: m[3] };
  return str;
}

/** Aplica um emoji com fallback, ignorando emojis inválidos. */
function applyEmoji(btn, raw, fallback) {
  const emoji = parseEmoji(raw) || fallback;
  try {
    btn.setEmoji(emoji);
  } catch {
    if (fallback) btn.setEmoji(fallback);
  }
  return btn;
}

function handleToUrl(handle) {
  if (/^https?:\/\//i.test(handle)) return handle;
  return 'https://instagram.com/' + handle.replace(/^@/, '');
}

function jumpUrl(guildId, channelId, messageId) {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

function webhookClient(guildId, kind) {
  const cred = db.getIgWebhook(guildId, kind);
  return cred ? new WebhookClient({ id: cred.id, token: cred.token }) : null;
}

/** Reutiliza o webhook salvo ou cria um novo no canal (por boy/girl). */
async function getWebhook(channel, kind) {
  const guildId = channel.guild.id;
  const existing = webhookClient(guildId, kind);
  if (existing) return existing;

  const me = channel.guild.members.me;
  if (!me || !channel.permissionsFor(me).has(PermissionFlagsBits.ManageWebhooks)) return null;

  const label = kind === 'girl' ? 'Girl' : 'Boy';
  const wh = await channel
    .createWebhook({ name: `Illusion Instagram ${label}` })
    .catch(() => null);
  if (!wh) return null;

  db.setIgWebhook(guildId, kind, { id: wh.id, token: wh.token });
  return new WebhookClient({ id: wh.id, token: wh.token });
}

/** Monta a linha de botões da postagem. */
function buildPostComponents(guildId, messageId, post, authorHandle) {
  const emo = db.getIgEmojis(guildId);

  const likeBtn = applyEmoji(
    new ButtonBuilder()
      .setCustomId(`ig:like:${messageId}`)
      .setStyle(ButtonStyle.Secondary)
      .setLabel(String(post.likes.length)),
    emo.like,
    '❤️',
  );

  const commentBtn = applyEmoji(
    new ButtonBuilder()
      .setCustomId(`ig:comment:${messageId}`)
      .setStyle(ButtonStyle.Secondary)
      .setLabel(String(post.comments.length)),
    emo.comment,
    '💬',
  );

  let linkBtn;
  if (authorHandle) {
    linkBtn = applyEmoji(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setURL(handleToUrl(authorHandle))
        .setLabel('Instagram'),
      emo.link,
      '📷',
    );
  } else {
    linkBtn = applyEmoji(
      new ButtonBuilder()
        .setCustomId(`ig:nolink:${messageId}`)
        .setStyle(ButtonStyle.Secondary)
        .setLabel('Instagram'),
      emo.link,
      '📷',
    );
  }

  const menuBtn = new ButtonBuilder()
    .setCustomId(`ig:menu:${messageId}`)
    .setStyle(ButtonStyle.Secondary)
    .setLabel('Ver')
    .setEmoji('📋');

  return [new ActionRowBuilder().addComponents(likeBtn, commentBtn, linkBtn, menuBtn)];
}

/** Mensagem temporária no canal (auto-apaga). */
async function tempWarn(channel, content) {
  const msg = await channel.send({ content, allowedMentions: { parse: [] } }).catch(() => null);
  if (msg) setTimeout(() => msg.delete().catch(() => {}), 10_000);
}

/**
 * Trata mensagens nos canais boy/girl do Instagram:
 * - precisa Verificado + cargo de gênero do canal
 * - com mídia → vira postagem estilo IG
 */
async function handlePost(message, client) {
  const guildId = message.guild.id;
  if (message.author.bot || message.webhookId) return false;

  const kind = db.getIgChannelKind(guildId, message.channel.id);
  if (!kind) return false;

  const verify = db.getIgVerify(guildId);
  const verifiedRoleId = verify.verifiedRoleId;
  const genderRoleId = db.getIgGenderRoleId(kind);
  const member = message.member;
  const isVerified = verifiedRoleId && member?.roles.cache.has(verifiedRoleId);
  const hasGender = genderRoleId && member?.roles.cache.has(genderRoleId);
  const label = kind === 'girl' ? 'feminino' : 'masculino';

  if (!isVerified || !hasGender) {
    await message.delete().catch(() => {});
    let reason;
    if (!isVerified && !hasGender) {
      reason =
        `${message.author} para postar no Instagram **${label}** você precisa do cargo **Verificado** ` +
        `e do cargo de gênero correspondente. Use o canal de verificação e o registro.`;
    } else if (!isVerified) {
      reason =
        `${message.author} só membros **Verificado** podem postar aqui. Use o canal de verificação.`;
    } else {
      reason =
        `${message.author} este canal é só para o gênero **${label}**. ` +
        `Confira seu cargo de registro ou use o outro canal.`;
    }
    await tempWarn(message.channel, reason);
    return true;
  }

  const media = [...message.attachments.values()].filter(isMedia);
  if (media.length === 0) return false;

  const webhook = await getWebhook(message.channel, kind);
  if (!webhook) {
    await message.channel
      .send({
        embeds: [
          embeds.error(
            'Não consegui criar o webhook do Instagram. Confirme se tenho a permissão **Gerenciar Webhooks** neste canal.',
          ),
        ],
      })
      .catch(() => {});
    return false;
  }

  const sent = await webhook
    .send({
      username: (member?.displayName || message.author.username).slice(0, 80),
      avatarURL: (member || message.author).displayAvatarURL({
        extension: 'png',
        size: 256,
        forceStatic: true,
      }),
      content: message.content ? message.content.slice(0, 2000) : undefined,
      files: media.map((a) => a.url),
      allowedMentions: { parse: [] },
    })
    .catch((err) => {
      console.error('[instagram] falha ao enviar webhook:', err.message);
      return null;
    });

  if (!sent) return false;

  db.addIgPost(guildId, sent.id, message.author.id, kind);
  const post = db.getIgPost(guildId, sent.id);
  const handle = db.getIgProfile(message.author.id);
  await webhook
    .editMessage(sent.id, {
      components: buildPostComponents(guildId, sent.id, post, handle),
    })
    .catch(() => {});

  await message.delete().catch(() => {});
  return true;
}

// ----- Notificações no privado -----

async function dm(client, userId, embed) {
  const user = await client.users.fetch(userId).catch(() => null);
  if (user) await user.send({ embeds: [embed] }).catch(() => {});
}

// ----- Interações -----

async function refreshPost(guildId, messageId) {
  const post = db.getIgPost(guildId, messageId);
  if (!post) return;
  const kinds = post.kind ? [post.kind] : ['boy', 'girl'];
  const handle = db.getIgProfile(post.authorId);
  const components = buildPostComponents(guildId, messageId, post, handle);

  for (const k of kinds) {
    const wh = webhookClient(guildId, k);
    if (!wh) continue;
    const ok = await wh
      .editMessage(messageId, { components })
      .then(() => true)
      .catch(() => false);
    if (ok) return;
  }
}

async function handleLike(interaction, client, messageId) {
  const guildId = interaction.guild.id;
  const post = db.getIgPost(guildId, messageId);
  if (!post) {
    return interaction.reply({
      embeds: [embeds.error('Postagem não encontrada.')],
      ephemeral: true,
    });
  }

  await interaction.deferUpdate();
  const liked = db.toggleIgLike(guildId, messageId, interaction.user.id);
  await refreshPost(guildId, messageId);

  if (liked && post.authorId !== interaction.user.id) {
    await dm(
      client,
      post.authorId,
      embeds
        .base()
        .setDescription(
          `❤️ ${interaction.user} curtiu a sua postagem no Instagram!\n[Ver postagem](${jumpUrl(guildId, interaction.channelId, messageId)})`,
        ),
    );
  }
}

async function handleCommentButton(interaction, messageId) {
  if (!db.getIgPost(interaction.guild.id, messageId)) {
    return interaction.reply({
      embeds: [embeds.error('Postagem não encontrada.')],
      ephemeral: true,
    });
  }
  const modal = new ModalBuilder()
    .setCustomId(`ig:commentmodal:${messageId}`)
    .setTitle('Comentar');
  const input = new TextInputBuilder()
    .setCustomId('text')
    .setLabel('Seu comentário')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(300)
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

async function handleCommentModal(interaction, client, messageId) {
  const guildId = interaction.guild.id;
  const post = db.getIgPost(guildId, messageId);
  if (!post) {
    return interaction.reply({
      embeds: [embeds.error('Postagem não encontrada.')],
      ephemeral: true,
    });
  }

  const text = interaction.fields.getTextInputValue('text').trim();
  db.addIgComment(guildId, messageId, interaction.user.id, text);
  await refreshPost(guildId, messageId);

  await interaction.reply({
    embeds: [embeds.success('Comentário publicado!')],
    ephemeral: true,
  });

  if (post.authorId !== interaction.user.id) {
    await dm(
      client,
      post.authorId,
      embeds
        .base()
        .setDescription(
          `💬 ${interaction.user} comentou na sua postagem:\n> ${text}\n[Ver postagem](${jumpUrl(guildId, interaction.channelId, messageId)})`,
        ),
    );
  }
}

async function handleNoLink(interaction, messageId) {
  const post = db.getIgPost(interaction.guild.id, messageId);
  const mine = post && post.authorId === interaction.user.id;
  return interaction.reply({
    embeds: [
      embeds.base().setDescription(
        mine
          ? '📷 Você ainda não vinculou seu Instagram. Use `/instagramperfil` para vincular e aparecer no botão.'
          : '📷 Este usuário ainda não vinculou o Instagram.',
      ),
    ],
    ephemeral: true,
  });
}

async function handleMenu(interaction, messageId) {
  if (!db.getIgPost(interaction.guild.id, messageId)) {
    return interaction.reply({
      embeds: [embeds.error('Postagem não encontrada.')],
      ephemeral: true,
    });
  }
  const select = new StringSelectMenuBuilder()
    .setCustomId(`ig:view:${messageId}`)
    .setPlaceholder('O que você quer ver?')
    .addOptions(
      { label: 'Quem curtiu', value: 'likes', emoji: '❤️' },
      { label: 'Quem comentou', value: 'comments', emoji: '💬' },
    );
  return interaction.reply({
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true,
  });
}

async function handleView(interaction, messageId) {
  const post = db.getIgPost(interaction.guild.id, messageId);
  if (!post) {
    return interaction.update({
      embeds: [embeds.error('Postagem não encontrada.')],
      components: [],
    });
  }

  const which = interaction.values[0];
  const embed = embeds.base();

  if (which === 'likes') {
    embed.setTitle('❤️ Curtidas');
    embed.setDescription(
      post.likes.length
        ? post.likes.map((id) => `<@${id}>`).join(', ').slice(0, 4000)
        : 'Ninguém curtiu ainda.',
    );
  } else {
    embed.setTitle('💬 Comentários');
    embed.setDescription(
      post.comments.length
        ? post.comments
            .map((c) => `<@${c.userId}>: ${c.text}`)
            .join('\n')
            .slice(0, 4000)
        : 'Nenhum comentário ainda.',
    );
  }

  return interaction.update({ embeds: [embed], components: [] });
}

/** Roteia botões ig:*. Retorna true se tratou. */
async function handleButton(interaction, client) {
  const instagrammod = require('../commands/social/instagrammod');
  const [, action, messageId] = interaction.customId.split(':');

  switch (action) {
    case 'like':
      await handleLike(interaction, client, messageId);
      return true;
    case 'comment':
      await handleCommentButton(interaction, messageId);
      return true;
    case 'nolink':
      await handleNoLink(interaction, messageId);
      return true;
    case 'menu':
      await handleMenu(interaction, messageId);
      return true;
    case 'setemojis': {
      if (!instagrammod.hasPermission(interaction.member)) {
        await interaction.reply({
          embeds: [embeds.error('Você não tem permissão para isso.')],
          ephemeral: true,
        });
        return true;
      }
      const emo = db.getIgEmojis(interaction.guild.id);
      const modal = new ModalBuilder()
        .setCustomId('ig:emojismodal')
        .setTitle('Emojis do Instagram');
      const mk = (id, label, val) =>
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId(id)
            .setLabel(label)
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setValue(val || ''),
        );
      modal.addComponents(
        mk('like', 'Emoji de curtir', emo.like),
        mk('comment', 'Emoji de comentar', emo.comment),
        mk('link', 'Emoji do Instagram', emo.link),
      );
      await interaction.showModal(modal);
      return true;
    }
    case 'refreshpanel': {
      if (!instagrammod.hasPermission(interaction.member)) {
        await interaction.reply({
          embeds: [embeds.error('Você não tem permissão para isso.')],
          ephemeral: true,
        });
        return true;
      }
      await interaction.update(instagrammod.buildPanel(interaction.guild));
      return true;
    }
    case 'page': {
      if (!instagrammod.hasPermission(interaction.member)) {
        await interaction.reply({
          embeds: [embeds.error('Você não tem permissão para isso.')],
          ephemeral: true,
        });
        return true;
      }
      const page = interaction.customId.split(':')[2];
      if (page === 'verify') {
        await interaction.update(instagrammod.buildVerifyAdminPanel(interaction.guild));
        return true;
      }
      if (page === 'posts') {
        await interaction.update(instagrammod.buildPanel(interaction.guild));
        return true;
      }
      return true;
    }
    default:
      return false;
  }
}

async function handleModal(interaction, client) {
  const instagrammod = require('../commands/social/instagrammod');
  const parts = interaction.customId.split(':');
  const action = parts[1];

  if (action === 'commentmodal') {
    await handleCommentModal(interaction, client, parts[2]);
    return true;
  }

  if (action === 'emojismodal') {
    if (!instagrammod.hasPermission(interaction.member)) {
      await interaction.reply({
        embeds: [embeds.error('Você não tem permissão para isso.')],
        ephemeral: true,
      });
      return true;
    }
    db.setIgEmojis(interaction.guild.id, {
      like: interaction.fields.getTextInputValue('like').trim(),
      comment: interaction.fields.getTextInputValue('comment').trim(),
      link: interaction.fields.getTextInputValue('link').trim(),
    });
    await interaction.update(instagrammod.buildPanel(interaction.guild));
    return true;
  }

  return false;
}

async function handleSelect(interaction) {
  const parts = interaction.customId.split(':');
  if (parts[1] === 'view') {
    await handleView(interaction, parts[2]);
    return true;
  }
  return false;
}

async function handleChannelSelect(interaction) {
  const instagrammod = require('../commands/social/instagrammod');
  const parts = interaction.customId.split(':');
  // ig:setchannel:boy | ig:setchannel:girl
  if (parts[1] !== 'setchannel') return false;
  if (!instagrammod.hasPermission(interaction.member)) {
    await interaction.reply({
      embeds: [embeds.error('Você não tem permissão para isso.')],
      ephemeral: true,
    });
    return true;
  }

  const kind = parts[2];
  if (!db.IG_CHANNEL_KINDS.includes(kind)) return false;

  const channelId = interaction.values[0];
  const otherKind = kind === 'boy' ? 'girl' : 'boy';
  if (db.getIgChannel(interaction.guild.id, otherKind) === channelId) {
    await interaction.reply({
      embeds: [embeds.error('Esse canal já está configurado no outro gênero. Escolha canais diferentes.')],
      ephemeral: true,
    });
    return true;
  }

  await db.setIgChannel(interaction.guild.id, kind, channelId);
  await interaction.update(instagrammod.buildPanel(interaction.guild));
  return true;
}

module.exports = {
  handlePost,
  buildPostComponents,
  handleButton,
  handleModal,
  handleSelect,
  handleChannelSelect,
};
