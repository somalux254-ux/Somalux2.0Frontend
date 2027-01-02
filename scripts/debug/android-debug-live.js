#!/usr/bin/env node

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { ensureAndroidSdkConfig } = require('../android-sdk');

const projectRoot = path.resolve(__dirname, '..', '..');
const androidRoot = path.join(projectRoot, 'android');
ensureAndroidSdkConfig(androidRoot, process.env);
const appId = 'com.somalux.app';
const frontendPort = Number(process.env.PORT || 3000);
const backendPort = Number(process.env.BACKEND_PORT || 5000);
const frontendUrl = `http://127.0.0.1:${frontendPort}`;
const backendHealthPath = '/';
const apkPath = path.join(androidRoot, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const logDirectory = path.join(os.tmpdir(), 'somalux-debug-live');
const backendStdoutPath = path.join(logDirectory, 'backend.stdout.log');
const backendStderrPath = path.join(logDirectory, 'backend.stderr.log');
const frontendStdoutPath = path.join(logDirectory, 'frontend.stdout.log');
const frontendStderrPath = path.join(logDirectory, 'frontend.stderr.log');
const logPath = path.join(logDirectory, 'android-tools.log');
fs.mkdirSync(logDirectory, { recursive: true });
const instanceLockPath = path.join(logDirectory, 'android-debug-live.pid');
let hasInstanceLock = false;
let logStream = null;
const activeCommandChildren = new Set();

function isProcessRunning(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function findExistingRunnerPids() {
  const isWindows = process.platform === 'win32';
  const command = isWindows ? 'powershell.exe' : 'ps';
  const args = isWindows
    ? ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne ${process.pid} -and $_.CommandLine -match 'scripts[\\/]debug[\\/]android-debug-live\.js' } | ForEach-Object { $_.ProcessId }`]
    : ['-eo', 'pid=,args='];
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) return [];
  const runnerPattern = /scripts[\\/]debug[\\/]android-debug-live\.js(?:\s|$)/i;
  return (result.stdout || '').split(/\r?\n/).flatMap((line) => {
    if (isWindows) {
      const pid = Number(line.trim());
      return Number.isInteger(pid) && pid !== process.pid ? [pid] : [];
    }
    const match = line.trim().match(/^(\d+)\s+(.+)$/);
    return match && Number(match[1]) !== process.pid && runnerPattern.test(match[2])
      ? [Number(match[1])]
      : [];
  });
}

function findDescendantPids(rootPid) {
  const isWindows = process.platform === 'win32';
  const command = isWindows ? 'powershell.exe' : 'ps';
  const args = isWindows
    ? ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId)" }']
    : ['-eo', 'pid=,ppid='];
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) return [];
  const parents = new Map();
  for (const line of (result.stdout || '').split(/\r?\n/)) {
    const match = line.trim().match(/^(\d+)[,\s]+(\d+)$/);
    if (match) parents.set(Number(match[1]), Number(match[2]));
  }
  const descendants = [];
  const pending = [rootPid];
  while (pending.length) {
    const parentPid = pending.pop();
    for (const [pid, currentParentPid] of parents) {
      if (currentParentPid === parentPid && !descendants.includes(pid)) {
        descendants.push(pid);
        pending.push(pid);
      }
    }
  }
  return descendants.reverse();
}

async function stopPreviousRunner(pid) {
  if (!findExistingRunnerPids().includes(pid)) return;
  console.log(`Stopping previous SomaLux Android live-debug runner (PID ${pid})...`);
  for (const childPid of findDescendantPids(pid)) {
    try {
      process.kill(childPid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }

  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && findExistingRunnerPids().includes(pid)) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (findExistingRunnerPids().includes(pid)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
    const forceDeadline = Date.now() + 2000;
    while (Date.now() < forceDeadline && findExistingRunnerPids().includes(pid)) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (findExistingRunnerPids().includes(pid)) {
      throw new Error(`Could not stop the previous Android live-debug runner (PID ${pid}).`);
    }
  }
}

function registerInstanceLockCleanup() {
  process.once('exit', () => {
    try {
      if (Number(fs.readFileSync(instanceLockPath, 'utf8').trim()) === process.pid) {
        fs.unlinkSync(instanceLockPath);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not remove Android live-debug lock: ${error.message}`);
    }
  });
}

function assertInstanceLockOwnership() {
  let ownerPid;
  try {
    ownerPid = Number(fs.readFileSync(instanceLockPath, 'utf8').trim());
  } catch {
    ownerPid = NaN;
  }
  if (stoppingServers || ownerPid !== process.pid) {
    throw new Error('This startup was replaced by a newer npm start.');
  }
}

async function acquireInstanceLock() {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      fs.writeFileSync(instanceLockPath, `${process.pid}\n`, { flag: 'wx' });
      hasInstanceLock = true;
      registerInstanceLockCleanup();
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let lockContents;
      let existingPid;
      try {
        lockContents = fs.readFileSync(instanceLockPath, 'utf8');
      } catch (readError) {
        if (readError.code === 'ENOENT') continue;
        throw readError;
      }
      existingPid = Number(lockContents.trim());
      if (isProcessRunning(existingPid)) {
        if (!findExistingRunnerPids().includes(existingPid)) {
          throw new Error(`The Android live-debug lock belongs to another process (PID ${existingPid}); it was not stopped.`);
        }
        await stopPreviousRunner(existingPid);
      }
      try {
        if (fs.readFileSync(instanceLockPath, 'utf8') === lockContents) {
          fs.unlinkSync(instanceLockPath);
        }
      } catch (unlinkError) {
        if (unlinkError.code !== 'ENOENT') throw unlinkError;
      }
    }
  }
  if (!hasInstanceLock) throw new Error('Could not acquire the SomaLux Android live-debug startup lock.');

  for (const pid of findExistingRunnerPids()) {
    await stopPreviousRunner(pid);
  }
  await waitForPreviousServersToStop();
  assertInstanceLockOwnership();
}

async function waitForPreviousServersToStop() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const [frontend, backend] = await Promise.all([
      isPortOpen(frontendPort),
      isPortOpen(backendPort),
    ]);
    if (!frontend && !backend) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`The previous SomaLux servers did not release ports ${frontendPort} and ${backendPort}.`);
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function initializeLogStream() {
  if (logPath) logStream = fs.createWriteStream(logPath, { flags: 'w' });
}

const colors = {
  reset: '\u001b[0m',
  green: '\u001b[32m',
  cyan: '\u001b[36m',
  white: '\u001b[37m',
  red: '\u001b[31m',
};
const useColors = process.stdout.isTTY && !process.env.NO_COLOR;
const color = (code, text) => useColors ? `${code}${text}${colors.reset}` : text;

function writeStage(label) {
  console.log(color(colors.green, label));
}

function writeStartingStage(service) {
  process.stdout.write(`${color(colors.white, 'Starting ')}${color(colors.green, service)}\n`);
}

function writeOk(message) {
  console.log(`✅ ${message}`);
}

function openDesktopApp(url) {
  const command = process.platform === 'win32'
    ? 'cmd'
    : process.platform === 'darwin'
      ? 'open'
      : 'xdg-open';
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', `start "" "${url}"`] : [url];
  const browser = spawn(command, args, {
    detached: true,
    stdio: 'ignore',
    shell: false,
  });
  browser.once('error', (error) => {
    console.error(color(colors.red, `Could not open desktop web app: ${error.message}`));
  });
  browser.unref();
}

function parseReactCompilation(contents, initialStatus = 'Compiling...') {
  let status = initialStatus;
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '').trim();
    if (/^Compiling\.{3}$/.test(line)) status = 'Compiling...';
    else if (/^(?:Compiled successfully!?|webpack compiled successfully)$/.test(line)) status = 'Compiled successfully!';
    else if (/^(?:Compiled with warnings\.?|webpack compiled with \d+ warnings?)$/.test(line)) status = 'Compiled with warnings.';
    else if (/^(?:Failed to compile\.?|webpack compiled with \d+ errors?)$/.test(line)) status = 'Failed to compile.';
  }
  return status;
}

function writeReactStatus(status, redraw = false) {
  const statusColor = status === 'Compiled successfully!'
    ? colors.green
    : status === 'Failed to compile.'
      ? colors.red
      : '\u001b[33m';
  if (redraw) process.stdout.write('\u001b[1A\r\u001b[2K');
  process.stdout.write(`${color(statusColor, status)}\n`);
}

function monitorReactServer() {
  let offset = 0;
  let pending = '';
  let status = 'Compiling...';
  let unavailableSince = null;
  let lastHealthCheck = 0;

  try {
    const initialLog = fs.readFileSync(frontendStdoutPath, 'utf8');
    offset = Buffer.byteLength(initialLog);
    status = parseReactCompilation(initialLog);
  } catch {
    // The frontend log can be absent briefly if startup output is delayed.
  }
  writeReactStatus(status);

  const monitor = setInterval(async () => {
    try {
      const descriptor = fs.openSync(frontendStdoutPath, 'r');
      const stats = fs.fstatSync(descriptor);
      if (stats.size < offset) {
        offset = 0;
        pending = '';
      }
      if (stats.size > offset) {
        const chunk = Buffer.alloc(stats.size - offset);
        fs.readSync(descriptor, chunk, 0, chunk.length, offset);
        offset = stats.size;
        const text = pending + chunk.toString('utf8');
        const lines = text.split(/\r?\n/);
        pending = lines.pop() || '';
        const nextStatus = parseReactCompilation(lines.join('\n'), status);
        if (nextStatus !== status || lines.some((line) => /^(?:Compiled|Failed to compile|webpack compiled)/.test(line.trim()))) {
          status = nextStatus;
          writeReactStatus(status, true);
        }
      }
      fs.closeSync(descriptor);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        clearInterval(monitor);
        stopServers();
        console.error(color(colors.red, `React development log monitor failed: ${error.message}`));
        process.exitCode = 1;
      }
    }

    const isCompiling = status === 'Compiling...' || status === 'Failed to compile.';
    if (Date.now() - lastHealthCheck >= 2000) {
      lastHealthCheck = Date.now();
      if (isCompiling) {
        unavailableSince = null;
      } else {
        const response = await requestJson(frontendPort, '/static/js/bundle.js', 'HEAD');
        if (response && response.status === 200) {
          unavailableSince = null;
        } else if (unavailableSince === null) {
          unavailableSince = Date.now();
        } else if (Date.now() - unavailableSince >= 30000) {
          clearInterval(monitor);
          stopServers();
          console.error(color(colors.red, `SomaLux React development bundle is no longer available at ${frontendUrl}; check ${frontendStdoutPath} and ${frontendStderrPath}.`));
          process.exitCode = 1;
        }
      }
    }
  }, 250);

  return monitor;
}

function isJdkHome(home) {
  if (!home) return false;
  const bin = path.join(home, 'bin');
  const extension = process.platform === 'win32' ? '.exe' : '';
  return fs.existsSync(path.join(bin, `java${extension}`)) &&
    fs.existsSync(path.join(bin, `javac${extension}`));
}

function configureJavaEnvironment() {
  const pathVariable = process.env.Path || process.env.PATH || '';
  const pathHomes = pathVariable.split(path.delimiter)
    .filter(Boolean)
    .map((bin) => path.dirname(bin));
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const programFiles = [
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter(Boolean);
  const candidateHomes = [
    process.env.JAVA_HOME,
    ...pathHomes,
    '/usr/lib/jvm/default-java',
    '/usr/lib/jvm/java-21-openjdk-amd64',
    '/opt/android-studio/jbr',
    path.join(os.homedir(), '.jdks'),
    ...programFiles.flatMap((root) => [
      path.join(root, 'Android', 'Android Studio', 'jbr'),
      path.join(root, 'Android Studio', 'jbr'),
    ]),
  ];
  const searchRoots = [
    '/usr/lib/jvm',
    path.join(os.homedir(), '.jdks'),
    path.join(os.homedir(), '.local', 'share', 'jdks'),
    path.join(localAppData, 'Programs', 'Eclipse Adoptium'),
    ...programFiles.flatMap((root) => [
      path.join(root, 'Eclipse Adoptium'),
      path.join(root, 'Java'),
      path.join(root, 'Microsoft'),
    ]),
  ];

  for (const root of searchRoots) {
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() && /^(?:jdk|temurin|zulu|corretto)[-_]?\d/i.test(entry.name)) {
          candidateHomes.push(path.join(root, entry.name));
        }
      }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error;
    }
  }

  const jdkHomes = [...new Set(candidateHomes.filter(isJdkHome))];
  jdkHomes.sort((left, right) => {
    const version = (home) => path.basename(home).match(/(?:jdk|temurin|zulu|corretto)[-_]?(\d+(?:[._-]\d+)*)/i)?.[1] || '';
    return version(right).localeCompare(version(left), undefined, { numeric: true });
  });

  const javaHome = jdkHomes[0];
  if (!javaHome) {
    throw new Error('A Java JDK was not found. Install JDK 21 and set JAVA_HOME, then retry the Android build.');
  }

  process.env.JAVA_HOME = javaHome;
  process.env.PATH = `${path.join(javaHome, 'bin')}${path.delimiter}${pathVariable}`;
  return javaHome;
}

function findAdb() {
  const sdkRoot = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME ||
    (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
  if (sdkRoot) {
    return path.join(sdkRoot, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
  }
  return process.platform === 'win32' ? 'adb.exe' : 'adb';
}

function listDevices(adb) {
  const result = spawnSync(adb, ['devices'], { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) return [];
  return (result.stdout || '').split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === 'device')
    .map(([serial]) => serial);
}

async function waitForLauncherActivity(adb, serial) {
  let lastOutput = '';
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = spawnSync(adb, [
      '-s', serial, 'shell', 'cmd', 'package', 'resolve-activity', '--brief', appId,
    ], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    if (result.error) {
      throw new Error(`Could not check Android launcher activity readiness: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new Error(`Android could not resolve the installed app's launcher activity. ${(result.stderr || result.stdout || '').trim()}`);
    }
    lastOutput = (result.stdout || '').trim();
    if (lastOutput.includes(`${appId}/.MainActivity`) ||
        lastOutput.includes(`${appId}/${appId}.MainActivity`)) {
      return;
    }
    if (attempt < 29) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The installed app's launcher activity was not registered in time. Android reported: ${lastOutput || 'no activity found'}`);
}

function enableAdbReverse(adb, serial, port) {
  const result = spawnSync(adb, ['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`], {
    encoding: 'utf8',
    windowsHide: true,
  });
  return !result.error && result.status === 0;
}

function requestJson(port, requestPath, method = 'GET') {
  return new Promise((resolve) => {
    const request = http.request({ hostname: '127.0.0.1', port, path: requestPath, method, timeout: 1500 }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({
        status: response.statusCode,
        body,
        contentType: response.headers['content-type'],
        contentLength: response.headers['content-length'],
      }));
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(null));
    request.end();
  });
}

async function waitForFrontend() {
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    if (frontendServer && (frontendServer.exitCode !== null || frontendServer.signalCode)) return false;
    const response = await requestJson(frontendPort, '/static/js/bundle.js', 'HEAD');
    if (response && response.status === 200 && /application\/javascript/i.test(response.contentType || '') && Number(response.contentLength) > 0) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

async function waitForBackend() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (backendServer && (backendServer.exitCode !== null || backendServer.signalCode)) return false;
    const response = await requestJson(backendPort, backendHealthPath);
    if (response && response.status === 200) {
      try {
        const health = JSON.parse(response.body);
        if (health.ok && health.service === 'SomaLux backend') return true;
      } catch {
        // Keep polling until the SomaLux health endpoint returns valid JSON.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function readLogTail(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/).slice(-30).join('\n');
  } catch {
    return '';
  }
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const isWindows = process.platform === 'win32';
    const childCommand = isWindows ? (process.env.ComSpec || 'cmd.exe') : command;
    const childArgs = isWindows
      ? ['/d', '/s', '/c', `""${command}" ${args.map((arg) => `"${arg}"`).join(' ')}"`]
      : args;
    const child = spawn(childCommand, childArgs, {
      cwd: options.cwd || projectRoot,
      env: options.env || process.env,
      windowsHide: true,
      windowsVerbatimArguments: isWindows,
    });
    activeCommandChildren.add(child);
    let stdout = '';
    let stderr = '';
    let spawnError = null;
    let pendingGradleOutput = '';
    const completedGradleTasks = new Set();
    let lastPrintedProgress = options.initialProgress ?? -1;
    const startedAt = Date.now();
    const heartbeat = options.progressTotal ? null : setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      console.log(`Still working on ${options.label || path.basename(command)} (${seconds}s elapsed)`);
    }, 15000);

    const writeGradleProgress = (complete = false) => {
      if (!options.progressTotal) return;
      const percentage = complete ? 100 : Math.min(99, Math.floor((completedGradleTasks.size / options.progressTotal) * 100));
      if (percentage === lastPrintedProgress) return;
      lastPrintedProgress = percentage;
      writeAndroidBuildProgress(percentage);
    };

    const capture = (current, chunk) => {
      if (logStream) logStream.write(chunk);
      return (current + chunk.toString()).slice(-10 * 1024 * 1024);
    };

    const trackGradleTasks = (chunk) => {
      if (!options.progressTotal) return;
      pendingGradleOutput += chunk.toString();
      const lines = pendingGradleOutput.split(/\r?\n/);
      pendingGradleOutput = lines.pop() || '';
      let changed = false;
      for (const line of lines) {
        const task = line.match(/^(?:> Task )?(:[A-Za-z0-9_.:-]+)(?:\s+(?:SKIPPED|UP-TO-DATE|FROM-CACHE|NO-SOURCE))?\s*$/);
        if (task && !completedGradleTasks.has(task[1])) {
          completedGradleTasks.add(task[1]);
          changed = true;
        }
      }
      if (changed) writeGradleProgress();
    };

    child.stdout.on('data', (chunk) => {
      stdout = capture(stdout, chunk);
      trackGradleTasks(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr = capture(stderr, chunk);
      trackGradleTasks(chunk);
    });
    child.once('error', (error) => { spawnError = error; });
    child.once('close', (exitCode) => {
      activeCommandChildren.delete(child);
      if (heartbeat) clearInterval(heartbeat);
      trackGradleTasks(Buffer.from('\n'));
      if (spawnError || exitCode !== 0) {
        if (options.progressTotal) process.stdout.write('\n');
        const output = `${stdout}${stderr}`.trim();
        if (output) console.error(output);
        reject(spawnError || new Error(`${path.basename(command)} failed with exit code ${exitCode}.`));
        return;
      }
      if (options.progressTotal) {
        writeGradleProgress(true);
        process.stdout.write('\n');
      }
      resolve(stdout);
    });
  });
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

function writeAndroidBuildProgress(percentage) {
  if (process.env.SOMALUX_ANDROID_PROGRESS_FILE) {
    fs.writeFileSync(process.env.SOMALUX_ANDROID_PROGRESS_FILE, String(percentage));
    return;
  }
  const width = 24;
  const filled = Math.floor((percentage / 100) * width);
  const bar = `${'='.repeat(Math.max(0, filled - 1))}>${' '.repeat(width - filled)}`;
  const message = `[${bar}] ${percentage}%`;
  process.stdout.write(`\r\u001b[2K${message}`);
}

function getGradleTaskCount(gradlePath) {
  const isWindows = process.platform === 'win32';
  const command = isWindows ? (process.env.ComSpec || 'cmd.exe') : gradlePath;
  const args = isWindows
    ? ['/d', '/s', '/c', `""${gradlePath}" assembleDebug "--dry-run" "--console=plain""`]
    : ['assembleDebug', '--dry-run', '--console=plain'];
  const result = spawnSync(command, args, {
    cwd: androidRoot,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
    windowsVerbatimArguments: isWindows,
  });
  if (result.error || result.status !== 0) {
    const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
    throw new Error(`Could not determine the Android APK build tasks.${output ? ` ${output}` : ''}${result.error ? ` ${result.error.message}` : ''}`);
  }
  const tasks = new Set();
  for (const line of `${result.stdout || ''}\n${result.stderr || ''}`.split(/\r?\n/)) {
    const task = line.match(/^(?:> Task )?(:[A-Za-z0-9_.:-]+)(?:\s+(?:SKIPPED|UP-TO-DATE|FROM-CACHE|NO-SOURCE))?\s*$/);
    if (task) tasks.add(task[1]);
  }
  if (tasks.size === 0) {
    throw new Error('Gradle did not report an Android APK task plan; cannot show build progress.');
  }
  return tasks.size;
}

let frontendServer = null;
let backendServer = null;
let backendRestartTimer = null;
let backendRestartAttempts = 0;
let stoppingServers = false;
let reactMonitor = null;

function spawnServer(command, args, options = {}) {
  const logFlags = options.appendLogs ? 'a' : 'w';
  const stdout = fs.createWriteStream(options.stdoutPath, { flags: logFlags });
  const stderr = fs.createWriteStream(options.stderrPath, { flags: logFlags });
  const child = spawn(command, args, {
    cwd: options.cwd || projectRoot,
    env: options.env || process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.pipe(stdout);
  child.stderr.pipe(stderr);
  child.once('error', (error) => {
    stderr.write(`Could not start ${options.label || command}: ${error.message}\n`);
  });
  child.once('close', () => {
    stdout.end();
    stderr.end();
  });
  return child;
}

function startBackendServer(appendLogs = false) {
  const server = spawnServer(process.execPath, ['index.js'], {
    label: 'SomaLux backend',
    cwd: path.join(projectRoot, 'backend'),
    stdoutPath: backendStdoutPath,
    stderrPath: backendStderrPath,
    appendLogs,
  });
  backendServer = server;
  server.once('close', (code, signal) => {
    if (stoppingServers || backendServer !== server || backendRestartTimer) return;

    const delay = Math.min(30000, 1000 * (2 ** Math.min(backendRestartAttempts, 5)));
    backendRestartAttempts += 1;
    console.error(`SomaLux backend exited${signal ? ` from ${signal}` : ` with code ${code}`}; restarting in ${Math.round(delay / 1000)}s.`);
    backendRestartTimer = setTimeout(async () => {
      backendRestartTimer = null;
      if (stoppingServers) return;

      console.log('Restarting SomaLux backend...');
      const restartedServer = startBackendServer(true);
      if (await waitForBackend()) {
        backendRestartAttempts = 0;
        console.log(`SomaLux backend is healthy at http://127.0.0.1:${backendPort}.`);
      } else if (!stoppingServers && !restartedServer.killed) {
        const logs = [readLogTail(backendStdoutPath), readLogTail(backendStderrPath)].filter(Boolean).join('\n');
        console.error(`SomaLux backend did not recover.${logs ? `\n${logs}` : ''}`);
        restartedServer.kill('SIGTERM');
      }
    }, delay);
  });
  return server;
}

function stopServers() {
  stoppingServers = true;
  if (reactMonitor) {
    clearInterval(reactMonitor);
    reactMonitor = null;
  }
  if (backendRestartTimer) {
    clearTimeout(backendRestartTimer);
    backendRestartTimer = null;
  }
  for (const server of [frontendServer, backendServer]) {
    if (server && !server.killed) server.kill('SIGTERM');
  }
  for (const child of activeCommandChildren) {
    if (!child.killed) child.kill('SIGTERM');
  }
}

process.once('SIGINT', () => {
  stopServers();
  process.exitCode = 130;
});
process.once('SIGTERM', () => {
  stopServers();
  process.exitCode = 143;
});

async function main() {
  configureJavaEnvironment();

  console.log(`\n${colors.cyan}SomaLux Android Live-Debug Startup${colors.reset}`);
  writeStage('\nChecking Android Tools & Device');

  const adb = findAdb();
  const adbStart = spawnSync(adb, ['start-server'], { encoding: 'utf8', windowsHide: true });
  if (adbStart.error || adbStart.status !== 0) {
    throw new Error('Unable to start Android Debug Bridge.');
  }
  const devices = listDevices(adb);
  const targetDevice = process.env.ANDROID_SERIAL || process.env.ANDROID_DEVICE_SERIAL || devices[0];
  if (!targetDevice || !devices.includes(targetDevice)) {
    if (devices.length > 1) {
      throw new Error(`Multiple Android devices are connected. Set ANDROID_DEVICE_SERIAL to one of: ${devices.join(', ')}`);
    }
    throw new Error('No authorized Android device is connected. Connect a device, enable USB debugging, and accept its authorization prompt.');
  }
  writeOk(`Android device ready: ${targetDevice}`);

  writeStage('\nConnecting Device To Local Servers');
  for (const port of [frontendPort, backendPort]) {
    if (!enableAdbReverse(adb, targetDevice, port)) {
      throw new Error(`Could not enable ADB reverse forwarding for ${targetDevice} on port ${port}.`);
    }
  }
  writeOk(`Device can reach frontend :${frontendPort} and backend :${backendPort}`);

  process.env.REACT_APP_ANDROID_BUILD = 'true';
  process.env.CAPACITOR_LIVE_RELOAD = 'true';
  process.env.CAPACITOR_LIVE_RELOAD_HOST = '127.0.0.1';
  process.env.CAPACITOR_LIVE_RELOAD_URL = frontendUrl;
  process.env.REACT_APP_API_URL = `http://localhost:${backendPort}`;

  writeStartingStage('Backend');
  startBackendServer();
  if (!(await waitForBackend())) {
    const logs = [readLogTail(backendStdoutPath), readLogTail(backendStderrPath)].filter(Boolean).join('\n');
    throw new Error(`SomaLux backend did not become healthy at http://127.0.0.1:${backendPort}${backendHealthPath}.${logs ? `\n${logs}` : ''}`);
  }

  writeStartingStage('Frontend');
  const frontendEntry = path.join(projectRoot, 'node_modules', 'react-scripts', 'scripts', 'start.js');
  frontendServer = spawnServer(process.execPath, [frontendEntry], {
    label: 'SomaLux frontend',
    env: {
      ...process.env,
      HOST: '0.0.0.0',
      PORT: String(frontendPort),
      BROWSER: 'none',
      REACT_APP_ANDROID_BUILD: 'true',
    },
    stdoutPath: frontendStdoutPath,
    stderrPath: frontendStderrPath,
  });
  if (!(await waitForFrontend())) {
    const logs = [readLogTail(frontendStdoutPath), readLogTail(frontendStderrPath)].filter(Boolean).join('\n');
    throw new Error(`SomaLux frontend did not serve a compiled React development bundle at ${frontendUrl}. See ${frontendStdoutPath} and ${frontendStderrPath}.${logs ? `\n${logs}` : ''}`);
  }

  console.log(`\n${color(colors.cyan, 'Using Live Web App')}`);
  console.log(`Frontend changes are served live from ${frontendUrl}`);
  console.log(`Live reload enabled: ${frontendUrl} (${targetDevice})`);

  const syncEnv = {
    ...process.env,
    CAPACITOR_LIVE_RELOAD: 'true',
    CAPACITOR_LIVE_RELOAD_HOST: '127.0.0.1',
    CAPACITOR_LIVE_RELOAD_URL: frontendUrl,
    REACT_APP_API_URL: `http://localhost:${backendPort}`,
  };
  console.log(`\n${color(colors.green, 'Configuring Capacitor Live Reload')}`);
  const capacitorCliPath = path.join(projectRoot, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
  if (!fs.existsSync(capacitorCliPath)) {
    throw new Error(`Capacitor CLI was not found at ${capacitorCliPath}. Run npm install and retry.`);
  }
  await run(process.execPath, [capacitorCliPath, 'sync', 'android'], {
    env: syncEnv,
    label: 'Capacitor sync',
  });
  await run(process.execPath, [path.join(projectRoot, 'scripts', 'sync-android-icons.js')], {
    env: syncEnv,
    label: 'Android launcher icon sync',
  });

  const generatedConfigPath = path.join(androidRoot, 'app', 'src', 'main', 'assets', 'capacitor.config.json');
  const generatedConfig = JSON.parse(fs.readFileSync(generatedConfigPath, 'utf8'));
  if (generatedConfig.appId !== appId) {
    throw new Error(`Generated Capacitor app ID is '${generatedConfig.appId}' instead of '${appId}'.`);
  }
  if (generatedConfig.server?.url !== frontendUrl) {
    throw new Error(`Generated Capacitor URL is '${generatedConfig.server?.url}' instead of '${frontendUrl}'.`);
  }
  writeOk(`Capacitor configured for ${appId} at ${frontendUrl}`);

  console.log(`\n${color(colors.green, 'Building Android Debug APK')}`);
  const gradlePath = process.platform === 'win32'
    ? path.join(androidRoot, 'gradlew.bat')
    : path.join(androidRoot, 'gradlew');
  writeAndroidBuildProgress(0);
  let gradleTaskCount;
  try {
    gradleTaskCount = getGradleTaskCount(gradlePath);
  } catch (error) {
    process.stdout.write('\n');
    throw error;
  }
  await run(gradlePath, ['assembleDebug', '--console=plain'], {
    cwd: androidRoot,
    progressTotal: gradleTaskCount,
    initialProgress: 0,
  });
  if (process.env.SOMALUX_ANDROID_PROGRESS_FILE) {
    fs.writeFileSync(process.env.SOMALUX_ANDROID_PROGRESS_FILE, '');
  }
  if (!fs.existsSync(apkPath)) throw new Error(`Debug APK was not generated at ${apkPath}.`);
  const apkSize = fs.statSync(apkPath).size;
  writeOk(`Debug APK built: ${useColors ? `\u001b[4:1m${apkPath}\u001b[0m` : apkPath}`);
  console.log(`Debug APK size: ${formatFileSize(apkSize)} (${apkSize.toLocaleString()} bytes)`);

  try {
    console.log(`\n${color(colors.cyan, 'Installing Debug Apk')}`);
    const installOutput = await run(adb, ['-s', targetDevice, 'install', '-r', apkPath], {
      label: 'APK installation',
    });
    console.log(installOutput.trim() || 'Success');
    process.stdout.write('APK installed ');
    console.log(color(colors.cyan, 'successfully'));
    console.log();

    await waitForLauncherActivity(adb, targetDevice);
    console.log(color(colors.green, 'Restarting App In Live-Debug Mode'));
    const launchOutput = await run(adb, [
      '-s', targetDevice, 'shell', 'am', 'start', '-W', '-S', '-n', `${appId}/.MainActivity`,
    ], { label: 'App launch' });
    if (!/Status:\s*ok/i.test(launchOutput)) {
      throw new Error('Debug APK was installed, but the Android app did not report a successful launch.');
    }
    writeOk(`App relaunched and connected to ${frontendUrl}`);
  } catch (androidError) {
    console.warn(`Android install/launch failed; keeping local web services running: ${androidError.message}`);
  }

  writeStage('\nOpening Desktop Web App');
  openDesktopApp(frontendUrl);
  writeOk(`Desktop web app opened at ${frontendUrl}`);

  console.log(`\n${color(colors.cyan, 'SomaLux Live Debug Ready')}`);
  console.log(`  ${'Device'.padEnd(10)} ${targetDevice}`);
  console.log(`  ${'Frontend'.padEnd(10)} ${frontendUrl}`);
  console.log(`  ${'Backend'.padEnd(10)} http://127.0.0.1:${backendPort}`);
  console.log(`  ${'Logs'.padEnd(10)} ${logPath || 'terminal'}`);
  writeOk('React hot reload is active in the Android app; save a source change to see it update');
  console.log(`\n${color(colors.cyan, 'React development server:')}`);
  reactMonitor = monitorReactServer();
}

async function start() {
  try {
    await acquireInstanceLock();
    initializeLogStream();
    await main();
    if (process.env.SOMALUX_ANDROID_EXIT_FILE) {
      fs.writeFileSync(process.env.SOMALUX_ANDROID_EXIT_FILE, '0');
    }
    if (logStream) logStream.end();
  } catch (error) {
    stopServers();
    console.error(`${colors.red}❌ Android debug workflow failed: ${error.message}${colors.reset}`);
    if (process.env.SOMALUX_ANDROID_EXIT_FILE) {
      fs.writeFileSync(process.env.SOMALUX_ANDROID_EXIT_FILE, '1');
    }
    if (logStream) logStream.end();
    process.exitCode = 1;
  }
}

start();
