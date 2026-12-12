#!/usr/bin/env node

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..', '..');
const logDirectory = path.join(os.tmpdir(), 'somalux-release');
const publisher = path.join(__dirname, 'publish-somalux-release.js');
const otaPublisher = path.join(__dirname, 'publish-ota-bundle.js');
const sourcePublisher = path.join(__dirname, 'publish-source-changes.js');
const signingBuilder = path.join(__dirname, 'build-android-release.js');
const apkPath = path.join(projectRoot, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');

fs.mkdirSync(logDirectory, { recursive: true });

const useColors = process.stdout.isTTY && !process.env.NO_COLOR;
const c = {
  reset: '\u001b[0m',
  green: '\u001b[32m',
  cyan: '\u001b[36m',
  yellow: '\u001b[33m',
  red: '\u001b[31m',
};
const paint = (code, text) => useColors ? `${code}${text}${c.reset}` : text;

function readTail(filePath, lines = 80) {
  try {
    return fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean).slice(-lines).join('\n');
  } catch {
    return '';
  }
}

function runLogged(command, args, name, options = {}) {
  const stdoutPath = path.join(logDirectory, `${name}.stdout.log`);
  const stderrPath = path.join(logDirectory, `${name}.stderr.log`);
  fs.writeFileSync(stdoutPath, '');
  fs.writeFileSync(stderrPath, '');

  const result = spawnSync(command, args, {
    cwd: options.cwd || projectRoot,
    env: options.env || process.env,
    encoding: 'utf8',
    stdio: 'pipe',
    maxBuffer: 20 * 1024 * 1024,
  });

  fs.writeFileSync(stdoutPath, result.stdout || '');
  fs.writeFileSync(stderrPath, result.stderr || '');

  if (result.error || result.status !== 0) {
    const stdout = readTail(stdoutPath);
    const stderr = readTail(stderrPath);
    if (stdout) process.stdout.write(paint(c.red, stdout) + '\n');
    if (stderr) process.stderr.write(paint(c.red, stderr) + '\n');
    throw new Error(`${name} failed with exit code ${result.status ?? 'unknown'}. Full logs: ${logDirectory}`);
  }

  return { stdout: result.stdout || '', stderr: result.stderr || '', stdoutPath };
}

function runInTerminal(command, args, name, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || projectRoot,
    env: options.env || process.env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${name} failed with exit code ${result.status ?? 'unknown'}.`);
}

function isJava21OrNewer(home) {
  if (!home) return false;
  const java = path.join(home, 'bin', 'java');
  const javac = path.join(home, 'bin', 'javac');
  if (!fs.existsSync(java) || !fs.existsSync(javac)) return false;

  const result = spawnSync(java, ['-version'], { encoding: 'utf8' });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  const match = output.match(/(?:version\s+)?"?(\d+)/);
  return Boolean(match && Number(match[1]) >= 21);
}

function configureLinuxJava() {
  if (process.platform === 'win32' || process.env.JAVA_HOME && isJava21OrNewer(process.env.JAVA_HOME)) return;

  const roots = ['/usr/lib/jvm', '/opt/android-studio/jbr', '/snap/android-studio/current/jbr', path.join(os.homedir(), '.local', 'share', 'jdks')];
  const candidates = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    if (fs.statSync(root).isDirectory()) {
      if (root === '/usr/lib/jvm' || root.endsWith('/jdks')) {
        for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
          if (entry.isDirectory()) candidates.push(path.join(root, entry.name));
        }
      } else {
        candidates.push(root);
      }
    }
  }

  const javaHome = candidates.find(isJava21OrNewer);
  if (!javaHome) {
    throw new Error('Java 21 or newer is required for the Android release build. Install a JDK or set JAVA_HOME.');
  }
  process.env.JAVA_HOME = javaHome;
  process.env.PATH = `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`;
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  if (totalSeconds >= 60) {
    return `${Math.floor(totalSeconds / 60)}m ${totalSeconds % 60}s`;
  }
  return `${totalSeconds}s`;
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let size = bytes / 1024;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size.toFixed(2)} ${units[unitIndex]}`;
}

try {
  configureLinuxJava();

  runLogged(process.execPath, [publisher, '--check'], 'github-check', { env: process.env });
  runLogged(process.execPath, [signingBuilder, '--check'], 'signing-check', { env: process.env });

  const buildEnv = { ...process.env };
  buildEnv.REACT_APP_ANDROID_BUILD = 'true';
  const otaPublicKeyPath = path.join(projectRoot, 'android', 'ota-signing-public.pem');
  if (!fs.existsSync(otaPublicKeyPath)) {
    throw new Error('OTA signing keys are missing. Run npm run ota:keys before building the migration APK.');
  }
  buildEnv.REACT_APP_OTA_PUBLIC_KEY = fs.readFileSync(otaPublicKeyPath, 'utf8').trim();
  delete buildEnv.CAPACITOR_DEV_SERVER_URL;
  delete buildEnv.CAPACITOR_LIVE_RELOAD;
  delete buildEnv.CAPACITOR_LIVE_RELOAD_URL;

  console.log(`\n${paint(c.cyan, 'Creating an Optimized Production Build...')}`);
  const frontend = runLogged(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], 'frontend-build', { env: buildEnv });

  const frontendLines = frontend.stdout.split(/\r?\n/);
  const compileFailure = [...frontendLines].reverse().find((line) => /^(Failed to compile\.?|Treating warnings as errors because process\.env\.CI = true\.)$/.test(line.trim()));
  if (compileFailure) {
    frontendLines.filter((line) => line.trim()).forEach((line) => process.stderr.write(paint(c.red, line) + '\n'));
    throw new Error(`Optimized frontend build did not compile cleanly. Full logs: ${logDirectory}`);
  }

  const warningIndex = frontendLines.findIndex((line) => /^Compiled with warnings\.?$/.test(line.trim()));
  if (warningIndex >= 0) {
    console.log(paint(c.yellow, 'Compiled with warnings.'));
    for (const line of frontendLines.slice(warningIndex + 1)) {
      if (/^File sizes after gzip:/.test(line.trim())) break;
      if (line.trim()) process.stdout.write(paint(c.yellow, line) + '\n');
    }
  } else if (frontendLines.some((line) => /^Compiled successfully!?$/.test(line.trim()))) {
    console.log('Compiled successfully.');
  }

  console.log(`\n${paint(c.green, 'Checking and publishing frontend/backend source changes...')}`);
  runInTerminal(process.execPath, [sourcePublisher], 'source-publish', { env: process.env });

  console.log(`\n${paint(c.green, 'Syncing the Capacitor Android project...')}`);
  runLogged(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['cap', 'sync', 'android'], 'capacitor-sync', { env: buildEnv });
  console.log('Capacitor sync successful.');

  console.log(`\n${paint(c.green, 'Publishing the OTA web bundle...')}`);
  runLogged(process.execPath, [otaPublisher], 'ota-publish', { env: buildEnv });
  console.log('OTA bundle published successfully.');

  console.log(`\n${paint(c.green, 'Building the signed Android release APK...')}`);
  const buildStartedAt = Date.now();
  runLogged(process.execPath, [signingBuilder], 'android-release', { env: buildEnv });
  if (!fs.existsSync(apkPath) || !fs.statSync(apkPath).isFile()) {
    throw new Error(`Signed release APK was not generated at ${apkPath}.`);
  }

  console.log(`\n${paint(c.green, `BUILD SUCCESSFUL in ${formatDuration(Date.now() - buildStartedAt)}`)}`);
  const apkSize = fs.statSync(apkPath).size;
  console.log(`Release APK built successfully: ${apkPath}`);
  console.log(`Release APK size: ${formatFileSize(apkSize)} (${apkSize.toLocaleString()} bytes)`);

  console.log();
  const publisherResult = spawnSync(process.execPath, [publisher, apkPath], {
    cwd: projectRoot,
    env: process.env,
    stdio: 'inherit',
  });
  if (publisherResult.error) throw publisherResult.error;
  if (publisherResult.status !== 0) {
    throw new Error(`Release APK installation or GitHub publishing failed with exit code ${publisherResult.status}.`);
  }

  console.log(`\n${paint(c.green, 'Release process completed successfully.')}`);
} catch (error) {
  console.error(`\n${paint(c.red, `ERROR: ${error.message}`)}`);
  process.exitCode = 1;
}
