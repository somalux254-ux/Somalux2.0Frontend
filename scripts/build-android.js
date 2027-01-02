#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const publicKeyPath = path.join(projectRoot, 'android', 'ota-signing-public.pem');
const isWindows = process.platform === 'win32';

if (!fs.existsSync(publicKeyPath)) {
  console.error('OTA signing keys are missing. Run npm run ota:keys before building the Android app.');
  process.exit(1);
}

const env = {
  ...process.env,
  REACT_APP_ANDROID_BUILD: 'true',
  REACT_APP_OTA_PUBLIC_KEY: fs.readFileSync(publicKeyPath, 'utf8').trim(),
};

const run = (command, args) => {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    env,
    shell: isWindows,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status === null) {
    throw new Error(`${path.basename(command)} was terminated${result.signal ? ` by ${result.signal}` : ''}.`);
  }
  if (result.status !== 0) {
    throw new Error(`${path.basename(command)} exited with code ${result.status}.`);
  }
};

try {
  run(process.execPath, ['scripts/android-sdk.js']);
  run(isWindows ? 'npm.cmd' : 'npm', ['run', 'build']);
  run(isWindows ? 'npx.cmd' : 'npx', ['cap', 'sync', 'android']);
  run(process.execPath, ['scripts/sync-android-icons.js']);
  run(process.execPath, ['scripts/release/publish-ota-bundle.js']);
} catch (error) {
  console.error(`Android build preparation failed: ${error.message}`);
  process.exit(1);
}