'use strict';

const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { brand } = require('../config');
const { formatShort } = require('./time');

const W = 940;
const H = 360;
// Usamos apenas Arial porque @napi-rs/canvas no Windows não resolve bem a
// cadeia de fallback "Segoe UI, Arial, sans-serif" para caracteres acentuados.
const FONT = 'Arial, sans-serif';
const FONT_UI = GlobalFonts.has('Segoe UI') ? 'Segoe UI' : FONT;
const FONT_EMOJI = GlobalFonts.has('Segoe UI Emoji') ? 'Segoe UI Emoji' : FONT_UI;
const FONT_CJK = GlobalFonts.has('Microsoft YaHei') ? 'Microsoft YaHei' : FONT_UI;
const TNY_HAND_FONT = GlobalFonts.has('Ink Free') ? 'Ink Free' : FONT_UI;
const TNY_SCRIPT_FONT = GlobalFonts.has('Segoe Script')
  ? 'Segoe Script'
  : GlobalFonts.has('Segoe Print')
    ? 'Segoe Print'
    : TNY_HAND_FONT;
const TNY_TEMPLATE_PATH = path.join(__dirname, '..', '..', 'assets', 'tellonym-template.png');
const TNY_ROMANTIC_PATH = path.join(__dirname, '..', '..', 'assets', 'tellonym-romantic-template.png');

/** Cache dos templates do Tellonym (carregados sob demanda). */
const tnyImageCache = new Map();
function loadCachedImage(filePath) {
  if (!tnyImageCache.has(filePath)) {
    tnyImageCache.set(
      filePath,
      loadImage(filePath).catch((err) => {
        tnyImageCache.delete(filePath);
        throw err;
      }),
    );
  }
  return tnyImageCache.get(filePath);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Escolhe fonte por caractere (latin / emoji / CJK) para nomes e textos mistos. */
function fontForChar(ch, preferFont = FONT_UI) {
  const cp = ch.codePointAt(0);
  if (
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) ||
    (cp >= 0x1f1e0 && cp <= 0x1f1ff) ||
    (cp >= 0x2600 && cp <= 0x27bf) ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    cp === 0x200d ||
    cp === 0x20e3
  ) {
    return FONT_EMOJI;
  }
  if (
    (cp >= 0x3040 && cp <= 0x30ff) ||
    (cp >= 0x3400 && cp <= 0x9fff) ||
    (cp >= 0xac00 && cp <= 0xd7af) ||
    (cp >= 0xff00 && cp <= 0xffef)
  ) {
    return FONT_CJK;
  }
  return preferFont;
}

function graphemesOf(text) {
  const s = String(text ?? '');
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return [...new Intl.Segmenter('pt', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment);
  }
  return [...s];
}

/** Mede largura respeitando fontes por caractere (Unicode / emoji). */
function measureRichWidth(ctx, text, size, preferFont = FONT_UI) {
  let w = 0;
  for (const g of graphemesOf(text)) {
    ctx.font = `${size}px ${fontForChar(g, preferFont)}`;
    w += ctx.measureText(g).width;
  }
  return w;
}

/** Desenha texto com fonte por caractere (Unicode / emoji). */
function fillRichText(ctx, text, x, y, size, preferFont = FONT_UI) {
  let cursor = x;
  for (const g of graphemesOf(text)) {
    const font = fontForChar(g, preferFont);
    ctx.font = `${size}px ${font}`;
    ctx.fillText(g, cursor, y);
    cursor += ctx.measureText(g).width;
  }
  return cursor - x;
}

/** Quebra texto rico em linhas (Unicode-aware). */
function wrapRichLines(ctx, text, maxWidth, maxLines, size, preferFont = FONT_UI) {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const lines = [];
  let cur = '';

  const widthOf = (t) => measureRichWidth(ctx, t, size, preferFont);

  const pushOverflow = (word) => {
    let rest = word;
    while (rest && lines.length < maxLines) {
      let cut = rest.length;
      while (cut > 1 && widthOf(rest.slice(0, cut)) > maxWidth) cut--;
      if (cut < 1) cut = 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
      if (lines.length >= maxLines) return '';
    }
    return rest;
  };

  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (widthOf(test) <= maxWidth) {
      cur = test;
      continue;
    }
    if (cur) lines.push(cur);
    if (lines.length >= maxLines) {
      cur = '';
      break;
    }
    if (widthOf(word) > maxWidth) {
      cur = pushOverflow(word);
    } else {
      cur = word;
    }
    if (lines.length >= maxLines) {
      cur = '';
      break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);

  if (lines.length >= maxLines && words.length) {
    const last = lines[lines.length - 1];
    let trimmed = last;
    while (trimmed.length > 1 && widthOf(`${trimmed}…`) > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    lines[lines.length - 1] = `${trimmed}…`;
  }
  return lines;
}

/** Desenha um avatar circular com anel. Faz fallback para círculo sólido. */
async function drawAvatar(ctx, url, cx, cy, size, ringColor) {
  const r = size / 2;
  try {
    const img = await loadImage(url);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, cx - r, cy - r, size, size);
    ctx.restore();
  } catch {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1b2740';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = ringColor;
  ctx.stroke();
}

/** Pílula com avatar + @nome (ou Anônimo). */
async function drawSenderPill(ctx, { x, y, anonymous, name, avatarURL, ringColor, maxTextW = 360 }) {
  const pillH = 64;
  const icon = 40;
  const padX = 18;
  const label = anonymous ? 'Anônimo' : `@${String(name || 'alguém').replace(/^@/, '')}`;
  const fontSize = 24;
  const textW = Math.min(measureRichWidth(ctx, label, fontSize, FONT_UI), maxTextW);
  const pillW = padX * 2 + icon + 12 + textW;
  const pillX = x - pillW / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, pillX, y, pillW, pillH, pillH / 2);
  ctx.fillStyle = 'rgba(20,16,14,0.88)';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, pillX, y, pillW, pillH, pillH / 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.stroke();

  const iconCx = pillX + padX + icon / 2;
  const iconCy = y + pillH / 2;

  if (anonymous || !avatarURL) {
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, icon / 2, 0, Math.PI * 2);
    ctx.fillStyle = ringColor;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 22px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.fillText('?', iconCx, iconCy + 8);
    ctx.textAlign = 'left';
  } else {
    await drawAvatar(ctx, avatarURL, iconCx, iconCy, icon, ringColor);
  }

  ctx.fillStyle = '#f5f0ea';
  fillRichText(ctx, label, iconCx + icon / 2 + 12, iconCy + 8, fontSize, FONT_UI);
  return { pillW, pillH, pillX };
}

/** Trunca texto para caber em `maxWidth`, adicionando "…" se preciso. */
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) {
    t = t.slice(0, -1);
  }
  return t + '…';
}

/**
 * Gera o card de tempo em call (buffer PNG).
 * @returns {Promise<Buffer>}
 */
async function renderCallCard({
  displayName,
  avatarURL,
  weekSeconds,
  totalSeconds,
  rank,
  totalMembers,
  weekTopSeconds,
}) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // --- Fundo ---
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, brand.colorDark);
  bg.addColorStop(1, brand.colorDark2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Brilho azul decorativo (canto superior direito)
  const glow = ctx.createRadialGradient(W - 120, 40, 20, W - 120, 40, 380);
  glow.addColorStop(0, 'rgba(43,127,255,0.35)');
  glow.addColorStop(1, 'rgba(43,127,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // --- Card interno ---
  const pad = 28;
  roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(91,155,255,0.35)';
  ctx.stroke();

  // Barra de destaque à esquerda
  roundRect(ctx, pad, pad, 8, H - pad * 2, 8);
  ctx.fillStyle = brand.colorHex;
  ctx.fill();

  // --- Avatar ---
  const avSize = 150;
  const avX = 70;
  const avY = H / 2 - avSize / 2;
  try {
    const img = await loadImage(avatarURL);
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, avX, avY, avSize, avSize);
    ctx.restore();
  } catch {
    // fallback: círculo sólido
    ctx.beginPath();
    ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#1b2740';
    ctx.fill();
  }
  // Anel azul do avatar
  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2 + 4, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = brand.accent;
  ctx.stroke();

  // --- Textos ---
  const textX = avX + avSize + 40;

  ctx.fillStyle = brand.accent;
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText(brand.name.toUpperCase(), textX, 78);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 44px ${FONT}`;
  const name = displayName.length > 20 ? displayName.slice(0, 19) + '…' : displayName;
  ctx.fillText(name, textX, 128);

  // Bloco tempo da semana
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('TEMPO NA SEMANA', textX, 178);

  ctx.fillStyle = brand.colorHex;
  ctx.font = `800 56px ${FONT}`;
  ctx.fillText(formatShort(weekSeconds), textX, 232);

  // Barra de progresso (relativa ao 1º lugar)
  const barX = textX;
  const barY = 258;
  const barW = 420;
  const barH = 16;
  roundRect(ctx, barX, barY, barW, barH, barH / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();

  const ratio = weekTopSeconds > 0 ? Math.min(1, weekSeconds / weekTopSeconds) : 0;
  if (ratio > 0) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, brand.accent);
    grad.addColorStop(1, brand.colorHex);
    roundRect(ctx, barX, barY, Math.max(barH, barW * ratio), barH, barH / 2);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // --- Coluna direita: rank e total ---
  const rightX = W - 60;
  ctx.textAlign = 'right';

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('RANKING', rightX, 178);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 46px ${FONT}`;
  const rankText = rank > 0 ? `#${rank}` : '—';
  ctx.fillText(rankText, rightX, 224);

  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(`de ${totalMembers} membros`, rightX, 250);

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText(`Total: ${formatShort(totalSeconds)}`, rightX, 300);

  ctx.textAlign = 'left';

  return canvas.toBuffer('image/png');
}

// ---------- Card de ranking (top call) ----------

const MEDAL_COLORS = ['#FFD34D', '#CBD5E1', '#E8A15C'];

/**
 * Gera a imagem do ranking (top call).
 * entries: [{ displayName, avatarURL, seconds }]
 */
async function renderTopCard({ title, subtitle, entries }) {
  const rows = entries.slice(0, 10);
  const rowH = 78;
  const headerH = 120;
  const width = 940;
  const height = headerH + Math.max(1, rows.length) * rowH + 30;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Fundo
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, brand.colorDark);
  bg.addColorStop(1, brand.colorDark2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width - 100, 20, 20, width - 100, 20, 420);
  glow.addColorStop(0, 'rgba(43,127,255,0.28)');
  glow.addColorStop(1, 'rgba(43,127,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Cabeçalho
  ctx.fillStyle = brand.accent;
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText(brand.name.toUpperCase(), 40, 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText(title, 40, 92);

  if (subtitle) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(subtitle, width - 40, 92);
    ctx.textAlign = 'left';
  }

  if (rows.length === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = `500 24px ${FONT}`;
    ctx.fillText('Nenhum tempo registrado ainda. 🎧', 40, headerH + 50);
    return canvas.toBuffer('image/png');
  }

  const maxSeconds = rows[0].seconds || 1;

  for (let i = 0; i < rows.length; i++) {
    const e = rows[i];
    const y = headerH + i * rowH;
    const top3 = i < 3;

    // Faixa da linha
    roundRect(ctx, 30, y, width - 60, rowH - 12, 16);
    ctx.fillStyle = top3 ? 'rgba(43,127,255,0.10)' : 'rgba(255,255,255,0.03)';
    ctx.fill();
    if (top3) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(91,155,255,0.35)';
      ctx.stroke();
    }

    const cy = y + (rowH - 12) / 2;

    // Posição / medalha
    ctx.textAlign = 'center';
    ctx.font = `800 26px ${FONT}`;
    ctx.fillStyle = top3 ? MEDAL_COLORS[i] : 'rgba(255,255,255,0.6)';
    ctx.fillText(`${i + 1}`, 70, cy + 9);
    ctx.textAlign = 'left';

    // Avatar
    await drawAvatar(ctx, e.avatarURL, 130, cy, 46, top3 ? MEDAL_COLORS[i] : brand.accent);

    // Nome
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 24px ${FONT}`;
    const name = fitText(ctx, e.displayName, 380);
    ctx.fillText(name, 170, cy + 8);

    // Barra proporcional
    const barX = 560;
    const barW = 190;
    const barH = 12;
    roundRect(ctx, barX, cy - barH / 2, barW, barH, barH / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    const ratio = Math.min(1, e.seconds / maxSeconds);
    if (ratio > 0) {
      const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      grad.addColorStop(0, brand.accent);
      grad.addColorStop(1, brand.colorHex);
      roundRect(ctx, barX, cy - barH / 2, Math.max(barH, barW * ratio), barH, barH / 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Tempo
    ctx.textAlign = 'right';
    ctx.fillStyle = brand.colorHex;
    ctx.font = `800 24px ${FONT}`;
    ctx.fillText(formatShort(e.seconds), width - 45, cy + 8);
    ctx.textAlign = 'left';
  }

  return canvas.toBuffer('image/png');
}

// ---------- Card de moderação (ban/mute/castigo) ----------

const ACTION_STYLES = {
  ban: { color: '#ED4245', glow: 'rgba(237,66,69,0.30)', label: 'BANIDO', emoji: '🔨' },
  mute: { color: '#607D8B', glow: 'rgba(96,125,139,0.30)', label: 'MUTADO', emoji: '🔇' },
  tempmute: { color: '#F59E0B', glow: 'rgba(245,158,11,0.28)', label: 'MUTE TEMPORÁRIO', emoji: '⏳' },
  castigo: { color: '#9B59B6', glow: 'rgba(155,89,182,0.30)', label: 'DE CASTIGO', emoji: '⛔' },
  unmute: { color: '#2ECC71', glow: 'rgba(46,204,113,0.28)', label: 'DESMUTADO', emoji: '🔊' },
};

/**
 * Gera a imagem de uma ação de moderação.
 */
async function renderModCard({ action, displayName, avatarURL, moderatorName, reason, duration }) {
  const style = ACTION_STYLES[action] || ACTION_STYLES.mute;
  const width = 940;
  const height = 300;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Fundo
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, brand.colorDark);
  bg.addColorStop(1, brand.colorDark2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Brilho na cor da ação
  const glow = ctx.createRadialGradient(160, height / 2, 30, 160, height / 2, 460);
  glow.addColorStop(0, style.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Card interno
  const pad = 24;
  roundRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = style.color;
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Barra lateral colorida
  roundRect(ctx, pad, pad, 8, height - pad * 2, 8);
  ctx.fillStyle = style.color;
  ctx.fill();

  // Avatar
  const avCx = 130;
  const avCy = height / 2;
  await drawAvatar(ctx, avatarURL, avCx, avCy, 150, style.color);

  const textX = avCx + 110;

  // Etiqueta da ação
  ctx.fillStyle = style.color;
  ctx.font = `800 26px ${FONT}`;
  ctx.fillText(style.label, textX, 92);

  // Nome
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 42px ${FONT}`;
  ctx.fillText(fitText(ctx, displayName, width - textX - 60), textX, 140);

  // Duração (se houver)
  let lineY = 182;
  if (duration) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText('DURAÇÃO', textX, lineY);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText(duration, textX + 120, lineY);
    lineY += 40;
  }

  // Motivo
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText('MOTIVO', textX, lineY);
  ctx.fillStyle = '#ffffff';
  ctx.font = `500 22px ${FONT}`;
  ctx.fillText(fitText(ctx, reason || 'Não informado', width - textX - 160), textX + 120, lineY);

  // Moderador (rodapé direito)
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(`por ${moderatorName}`, width - 45, height - 45);
  ctx.textAlign = 'left';

  return canvas.toBuffer('image/png');
}

// ---------- Card de registro / boas-vindas ----------

const GENDER_STYLES = {
  male: { label: 'Masculino', emoji: '♂', color: '#5B9BFF' },
  female: { label: 'Feminino', emoji: '♀', color: '#FF6FB5' },
  other: { label: 'Outro', emoji: '⚧', color: '#9B8CFF' },
};

/**
 * Gera o card de boas-vindas do registro (buffer PNG).
 */
async function renderRegisterCard({ displayName, avatarURL, age, gender, memberNumber }) {
  const g = GENDER_STYLES[gender] || GENDER_STYLES.other;
  const width = 940;
  const height = 320;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Fundo
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, brand.colorDark);
  bg.addColorStop(1, brand.colorDark2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Brilho na cor do gênero
  const glow = ctx.createRadialGradient(150, height / 2, 30, 150, height / 2, 480);
  glow.addColorStop(0, 'rgba(43,127,255,0.30)');
  glow.addColorStop(1, 'rgba(43,127,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Card interno
  const pad = 24;
  roundRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(91,155,255,0.35)';
  ctx.stroke();

  // Barra lateral
  roundRect(ctx, pad, pad, 8, height - pad * 2, 8);
  ctx.fillStyle = brand.colorHex;
  ctx.fill();

  // Avatar
  const avCx = 135;
  const avCy = height / 2;
  await drawAvatar(ctx, avatarURL, avCx, avCy, 160, g.color);

  const textX = avCx + 120;

  // Etiqueta
  ctx.fillStyle = brand.accent;
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText('BEM-VINDO(A) À', textX, 88);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 34px ${FONT}`;
  ctx.fillText(brand.name.toUpperCase(), textX, 126);

  // Nome
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText(fitText(ctx, displayName, width - textX - 60), textX, 186);

  // Chips (idade / gênero)
  let chipX = textX;
  const chipY = 214;
  const chipH = 44;

  function drawChip(label, value, accent) {
    const text = `${label}: ${value}`;
    ctx.font = `700 22px ${FONT}`;
    const w = ctx.measureText(text).width + 40;
    roundRect(ctx, chipX, chipY, w, chipH, chipH / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.6;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, chipX + 20, chipY + 29);
    chipX += w + 14;
  }

  drawChip('Idade', String(age), brand.accent);
  drawChip('Gênero', `${g.emoji} ${g.label}`, g.color);

  // Número de membro (rodapé direito)
  if (memberNumber) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(`Membro registrado #${memberNumber}`, width - 45, height - 40);
    ctx.textAlign = 'left';
  }

  return canvas.toBuffer('image/png');
}

// ---------- Card de Tellonym ----------

/** Quebra o texto em várias linhas que cabem em maxWidth, com no máximo maxLines. */
function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let cur = '';

  const pushWordBreak = (word) => {
    let w = word;
    while (ctx.measureText(w).width > maxWidth && w.length > 1) {
      let cut = w.length;
      while (cut > 1 && ctx.measureText(w.slice(0, cut)).width > maxWidth) cut--;
      lines.push(w.slice(0, cut));
      w = w.slice(cut);
      if (lines.length >= maxLines) return '';
    }
    return w;
  };

  for (const word of words) {
    const test = cur ? cur + ' ' + word : word;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      if (lines.length >= maxLines) {
        cur = '';
        break;
      }
      cur = pushWordBreak(word);
    }
    if (lines.length >= maxLines) {
      cur = '';
      break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);

  const truncated = lines.length >= maxLines;
  if (truncated) lines[lines.length - 1] = fitText(ctx, lines[lines.length - 1] + '…', maxWidth);
  return lines;
}

/**
 * Card romântico (Tellonym COM destinatário):
 * pergaminho com rosa/vela + mensagem + selo "para @destinatário".
 */
async function renderTellonymCard({
  targetName,
  targetAvatarURL,
  message,
}) {
  const template = await loadCachedImage(TNY_ROMANTIC_PATH);
  const width = template.width;
  const height = template.height;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(template, 0, 0);

  // Área do pergaminho (evita rosa, vela e pétalas).
  const box = { x: 210, y: 210, w: 600, h: 520 };
  const headerH = 92;
  const textBox = { x: box.x + 20, y: box.y + headerH, w: box.w - 40, h: box.h - headerH - 24 };

  // Cabeçalho: PARA + avatar + @nome
  const handle = `@${String(targetName || 'alguém').replace(/^@/, '')}`;
  ctx.fillStyle = 'rgba(120, 40, 50, 0.75)';
  ctx.font = `700 18px ${FONT_UI}`;
  fillRichText(ctx, 'PARA', box.x + 28, box.y + 28, 18, FONT_UI);

  const avSize = 52;
  const avCx = box.x + 28 + avSize / 2;
  const avCy = box.y + 58;
  await drawAvatar(ctx, targetAvatarURL, avCx, avCy, avSize, '#c45c6a');

  ctx.fillStyle = '#3a1c22';
  const nameSize = 28;
  const nameMaxW = box.w - (avCx + avSize / 2 + 18) - 24;
  const nameParts = graphemesOf(handle);
  while (nameParts.length > 2 && measureRichWidth(ctx, nameParts.join(''), nameSize, FONT_UI) > nameMaxW) {
    nameParts.pop();
  }
  const displayName = nameParts.join('') === handle ? handle : `${nameParts.join('')}…`;
  fillRichText(ctx, displayName, avCx + avSize / 2 + 16, avCy + 10, nameSize, FONT_UI);

  // Linha sutil abaixo do cabeçalho
  ctx.strokeStyle = 'rgba(120, 40, 50, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(box.x + 28, box.y + headerH - 8);
  ctx.lineTo(box.x + box.w - 28, box.y + headerH - 8);
  ctx.stroke();

  // Mensagem no pergaminho
  const text = String(message || '').trim() || '…';
  const maxLines = 11;
  let fontSize = 34;
  let lineH = 44;
  let lines = [];

  for (fontSize of [36, 34, 32, 30, 28, 26, 24, 22]) {
    lineH = Math.round(fontSize * 1.32);
    lines = wrapRichLines(ctx, text, textBox.w, maxLines, fontSize, TNY_SCRIPT_FONT);
    if (lines.length * lineH <= textBox.h) break;
  }

  const blockH = lines.length * lineH;
  let y = textBox.y + Math.max(8, (textBox.h - blockH) / 2) + fontSize * 0.85;
  ctx.fillStyle = '#2a181c';
  for (const line of lines) {
    fillRichText(ctx, line, textBox.x, y, fontSize, TNY_SCRIPT_FONT);
    y += lineH;
  }

  return canvas.toBuffer('image/png');
}

/**
 * Card de mural (Tellonym SEM destinatário):
 * template do papel amassado + mensagem + pílula @remetente.
 */
async function renderTellonymOpenCard({ senderName, senderAvatarURL, anonymous, message }) {
  const template = await loadCachedImage(TNY_TEMPLATE_PATH);
  const width = template.width;
  const height = template.height;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(template, 0, 0);

  // Área segura do papel (evita mãos e caneta).
  const box = { x: 140, y: 155, w: 340, h: 270 };
  const text = String(message || '').trim() || '…';
  const maxLines = 10;

  let fontSize = 30;
  let lineH = 38;
  let lines = [];

  for (fontSize of [32, 30, 28, 26, 24, 22, 20]) {
    lineH = Math.round(fontSize * 1.28);
    lines = wrapRichLines(ctx, text, box.w, maxLines, fontSize, TNY_HAND_FONT);
    if (lines.length * lineH <= box.h) break;
  }

  const blockH = lines.length * lineH;
  let y = box.y + Math.max(0, (box.h - blockH) / 2) + fontSize * 0.85;
  ctx.fillStyle = '#1a1510';
  for (const line of lines) {
    fillRichText(ctx, line, box.x, y, fontSize, TNY_HAND_FONT);
    y += lineH;
  }

  // Pílula do remetente (@ + avatar) na base da arte
  await drawSenderPill(ctx, {
    x: width / 2,
    y: height - 86,
    anonymous,
    name: senderName,
    avatarURL: senderAvatarURL,
    ringColor: '#d4a574',
    maxTextW: width - 160,
  });

  return canvas.toBuffer('image/png');
}

module.exports = {
  renderCallCard,
  renderTopCard,
  renderModCard,
  renderRegisterCard,
  renderTellonymCard,
  renderTellonymOpenCard,
};
