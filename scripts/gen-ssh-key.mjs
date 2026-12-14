#!/usr/bin/env node
/**
 * OpenSSH ed25519 key generator (works in sandboxes without a /etc/passwd entry
 * where `ssh-keygen` aborts with "No user exists for uid N").
 *
 * Usage: node scripts/gen-ssh-key.mjs --out ~/.ssh/<store>_vps_ed25519 [--comment <text>]
 *
 * Writes the private key in unencrypted OpenSSH "openssh-key-v1" format and the
 * matching `.pub`, both with 0600 / 0644 permissions. Verify with:
 *   ssh-keygen -y -f <key>   # must print the .pub contents
 */
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const get = (flag, fallback = '') => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const outArg = get('--out');
if (!outArg) {
  console.error('Usage: node scripts/gen-ssh-key.mjs --out <path> [--comment <text>]');
  process.exit(1);
}
const outPath = resolve(outArg.replace(/^~(?=$|\/)/, homedir()));
const comment = get('--comment', 'opencode-generated');

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const privDer = privateKey.export({ type: 'pkcs8', format: 'der' });
const pubDer = publicKey.export({ type: 'spki', format: 'der' });

// Ed25519 raw key: last 32 bytes of the DER payload for both SPKI and PKCS8.
const pubRaw = pubDer.subarray(pubDer.length - 32);
const privRaw = privDer.subarray(privDer.length - 32);

const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
};
const str = (s) => {
  const b = Buffer.isBuffer(s) ? s : Buffer.from(s, 'utf8');
  return Buffer.concat([u32(b.length), b]);
};

const KEY_TYPE = 'ssh-ed25519';
const publicBlob = Buffer.concat([str(KEY_TYPE), str(pubRaw)]);

// openssh-key-v1, unencrypted
const checkInt = randomBytes(4);
const privateSection = Buffer.concat([
  checkInt,
  checkInt,
  str(KEY_TYPE),
  str(pubRaw),
  str(Buffer.concat([privRaw, pubRaw])),
  str(comment),
  Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]), // block padding (none-cipher: 8-byte alignment)
]);

const magic = Buffer.from('openssh-key-v1\0', 'binary');
const privFile = Buffer.concat([
  magic,
  str('none'), // ciphername
  str('none'), // kdfname
  str(Buffer.alloc(0)), // kdfoptions
  u32(1), // number of keys
  str(publicBlob),
  str(privateSection),
]).toString('base64');

const lines = privFile.match(/.{1,70}/g) ?? [];
const pem = `-----BEGIN OPENSSH PRIVATE KEY-----\n${lines.join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n`;
const pubLine = `${KEY_TYPE} ${publicBlob.toString('base64')} ${comment}\n`;

writeFileSync(outPath, pem, { mode: 0o600 });
chmodSync(outPath, 0o600);
writeFileSync(`${outPath}.pub`, pubLine, { mode: 0o644 });

console.log(`private: ${outPath}`);
console.log(`public : ${outPath}.pub`);
console.log(pubLine.trim());
