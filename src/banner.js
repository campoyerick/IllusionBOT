'use strict';

const config = require('./config');

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const CYAN = '\x1b[36m';
const BLUE = '\x1b[34m';
const WHITE = '\x1b[37m';
const GRAY = '\x1b[90m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';

const BOX_WIDTH = 62;

function center(text, width) {
  const visible = text.replace(/\x1b\[\d+m/g, '');
  const pad = Math.max(0, width - visible.length);
  const left = Math.floor(pad / 2);
  const right = pad - left;
  return ' '.repeat(left) + text + ' '.repeat(right);
}

function padRight(text, width) {
  const visible = text.replace(/\x1b\[\d+m/g, '');
  const trimmed = text.slice(0, text.length - Math.max(0, visible.length - width));
  const visibleAfter = trimmed.replace(/\x1b\[\d+m/g, '');
  return trimmed + ' '.repeat(Math.max(0, width - visibleAfter.length));
}

function line(text = '') {
  const inner = padRight(text, BOX_WIDTH - 2);
  return `${BLUE}║${RESET}${inner}${BLUE}║${RESET}`;
}

function brandLine(text) {
  return line(center(text, BOX_WIDTH - 2));
}

function infoLine(label, value, statusColor = WHITE) {
  const labelPart = `${DIM}${label}:${RESET}`;
  const valuePart = `${statusColor}${value}${RESET}`;
  const text = `${labelPart} ${valuePart}`;
  return line(`  ${text}`);
}

function divider() {
  return `${BLUE}╠${'═'.repeat(BOX_WIDTH - 2)}╣${RESET}`;
}

function frame() {
  return `${BLUE}╔${'═'.repeat(BOX_WIDTH - 2)}╗${RESET}`;
}

function bottom() {
  return `${BLUE}╚${'═'.repeat(BOX_WIDTH - 2)}╝${RESET}`;
}

const ASCII_ART = [
  frame(),
  brandLine(`${BOLD}ILLUSION COMMUNITY${RESET}`),
  brandLine('Discord Bot'),
  divider(),
  infoLine('Nome', config.brand.name),
  infoLine('Prefixo', config.prefix),
  infoLine('Versão', process.env.npm_package_version || '1.0.0'),
  divider(),
  infoLine('Status', 'Inicializando...', CYAN),
  infoLine('Node.js', process.version),
  bottom(),
].join('\n');

function show() {
  console.log(ASCII_ART);
}

function showReady(stats = {}) {
  const {
    tag = 'desconhecido',
    commandCount = 0,
    activeCommands = [],
    inactiveCommands = [],
    restoredSessions = 0,
    inviteCount = 0,
    rescheduledMutes = 0,
  } = stats;

  const lines = [
    '',
    `${GREEN}✓${RESET} ${BOLD}${config.brand.name}${RESET} online como ${CYAN}${tag}${RESET}`,
    `${GRAY}  Prefixo:${RESET} "${config.prefix}" ${GRAY}|${RESET} Comandos carregados: ${commandCount}`,
  ];

  if (activeCommands.length) {
    lines.push(`${GRAY}  Ativos:${RESET} ${activeCommands.join(', ')}`);
  }
  if (inactiveCommands.length) {
    lines.push(`${GRAY}  Desativados:${RESET} ${inactiveCommands.join(', ')}`);
  }
  if (restoredSessions) {
    lines.push(`${GRAY}  Sessões de voz restauradas:${RESET} ${restoredSessions}`);
  }
  if (inviteCount) {
    lines.push(`${GRAY}  Convites monitorados:${RESET} ${inviteCount}`);
  }
  if (rescheduledMutes) {
    lines.push(`${GRAY}  Mutes temporários reagendados:${RESET} ${rescheduledMutes}`);
  }

  lines.push('');
  console.log(lines.join('\n'));
}

function showWarning(message) {
  console.log(`${YELLOW}⚠ ${message}${RESET}`);
}

function showError(message) {
  console.log(`${'❌'} ${message}${RESET}`);
}

module.exports = { show, showReady, showWarning, showError };
