#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { generateKeyPairSync } = require('crypto');

const projectRoot = path.resolve(__dirname, '..', '..');
const keyDirectory = path.join(projectRoot, 'android');
const privateKeyPath = path.join(keyDirectory, 'ota-signing-private.pem');
const publicKeyPath = path.join(keyDirectory, 'ota-signing-public.pem');

if (fs.existsSync(privateKeyPath) || fs.existsSync(publicKeyPath)) {
  console.error('OTA signing keys already exist. Refusing to overwrite them.');
  process.exit(1);
}

fs.mkdirSync(keyDirectory, { recursive: true });
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

fs.writeFileSync(privateKeyPath, privateKey, { mode: 0o600, flag: 'wx' });
fs.writeFileSync(publicKeyPath, publicKey, { mode: 0o644, flag: 'wx' });
console.log(`Created OTA signing keys in ${keyDirectory}. Keep ota-signing-private.pem private and backed up.`);