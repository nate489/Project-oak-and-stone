'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { validVault } = require('../scripts/demo-vault');

// A local, authenticated setup action. Never stores provider passwords or sends note data.
function connectVault(cfg, requested) {
  if (!cfg.requireKey || cfg.allowSaves) throw new Error('Use the installed, read-only dashboard to connect a vault.');
  // File Explorer's "Copy as path" wraps the path in quotes.
  if (typeof requested === 'string') requested = requested.trim().replace(/^"(.*)"$/, '$1').trim();
  if (typeof requested !== 'string' || requested.length > 2048 || !path.isAbsolute(requested) || requested.includes('\0')) throw new Error('Paste the full local vault folder path.');
  let vault;
  try { vault = fs.realpathSync(requested); } catch { throw new Error('The folder could not be opened. Check OneDrive and the path.'); }
  if (!validVault(vault)) throw new Error('Choose the parent vault folder containing Jobs and Calendar.');
  const dataDir = fs.realpathSync(cfg.dataDir);
  const relative = path.relative(dataDir, vault);
  if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) throw new Error('Choose a company vault outside the dashboard settings folder.');
  const original = fs.readFileSync(cfg.file);
  const raw = JSON.parse(original.toString('utf8').replace(/^\uFEFF/, ''));
  if (!raw || Array.isArray(raw) || typeof raw !== 'object' || raw.vaultPath !== cfg.vaultPath || (raw.demoMode === true) !== !!cfg.demoMode || raw.allowSaves === true) throw new Error('Settings changed. Restart the dashboard before connecting.');
  // Keep exact old settings; do not move or copy any notes.
  const saved = fs.mkdtempSync(path.join(cfg.dataDir, 'previous-settings-'));
  fs.writeFileSync(path.join(saved, 'config.json'), original, { flag: 'wx', mode: 0o600 });
  const staging = fs.mkdtempSync(path.join(cfg.dataDir, '.connect-'));
  try {
    const next = path.join(staging, 'config.json');
    fs.writeFileSync(next, JSON.stringify({ ...raw, vaultPath: vault, demoMode: false, requireKey: true, allowSaves: false, isolatedBackups: true }, null, 2), { flag: 'wx', mode: 0o600, flush: true });
    if (!fs.readFileSync(cfg.file).equals(original)) throw new Error('Settings changed. Restart and try again.');
    fs.renameSync(next, cfg.file);
  } finally { fs.rmSync(staging, { recursive: true, force: true }); }
  return vault;
}
module.exports = { connectVault };
