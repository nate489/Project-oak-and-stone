'use strict';
// Signed manual updates, with Node's own Ed25519. Green Automations keeps the private key.
//   Once:          node scripts/release.js keygen <where to keep the private key>
//   Every release: node scripts/release.js sign <private key file>
// The installed "Update" script checks a new package against the public key already installed.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILES = ['server.js', 'package.json', 'release-key.pub', 'lib', 'web', 'public', 'scripts', 'installers'];

function manifest(dir) {
  const out = [];
  const walk = (rel) => {
    const abs = path.join(dir, rel);
    if (!fs.existsSync(abs)) return;
    const st = fs.lstatSync(abs);
    if (st.isDirectory()) fs.readdirSync(abs).filter((n) => !n.startsWith('.')).forEach((n) => walk(`${rel}/${n}`));
    else if (st.isFile()) out.push(`${crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex')}  ${rel}`);
    else out.push(`not-a-file  ${rel}`);
  };
  FILES.forEach(walk);
  return out.sort().join('\n') + '\n';
}

function keygen(privateFile, appDir = path.join(__dirname, '..')) {
  if (fs.existsSync(privateFile)) throw new Error('That file already exists. Not overwriting a key.');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(privateFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(path.join(appDir, 'release-key.pub'), publicKey.export({ type: 'spki', format: 'pem' }));
}

function sign(dir, privateFile) {
  if (!fs.existsSync(path.join(dir, 'release-key.pub'))) throw new Error('release-key.pub (the public key) is missing, so this release must not be signed.');
  const list = manifest(dir);
  const signature = crypto.sign(null, Buffer.from(list), fs.readFileSync(privateFile));
  if (!crypto.verify(null, Buffer.from(list), fs.readFileSync(path.join(dir, 'release-key.pub')), signature)) throw new Error('That private key does not match release-key.pub. Nothing was signed.');
  fs.writeFileSync(path.join(dir, 'release.manifest'), list);
  fs.writeFileSync(path.join(dir, 'release.sig'), signature.toString('base64'));
}

function verify(dir, trustedKeyFile) {
  let list;
  let signature;
  try {
    list = fs.readFileSync(path.join(dir, 'release.manifest'), 'utf8');
    signature = Buffer.from(fs.readFileSync(path.join(dir, 'release.sig'), 'utf8'), 'base64');
  } catch { throw new Error('This update is not signed. Get it from Green Automations.'); }
  if (!crypto.verify(null, Buffer.from(list), fs.readFileSync(trustedKeyFile), signature)) throw new Error('The signature on this update is not from Green Automations.');
  if (list !== manifest(dir)) throw new Error('Files in this update were changed after it was signed.');
}

module.exports = { keygen, sign, verify, manifest, FILES };

if (require.main === module) {
  const [command, keyFile] = process.argv.slice(2);
  if (!keyFile || !['keygen', 'sign'].includes(command)) { console.error('Use: node scripts/release.js keygen|sign <private key file>'); process.exit(1); }
  if (command === 'keygen') { keygen(path.resolve(keyFile)); console.log('Key made. Keep the private file safe and out of the repository.'); }
  else { sign(path.join(__dirname, '..'), path.resolve(keyFile)); console.log('Signed. Send the whole app folder.'); }
}
