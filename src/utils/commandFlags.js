'use strict';

const TRUE_VALUES = new Set(['1', 'true', 'on', 'yes', 'sim', 'ativado', 'enabled']);
const FALSE_VALUES = new Set(['0', 'false', 'off', 'no', 'nao', 'não', 'desativado', 'disabled']);
const ALL_VALUES = new Set(['*', 'all', 'todos', 'tudo']);
const NONE_VALUES = new Set(['none', 'nenhum', 'nenhuma']);

function normalizeCommandName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ');
}

function parseCommandList(value) {
  return new Set(
    String(value || '')
      .split(/[,;\n]/)
      .map(normalizeCommandName)
      .filter(Boolean),
  );
}

function parseBoolean(value) {
  const normalized = normalizeCommandName(value);
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  return null;
}

function envKeyForCommand(commandName) {
  const suffix = normalizeCommandName(commandName)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `COMMAND_${suffix}_ENABLED`;
}

function buildCommandPolicy(env = process.env) {
  const enabled = parseCommandList(env.COMMANDS_ENABLED);
  const disabled = parseCommandList(env.COMMANDS_DISABLED);
  const allowAll = enabled.size === 0 || [...enabled].some((item) => ALL_VALUES.has(item));
  const disableAll = [...disabled].some((item) => ALL_VALUES.has(item));
  return { env, enabled, disabled, allowAll, disableAll };
}

function commandNames(command) {
  return [command?.name, ...(command?.aliases || [])]
    .map(normalizeCommandName)
    .filter(Boolean);
}

function evaluateCommand(command, policy) {
  const names = commandNames(command);
  const canonical = names[0] || '';
  const envKey = envKeyForCommand(canonical);
  const override = parseBoolean(policy.env[envKey]);

  if (override !== null) {
    return {
      enabled: override,
      source: 'individual',
      envKey,
      canonical,
    };
  }

  if (policy.disableAll || names.some((name) => policy.disabled.has(name))) {
    return { enabled: false, source: 'disabled_list', envKey, canonical };
  }

  if (policy.allowAll) {
    return { enabled: true, source: 'all', envKey, canonical };
  }

  const enabled = names.some((name) => policy.enabled.has(name));
  return {
    enabled,
    source: enabled ? 'enabled_list' : 'not_allowlisted',
    envKey,
    canonical,
  };
}

function unknownConfiguredNames(commands, policy) {
  const known = new Set(commands.flatMap(commandNames));
  return [...new Set([...policy.enabled, ...policy.disabled])]
    .filter((name) => !ALL_VALUES.has(name) && !NONE_VALUES.has(name) && !known.has(name));
}

module.exports = {
  normalizeCommandName,
  parseCommandList,
  parseBoolean,
  envKeyForCommand,
  buildCommandPolicy,
  evaluateCommand,
  unknownConfiguredNames,
};
