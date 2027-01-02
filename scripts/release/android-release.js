#!/usr/bin/env node

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..', '..');
const logDirectory = path.join(os.tmpdir(), 'somalux-release');
const publisher = path.join(__dirname, 'publish-somalux-release.js');
const otaPublisher = path.join(__dirname, 'publish-ota-bundle.js');
const signingBuilder = path.join(__dirname, 'build-android-release.js');
const apkPath = path.join(projectRoot, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const sourceCheckOnly = process.argv.includes('--sources-check');
const clearCacheAfterRelease = process.argv.includes('--clear-cache');
const allowedArguments = ['--sources-check', '--clear-cache'];

if (process.argv.slice(2).some(argument => !allowedArguments.includes(argument)) || sourceCheckOnly && clearCacheAfterRelease) {
  console.error('Usage: android-release.js [--sources-check | --clear-cache]');
  process.exit(2);
}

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

const sourceRepositories = [
  {
    name: 'frontend',
    directory: projectRoot,
    remote: 'https://github.com/somalux254-ux/Somalux2.0Frontend.git',
    commitMessage: 'chore(release): publish frontend changes',
  },
  {
    name: 'backend',
    directory: path.join(projectRoot, 'backend'),
    remote: 'https://github.com/somalux254-ux/Somalux2.0Backend.git',
    commitMessage: 'chore(release): publish backend changes',
  },
];

const sourceColorsEnabled = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const sourceColors = {
  aqua: '\u001b[96m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  red: '\u001b[31m',
  white: '\u001b[37m',
  reset: '\u001b[0m',
};

function colorizeSource(color, text) {
  return sourceColorsEnabled ? `${sourceColors[color]}${text}${sourceColors.reset}` : text;
}

function wrapSourceText(value, width) {
  const lines = [];
  let line = '';
  for (const wordValue of String(value).split(/\s+/).filter(Boolean)) {
    let word = wordValue;
    while (word.length > width) {
      if (line) lines.push(line);
      lines.push(word.slice(0, width));
      word = word.slice(width);
      line = '';
    }
    if (!word) continue;
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function reportSource(level, message, indent = 0, events = null) {
  if (events) {
    events.push({ type: 'report', level, message, indent });
    return;
  }
  const markers = { info: '🔄', plain: '', aqua: '', success: '✅', warning: '!', error: '✗' };
  const colorByLevel = { info: 'white', plain: 'white', aqua: 'aqua', success: 'green', warning: 'yellow', error: 'red' };
  const marker = markers[level];
  const prefix = `${' '.repeat(indent)}${marker ? `${marker} ` : ''}`;
  const reportedColumns = Number(process.stdout.columns) || 80;
  const configuredColumns = Number(process.env.COLUMNS) || reportedColumns;
  const columns = Math.min(reportedColumns, configuredColumns);
  const textWidth = Math.max(12, columns - prefix.length);
  const lines = wrapSourceText(message, textWidth);
  const continuation = ' '.repeat(prefix.length);
  const formattedLines = lines.map((line, index) => `${index === 0 ? prefix : continuation}${line}`);
  process.stdout.write(`${formattedLines.map(line => colorizeSource(colorByLevel[level], line)).join('\n')}\n`);
}

function reportSourceHeading(repository, events = null) {
  if (events) {
    events.push({ type: 'heading', repository });
    return;
  }
  const name = `${repository.name[0].toUpperCase()}${repository.name.slice(1).toLowerCase()}`;
  process.stdout.write(`\n${colorizeSource('aqua', `${name} changes`)}\n`);
}

function flushSourceReports(events) {
  for (const event of events) {
    if (event.type === 'heading') reportSourceHeading(event.repository);
    else reportSource(event.level, event.message, event.indent);
  }
}

function runSourceGit(repository, args) {
  const result = spawnSync('git', args, {
    cwd: repository.directory,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    const details = (result.stderr || result.stdout || result.error?.message || '').trim();
    throw new Error(`${repository.name}: git ${args[0]} failed${details ? `: ${details}` : '.'}`);
  }
  return result.stdout || '';
}

function normalizeSourceRemote(value) {
  return value.trim().replace(/\.git$/i, '').replace(/\/$/, '').toLowerCase();
}

function sourceRemoteDestination(value) {
  const httpsRemote = value.trim().replace(/^git@github\.com:/i, 'https://github.com/');
  try {
    const url = new URL(httpsRemote);
    const [account, repository] = url.pathname.replace(/\.git$/i, '').split('/').filter(Boolean);
    if (url.hostname.toLowerCase() === 'github.com' && account && repository) return `${account}/${repository}`;
  } catch {
    return value.trim();
  }
  return value.trim();
}

function listSourcePaths(repository, args) {
  return runSourceGit(repository, args).split('\0').filter(Boolean);
}

function changedSourcePaths(repository) {
  const tracked = listSourcePaths(repository, ['diff', '--name-only', '-z', 'origin/main']);
  const untracked = listSourcePaths(repository, ['ls-files', '--others', '--exclude-standard', '-z']);
  return [...new Set([...tracked, ...untracked])];
}

function isSensitiveSourcePath(filePath) {
  const normalized = filePath.replace(/\\/g, '/');
  const basename = path.posix.basename(normalized).toLowerCase();
  if (basename === '.env' || (basename.startsWith('.env.') && basename !== '.env.example')) return true;
  if (basename === 'keystore.properties' || /^id_(rsa|ed25519)$/.test(basename)) return true;
  return /\.(jks|keystore|p12|pfx|key)$/i.test(basename);
}

function assertNoSourceSecrets(repository, paths) {
  const blocked = paths.filter(isSensitiveSourcePath);
  if (blocked.length) {
    throw new Error(`${repository.name}: refusing to publish sensitive file(s): ${blocked.join(', ')}`);
  }
  for (const filePath of paths) {
    const absolutePath = path.join(repository.directory, filePath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) continue;
    const handle = fs.openSync(absolutePath, 'r');
    const sample = Buffer.alloc(1024 * 1024);
    let bytesRead;
    try {
      bytesRead = fs.readSync(handle, sample, 0, sample.length, 0);
    } finally {
      fs.closeSync(handle);
    }
    if (/-----BEGIN (?:OPENSSH |RSA |EC |DSA )?PRIVATE KEY-----/.test(sample.toString('utf8', 0, bytesRead))) {
      throw new Error(`${repository.name}: refusing to publish a private key in ${filePath}`);
    }
  }
}

function validateBackendJavaScript(repository, paths, events) {
  if (repository.name !== 'backend') return;
  const scripts = paths.filter(filePath => /\.(?:cjs|js|mjs)$/i.test(filePath));
  if (!scripts.length) return;
  reportSource('info', `Checking syntax for ${scripts.length} changed JavaScript file(s)...`, 4, events);
  for (const script of scripts) {
    const absolutePath = path.join(repository.directory, script);
    if (!fs.existsSync(absolutePath)) continue;
    const result = spawnSync(process.execPath, ['--check', absolutePath], {
      cwd: repository.directory,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
    if (result.error || result.status !== 0) {
      const details = (result.stderr || result.stdout || result.error?.message || '').trim();
      throw new Error(`${repository.name}: JavaScript syntax check failed for ${script}${details ? `: ${details}` : '.'}`);
    }
  }
  reportSource('success', `Syntax check passed for ${scripts.length} JavaScript file(s).`, 4, events);
}

function prepareSourceRepository(repository, checkOnly, events) {
  reportSourceHeading(repository, events);
  const root = runSourceGit(repository, ['rev-parse', '--show-toplevel']).trim();
  if (path.resolve(root) !== path.resolve(repository.directory)) {
    throw new Error(`${repository.name}: expected a separate Git repository at ${repository.directory}.`);
  }
  const branch = runSourceGit(repository, ['branch', '--show-current']).trim();
  if (branch !== 'main') throw new Error(`${repository.name}: expected branch main, found ${branch || 'detached HEAD'}.`);
  const remote = runSourceGit(repository, ['remote', 'get-url', 'origin']);
  if (normalizeSourceRemote(remote) !== normalizeSourceRemote(repository.remote)) {
    throw new Error(`${repository.name}: origin does not match the configured GitHub repository.`);
  }
  const destination = sourceRemoteDestination(remote);
  reportSource('plain', 'Connecting to GitHub...', 2, events);
  runSourceGit(repository, ['fetch', 'origin', '+refs/heads/main:refs/remotes/origin/main']);
  reportSource('success', `Connected to ${destination} (${branch}).`, 2, events);
  const [ahead, behind] = runSourceGit(repository, ['rev-list', '--left-right', '--count', 'HEAD...origin/main'])
    .trim()
    .split(/\s+/)
    .map(Number);
  if (behind > 0) {
    throw new Error(`${repository.name}: origin/main has ${behind} commit(s) not present locally; sync it before release.`);
  }

  if (!checkOnly) runSourceGit(repository, ['add', '-A']);
  const paths = changedSourcePaths(repository);
  const diffSummary = runSourceGit(repository, ['diff', '--shortstat', 'origin/main']).trim();
  if (diffSummary) reportSource('plain', diffSummary, 2, events);
  else if (paths.length) reportSource('plain', `Found ${paths.length} changed file(s).`, 2, events);
  else reportSource('info', 'No file changes found.', 2, events);

  assertNoSourceSecrets(repository, paths);
  reportSource('success', 'Sensitive-file check passed.', 2, events);
  validateBackendJavaScript(repository, paths, events);

  const stagedPaths = checkOnly ? [] : listSourcePaths(repository, ['diff', '--cached', '--name-only', '-z']);
  if (stagedPaths.length && !checkOnly) {
    runSourceGit(repository, ['var', 'GIT_AUTHOR_IDENT']);
    runSourceGit(repository, ['var', 'GIT_COMMITTER_IDENT']);
    reportSource('plain', `${stagedPaths.length} file(s) staged to commit.`, 2, events);
  }
  return { ...repository, ahead, stagedPaths, destination, events };
}

function publishSourceChanges(checkOnly = false) {
  const prepared = [];
  for (const repository of sourceRepositories) {
    const events = [];
    try {
      prepared.push(prepareSourceRepository(repository, checkOnly, events));
    } catch (error) {
      for (const completed of prepared) flushSourceReports(completed.events);
      flushSourceReports(events);
      throw error;
    }
  }

  if (checkOnly) {
    for (const repository of prepared) flushSourceReports(repository.events);
    reportSource('success', 'Source check complete. Nothing was staged, committed, or pushed.');
    return;
  }

  for (const repository of prepared) {
    flushSourceReports(repository.events);
    if (!repository.stagedPaths.length) {
      if (!repository.ahead) {
        reportSource('success', 'Nothing to commit or push.', 2);
        continue;
      }
    } else {
      reportSource('info', `Committing ${repository.name} changes...`, 2);
      runSourceGit(repository, ['commit', '-m', repository.commitMessage]);
      const commit = runSourceGit(repository, ['rev-parse', '--short', 'HEAD']).trim();
      reportSource('success', `${repository.name} commit successful (${commit}).`, 2);
      repository.ahead += 1;
    }

    if (!repository.ahead) continue;
    reportSource('info', `Pushing ${repository.ahead} commit(s) to main...`, 2);
    runSourceGit(repository, ['push', 'origin', 'main']);
    const repositoryName = `${repository.name[0].toUpperCase()}${repository.name.slice(1).toLowerCase()}`;
    reportSource('aqua', `${repositoryName} Pushed`, 2);
  }
  reportSource('aqua', 'Frontend and backend source publishing complete.');
}

function clearFrontendCache() {
  const cachePath = path.join(projectRoot, 'node_modules', '.cache');
  if (fs.existsSync(cachePath)) {
    fs.rmSync(cachePath, { recursive: true, force: true });
    console.log(`${paint(c.green, 'Cleared frontend')} cache at node_modules/.cache`);
  } else {
    console.log(`${paint(c.green, 'Frontend')} cache is already clear`);
  }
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

function main() {
  if (sourceCheckOnly) {
    try {
      publishSourceChanges(true);
    } catch (error) {
      console.error(`\n${paint(c.red, `ERROR: ${error.message}`)}`);
      process.exitCode = 1;
    }
    return;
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
  publishSourceChanges();

  console.log(`\n${paint(c.green, 'Syncing the Capacitor Android project...')}`);
  runLogged(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['cap', 'sync', 'android'], 'capacitor-sync', { env: buildEnv });
  runLogged(process.execPath, ['scripts/sync-android-icons.js'], 'android-icons-sync', { env: buildEnv });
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
  if (clearCacheAfterRelease) clearFrontendCache();
} catch (error) {
  console.error(`\n${paint(c.red, `ERROR: ${error.message}`)}`);
  process.exitCode = 1;
}
}

main();
