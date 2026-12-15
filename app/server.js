'use strict';
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('./lib/config');
const { createApp } = require('./lib/server');
const { createLogger } = require('./lib/log');

const cfg = loadConfig(process.argv[2]);
const log = createLogger(cfg.dataDir);
const restart = process.send ? () => setTimeout(() => app.close().then(() => process.exit(0)), 500) : null;
const app = createApp(cfg, { log, restart });

app.server.on('error', (err) => {
  log(err.code === 'EADDRINUSE' ? `port ${cfg.port} is already in use` : `server error ${err.code}`);
  process.exit(err.code === 'EADDRINUSE' ? 3 : 1);
});
app.server.listen(cfg.port, app.host, () => {
  log(`started ${app.version} on http://${app.host}:${cfg.port}`);
  app.clearStale().catch(() => log('could not clear old temporary files'));
});
// The watchdog asks whether this process is still responding.
process.on('message', (m) => { if (m === 'ping') process.send('pong', () => {}); });
// Started by the supervisor: if it disappears, stop too, so an old version is never left running.
if (process.send) process.on('disconnect', () => process.exit(0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.close().then(() => process.exit(0)));
process.on('uncaughtException', (err) => { log(`crash ${err.code || err.name}`); process.exit(1); });
process.on('unhandledRejection', (err) => { log(`crash ${(err && (err.code || err.name)) || 'rejection'}`); process.exit(1); });
