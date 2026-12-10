'use strict';
const fs = require('fs');
const path = require('path');

/** Small rotating log. Callers pass codes and states only, never note text. */
function createLogger(dataDir, name = 'dashboard.log') {
  const file = path.join(dataDir, 'logs', name);
  return (message) => {
    const line = `${new Date().toISOString()} ${message}\n`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, line);
    } catch { /* a full disk must not stop the dashboard */ }
    if (process.stdout.isTTY) process.stdout.write(line);
  };
}

module.exports = { createLogger };
