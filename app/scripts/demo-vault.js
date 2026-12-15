'use strict';
// Builds a synthetic Oak & Stone vault. Every name, number and address here is made up.
const fs = require('fs');
const path = require('path');

function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function makeSampleVault(root, { today = new Date().toISOString().slice(0, 10), extraJobs = 0, logsPerJob = 0 } = {}) {
  const put = (rel, text) => {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  };
  const d = (n) => addDays(today, n);

  const sheet = (stage, job, status, extra = '') => put(`Jobs/${stage}/${job}/${job}.md`, `---
type: job
job: "${job}"
status: ${status}
address: "100 Sample Road, Testville, AR"
client: "Sample Client (${job})"
start_date: ${d(-60)}
target_completion: ${d(90)}
budget: 125000
${extra}---
# ${job}
## Job Facts
- Two-story home with covered porch
## Key Contacts
- Mike Example (framer) 479-555-0100
## Key Dates
- ${d(14)} cabinets due
## Change Log
- ${d(-60)} – Job sheet created. (Dad)
`);

  const log = (stage, job, date, time, type, title, author, actions, extra = '') =>
    put(`Jobs/${stage}/${job}/Logs/${date} ${time} - ${type[0].toUpperCase() + type.slice(1)} - ${title}.md`, `---
type: log
log_type: ${type}
job: "${job}"
date: ${date}
author: ${author}
people: ["Mike Example (framer)", "Owner"]
summary: "${title}: sample summary of what was discussed."
---
# ${type[0].toUpperCase() + type.slice(1)} – ${title}
## Summary
Short plain-language summary about ${title.toLowerCase()}.
## Details
- Key point one for ${job}
## Decisions
- Use the 30 year shingle
## Action Items
${actions.join('\n')}
## Source
${extra || 'Typed'}
`);

  sheet('Active', 'Maple Ridge', 'active');
  sheet('Active', 'Cedar Court', 'active');
  sheet('Pre-Construction', 'Birch Lane', 'pre-construction');
  sheet('Finished', 'Elm Street', 'finished');

  log('Active', 'Maple Ridge', d(-2), '0900', 'meeting', 'Framing walkthrough', 'Dad', [
    `- [ ] Order roof trusses [owner:: Dad] [due:: ${d(-1)}] [job:: Maple Ridge]`,
    `- [ ] Call Mike about window rough-in [kind:: call] [contact:: Mike Example (framer)] [phone:: 479-555-0100] [owner:: Zack] [due:: ${d(1)}] [job:: Maple Ridge]`,
    `- [x] Drop off permit copy [owner:: Zack] [due:: ${d(-3)}] [job:: Maple Ridge]`,
    `- [ ] Pick porch stain colour [owner:: Amos] [job:: Maple Ridge]`,
  ]);
  log('Active', 'Cedar Court', d(-5), '1400', 'call', 'Plumber schedule', 'Zack', [
    `- [ ] Confirm rough-in date [owner:: Zack] [due:: ${d(0)}] [job:: Cedar Court]`,
    `- [ ] Order water heater [owner:: Amos] [due:: ${d(20)}] [job:: Cedar Court]`,
  ]);
  log('Active', 'Cedar Court', d(-9), '1100', 'document', 'Foundation plan', 'Zack', [],
    'Foundation plan.pdf, saved in OneDrive (Oak & Stone Construction/Active Jobs/Cedar Court)');
  log('Pre-Construction', 'Birch Lane', d(-1), '1000', 'meeting', 'Design review', 'Zack', [
    `- [ ] Send revised estimate [owner:: Zack] [due:: ${d(7)}] [job:: Birch Lane]`,
  ]);
  log('Finished', 'Elm Street', d(-40), '1000', 'thoughts', 'Punch list wrap up', 'Dad', [
    `- [ ] Old item that must not appear on My Desk [owner:: Dad] [due:: ${d(-30)}] [job:: Elm Street]`,
  ]);

  const event = (date, job, title, author, times) => put(`Calendar/${date} ${job} - ${title}.md`, `---
title: "${job} – ${title}"
allDay: ${times ? 'false' : 'true'}
date: ${date}
${times ? `startTime: "${times[0]}"\nendTime: "${times[1]}"\n` : ''}type: single
job: "${job}"
author: ${author}
---
Details for ${title.toLowerCase()}.
`);
  event(d(0), 'Maple Ridge', 'Framing inspection', 'Dad', ['09:00', '10:00']);
  event(d(2), 'Cedar Court', 'Lumber delivery', 'Zack', null);
  event(d(6), 'Birch Lane', 'Client meeting', 'Zack', ['13:00', '14:00']);

  const email = (stage, job, name, status, to = 'sarah@example.com') => put(`Jobs/${stage}/${job}/Outreach/${d(-1)} - Email - ${name}.md`, `---
type: outreach
channel: email
job: "${job}"
to_name: "${name}"
to_email: "${to}"
subject: "Window delivery date"
status: ${status}
created: ${d(-1)}
author: Dad
---
Status: \`INPUT[inlineSelect(option(pending), option(approved), option(sent), option(denied)):status]\`
## Draft
Hi ${name.split(' ')[0]},

Can you confirm the window delivery date?

Thanks,
Amos
Oak & Stone Construction
`);
  email('Active', 'Maple Ridge', 'Sarah Sample', 'pending');
  email('Active', 'Cedar Court', 'Tom Test', 'denied', '');

  put('Company/Claude Instructions.md', '---\ntype: system\ntitle: Claude Instructions\n---\n# Claude Instructions\nSample rulebook.\n');
  put('00 Dashboard/Dashboard.md', '---\ntype: dashboard\n---\n# Oak & Stone Dashboard\n');
  put('Templates/Log Note.md', '---\ntype: log\n---\n- [ ] template box that must never be listed\n');

  return root;
}

function validVault(dir) {
  return typeof dir === 'string' && path.isAbsolute(dir) && ['Jobs', 'Calendar'].every((name) => {
    try { return fs.statSync(path.join(dir, name)).isDirectory(); } catch { return false; }
  });
}

// A new private local folder each time. Never write into a selected customer vault.
function createDemoVault(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const root = fs.mkdtempSync(path.join(dataDir, 'demo-vault-'));
  try {
    makeSampleVault(root);
    if (!validVault(root)) throw new Error('Sample vault is incomplete.');
    return root;
  } catch (err) {
    fs.rmSync(root, { recursive: true, force: true });
    throw err;
  }
}

async function selectSettings(dataDir, { ask, pick, say = console.log }) {
  const mode = await ask('Choose setup: 1 = existing company vault, 2 = demo with sample data: ');
  if (!['1', '2'].includes(mode)) throw new Error('No setup selected. Run Install again and type 1 or 2.');
  const employee = { 1: 'Amos', 2: 'Zack' }[await ask('Who uses this computer? Type 1 for Amos, 2 for Zack: ')];
  if (!employee) throw new Error('Please run Install again and type 1 or 2.');
  const demoMode = mode === '2';
  let vaultPath;
  if (demoMode) {
    vaultPath = createDemoVault(dataDir);
    say('Demo vault created locally. No Obsidian or OneDrive required.');
  } else {
    vaultPath = pick('Choose the folder 1. Oak & Stone Vault');
    if (!validVault(vaultPath)) throw new Error('That folder does not look like the vault. Choose the parent folder containing Jobs and Calendar, or choose demo setup.');
  }
  return { vaultPath, employee, demoMode };
}

module.exports = { validVault, createDemoVault, selectSettings };
