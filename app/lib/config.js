'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

function defaultDataDir() {
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'OakStoneDashboard');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'OakStoneDashboard');
  return path.join(os.homedir(), '.oak-stone-dashboard');
}

const DEFAULTS = {
  vaultPath: '', port: 3210, requireKey: true, supportEmail: 'nate@greenautomationsar.com', employee: '', allowSaves: false, quietSeconds: 15, timeZone: 'America/Chicago', openAtSignIn: true,
  employees: [{ name: 'Amos', email: '' }, { name: 'Zack', email: '' }], nameAliases: { Dad: 'Amos' }, computerNames: [],
};

/** Never throws: a bad value is replaced by the safe default and listed in `problems`. */
function loadConfig(file = process.env.OAKSTONE_CONFIG || path.join(defaultDataDir(), 'config.json'), { allowAnyPort = false } = {}) {
  const problems = [];
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object');
  } catch (err) {
    problems.push(err.code === 'ENOENT' ? 'There is no settings file yet. Run the installer.' : 'The settings file is not valid. In Windows paths every backslash must be written twice.');
    raw = {};
  }
  const cfg = { ...DEFAULTS, file, dataDir: path.dirname(path.resolve(file)), problems };

  if (typeof raw.vaultPath === 'string' && path.isAbsolute(raw.vaultPath)) cfg.vaultPath = path.normalize(raw.vaultPath);
  else problems.push('"vaultPath" must be the full path to the vault folder.');
  if (raw.port !== undefined) {
    if (Number.isInteger(raw.port) && raw.port <= 65535 && (raw.port >= 1024 || (allowAnyPort && raw.port === 0))) cfg.port = raw.port;
    else problems.push('"port" must be a number from 1024 to 65535.');
  }
  if (typeof raw.supportEmail === 'string' && /^[^\s@<>]+@[^\s@<>]+$/.test(raw.supportEmail)) cfg.supportEmail = raw.supportEmail;
  if (raw.requireKey === false) cfg.requireKey = false; // development only
  if (raw.allowSaves !== undefined) {
    if (typeof raw.allowSaves === 'boolean') cfg.allowSaves = raw.allowSaves;
    else problems.push('"allowSaves" must be true or false. Saving is off.');
  }
  cfg.demoMode = raw.demoMode === true;
  if (cfg.demoMode) {
    cfg.allowSaves = false;
    cfg.requireKey = true;
  }
  cfg.backupDataDir = cfg.demoMode ? path.join(cfg.dataDir, 'demo-backups') : raw.isolatedBackups === true && cfg.vaultPath ? path.join(cfg.dataDir, 'vault-backups', crypto.createHash('sha256').update(cfg.vaultPath).digest('hex')) : cfg.dataDir;
  if (raw.openAtSignIn !== undefined) {
    if (typeof raw.openAtSignIn === 'boolean') cfg.openAtSignIn = raw.openAtSignIn;
    else problems.push('"openAtSignIn" must be true or false. It stays on.');
  }
  if (Number.isFinite(raw.quietSeconds) && raw.quietSeconds >= 0 && raw.quietSeconds <= 600) cfg.quietSeconds = raw.quietSeconds;
  if (raw.timeZone !== undefined) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: raw.timeZone }); cfg.timeZone = raw.timeZone; } catch { problems.push('"timeZone" is not a real time zone.'); }
  }
  if (Array.isArray(raw.employees)) {
    const list = raw.employees.filter((e) => e && typeof e.name === 'string' && e.name.trim()).map((e) => ({ name: e.name.trim(), email: typeof e.email === 'string' ? e.email.trim() : '' }));
    if (list.length) cfg.employees = list;
  }
  if (raw.nameAliases && typeof raw.nameAliases === 'object') cfg.nameAliases = Object.fromEntries(Object.entries(raw.nameAliases).filter(([, v]) => typeof v === 'string'));
  if (Array.isArray(raw.computerNames)) cfg.computerNames = raw.computerNames.filter((n) => typeof n === 'string');
  if (typeof raw.employee === 'string') cfg.employee = raw.employee.trim();
  if (cfg.employee && !cfg.employees.some((e) => e.name === cfg.employee)) problems.push('"employee" is not one of the listed employees.');
  return cfg;
}

module.exports = { loadConfig, defaultDataDir, DEFAULTS };
