#!/usr/bin/env node

const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createHash } = require('crypto');

const repository = 'somalux254-ux/Somalux2.0Frontend';
const releaseTag = 'Somalux';
const releaseAsset = 'Somalux.apk';
const projectRoot = path.resolve(__dirname, '..', '..');
const androidDirectory = path.join(projectRoot, 'android');
const apkPath = path.join(androidDirectory, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const paint = (code, text) => process.stdout.isTTY && !process.env.NO_COLOR
  ? `\u001b[${code}m${text}\u001b[0m`
  : text;

function findCommand(candidates, fallback) {
  return candidates.find((candidate) => candidate && (candidate === fallback || fs.existsSync(candidate))) || fallback;
}

const ghCommand = process.platform === 'win32'
  ? findCommand([
    process.env.GH_CLI_PATH,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'GitHub CLI', 'bin', 'gh.exe'),
    process.env.ProgramW6432 && path.join(process.env.ProgramW6432, 'GitHub CLI', 'bin', 'gh.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'GitHub CLI', 'bin', 'gh.exe'),
    'gh.exe',
  ], 'gh.exe')
  : 'gh';
const flatpakSpawnCommand = process.platform !== 'win32'
  ? findCommand([
    process.env.FLATPAK_SPAWN_PATH,
    '/usr/bin/flatpak-spawn',
  ], '/usr/bin/flatpak-spawn')
  : null;
const flatpakSpawnAvailable = Boolean(flatpakSpawnCommand && fs.existsSync(flatpakSpawnCommand));

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 20 * 1024 * 1024,
    ...options,
  });
}

function runGh(args, options) {
  const directResult = run(ghCommand, args, options);
  if (
    directResult.error
    && directResult.error.code === 'ENOENT'
    && process.platform !== 'win32'
    && flatpakSpawnAvailable
  ) {
    return run(flatpakSpawnCommand, ['--host', 'gh', ...args], options);
  }
  return directResult;
}

function failCommand(label, result) {
  const detail = `${result.stdout || ''}${result.stderr || ''}`.trim();
  throw new Error(`${label} failed${result.status === null ? '' : ` (exit ${result.status})`}.${detail ? `\n${detail}` : ''}${result.error ? `\n${result.error.message}` : ''}`);
}

function checkSomaluxRelease() {
  const result = runGh(['release', 'view', releaseTag, '--repo', repository, '--json', 'tagName', '--jq', '.tagName']);
  if (result.error || result.status !== 0 || !result.stdout.trim()) {
    failCommand(`Could not find the SomaLux release "${releaseTag}" in ${repository}`, result);
  }
  if (result.stdout.trim().toLowerCase() !== releaseTag.toLowerCase()) {
    throw new Error(`Expected SomaLux release tag "${releaseTag}", received "${result.stdout.trim()}".`);
  }
}

function checkGitHubAccess() {
  const auth = runGh(['auth', 'status'], { stdio: 'ignore' });
  if (auth.error && auth.error.code === 'ENOENT') {
    throw new Error('GitHub CLI was not found. Install GitHub CLI and add it to PATH, then sign in with "gh auth login".');
  }
  if (auth.error || auth.status !== 0) {
    throw new Error('GitHub CLI is not authenticated. Run "gh auth login" and retry the release build.');
  }

  const repo = runGh([
    'repo', 'view', repository,
    '--json', 'nameWithOwner,viewerPermission',
    '--jq', '.nameWithOwner + "\\t" + .viewerPermission',
  ]);
  if (repo.error || repo.status !== 0) {
    failCommand('GitHub repository access check', repo);
  }
  const [repoName, viewerPermission] = repo.stdout.trim().split('\t');
  if (!repoName || repoName.toLowerCase() !== repository.toLowerCase()) {
    throw new Error(`Expected GitHub repository ${repository}, received ${repoName || 'no repository name'}.`);
  }
  if (!['ADMIN', 'WRITE'].includes(viewerPermission)) {
    throw new Error(`The active GitHub account has ${viewerPermission || 'unknown'} access to ${repository}; publishing release assets requires WRITE access. Switch to an account with write access using "gh auth switch --hostname github.com --user <account>" and retry.`);
  }

  checkSomaluxRelease();
}

function findAdb() {
  const sdkRoots = [
    process.env.ANDROID_SDK_ROOT,
    process.env.ANDROID_HOME,
    path.join(os.homedir(), 'Android', 'Sdk'),
    path.join(os.homedir(), '.local', 'share', 'android-sdk'),
    '/opt/android-sdk',
    '/usr/lib/android-sdk',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
  ];
  const adbName = process.platform === 'win32' ? 'adb.exe' : 'adb';
  for (const root of sdkRoots.filter(Boolean)) {
    const adbPath = path.join(root, 'platform-tools', adbName);
    if (fs.existsSync(adbPath)) return adbPath;
  }
  return adbName;
}

function selectDevice() {
  const adb = findAdb();
  const result = run(adb, ['devices']);
  if (result.error || result.status !== 0) {
    failCommand('ADB device check', result);
  }
  const devices = (result.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.match(/^(\S+)\s+device$/))
    .filter(Boolean)
    .map((match) => match[1]);
  const requested = process.env.ANDROID_DEVICE_SERIAL || process.env.ANDROID_SERIAL;
  const selected = requested
    ? devices.find((serial) => serial === requested)
    : devices.length === 1 ? devices[0] : null;

  if (!selected) {
    if (requested) {
      throw new Error(`Configured Android device "${requested}" is not connected or authorized.`);
    }
    if (devices.length > 1) {
      throw new Error('More than one Android device is connected. Set ANDROID_DEVICE_SERIAL to select the install target.');
    }
    throw new Error('No authorized Android device is connected. Connect a device and authorize USB debugging to install the release APK.');
  }
  return { adb, serial: selected };
}

function installApk(apkFile, device) {
  console.log(`Installing release APK on Android device ${device.serial} using ADB streaming...`);
  const result = run(device.adb, ['-s', device.serial, 'install', '--streaming', '-r', apkFile]);
  const installOutput = `${result.stdout || ''}${result.stderr || ''}`;
  for (const line of installOutput.split(/\r?\n/).filter(Boolean)) {
    console.log(line === 'Success' ? paint('32', line) : line);
  }
  if (result.error || result.status !== 0) {
    failCommand('Release APK installation', result);
  }
  console.log(`Release APK installed ${paint('96', 'successfully.')}`);
  console.log();
}

function requestJson(method, requestPath, token) {
  return new Promise((resolve, reject) => {
    const request = https.request({
      hostname: 'api.github.com',
      path: requestPath,
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'SomaLux-Release-Builder',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          const error = new Error(`GitHub API returned HTTP ${response.statusCode}: ${body || response.statusMessage}`);
          error.statusCode = response.statusCode;
          reject(error);
          return;
        }
        if (!body) {
          resolve(null);
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(new Error(`Could not parse GitHub API response: ${error.message}`));
        }
      });
    });
    request.on('error', reject);
    request.end();
  });
}

function formatUploadProgress(uploadedBytes, totalBytes) {
  const width = 24;
  const percentage = totalBytes === 0 ? 100 : Math.min(100, Math.floor((uploadedBytes / totalBytes) * 100));
  const filled = Math.floor((percentage / 100) * width);
  const bar = `${'='.repeat(Math.max(0, filled - 1))}>${' '.repeat(width - filled)}`;
  const message = `Uploading ${releaseAsset} [${bar}] ${percentage}%`;
  process.stdout.write(process.stdout.isTTY && !process.env.NO_COLOR
    ? `\r\u001b[96m${message}\u001b[0m`
    : `\r${message}`);
}

function uploadAsset(uploadUrl, token, apkFile) {
  return new Promise((resolve, reject) => {
    const fileSize = fs.statSync(apkFile).size;
    const endpoint = new URL(uploadUrl.replace(/\{\?.*$/, ''));
    if (endpoint.protocol !== 'https:' || endpoint.hostname !== 'uploads.github.com') {
      reject(new Error('GitHub returned an unexpected APK upload endpoint.'));
      return;
    }
    endpoint.searchParams.set('name', releaseAsset);

    let uploadedBytes = 0;
    let lastPercentage = -1;
    const request = https.request({
      hostname: endpoint.hostname,
      path: `${endpoint.pathname}${endpoint.search}`,
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Length': fileSize,
        'Content-Type': 'application/vnd.android.package-archive',
        'User-Agent': 'SomaLux-Release-Builder',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        process.stdout.write('\n');
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`GitHub APK upload returned HTTP ${response.statusCode}: ${body || response.statusMessage}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(new Error(`Could not parse GitHub upload response: ${error.message}`));
        }
      });
    });
    const fileStream = fs.createReadStream(apkFile);
    fileStream.on('data', (chunk) => {
      uploadedBytes += chunk.length;
      const percentage = fileSize === 0 ? 100 : Math.floor((uploadedBytes / fileSize) * 100);
      if (percentage !== lastPercentage) {
        lastPercentage = percentage;
        formatUploadProgress(uploadedBytes, fileSize);
      }
    });
    fileStream.on('error', (error) => request.destroy(error));
    request.on('error', (error) => {
      process.stdout.write('\n');
      reject(error);
    });
    request.setTimeout(120000, () => request.destroy(new Error('GitHub APK upload timed out after 120 seconds.')));
    fileStream.pipe(request);
  });
}

function uploadAssetWithGh(apkFile) {
  const stagingDirectory = fs.mkdtempSync(path.join(path.dirname(apkFile), '.somalux-release-'));
  const stagedApkPath = path.join(stagingDirectory, releaseAsset);
  try {
    fs.copyFileSync(apkFile, stagedApkPath);
    const upload = runGh([
      'release', 'upload', releaseTag, stagedApkPath,
      '--repo', repository,
      '--clobber',
    ]);
    if (upload.error || upload.status !== 0) {
      failCommand('GitHub CLI APK upload fallback', upload);
    }
  } finally {
    fs.rmSync(stagingDirectory, { recursive: true, force: true });
  }
}

async function publishApk(apkFile) {
  console.log('Updating the existing GitHub SomaLux release APK...');
  const tokenResult = runGh(['auth', 'token', '--hostname', 'github.com']);
  if (tokenResult.error || tokenResult.status !== 0 || !tokenResult.stdout.trim()) {
    throw new Error(`Could not read the authenticated GitHub token.${tokenResult.stderr ? ` ${tokenResult.stderr.trim()}` : ''}`);
  }
  const token = tokenResult.stdout.trim();
  const releasePath = `/repos/${repository}/releases/tags/${encodeURIComponent(releaseTag)}`;
  const release = await requestJson('GET', releasePath, token);
  const existingAsset = release.assets.find((asset) => asset.name === releaseAsset);
  if (existingAsset) {
    console.log(`Replacing existing ${releaseAsset} asset...`);
    try {
      await requestJson('DELETE', `/repos/${repository}/releases/assets/${existingAsset.id}`, token);
    } catch (error) {
      if (error.statusCode !== 404) throw error;
      console.warn(`${releaseAsset} was not found during deletion; continuing with upload and replacement fallback.`);
    }
  } else {
    console.log(`Uploading ${releaseAsset} to the existing ${releaseTag} release...`);
  }

  try {
    await uploadAsset(release.upload_url, token, apkFile);
  } catch (error) {
    console.warn(`Direct GitHub APK upload failed; retrying with GitHub CLI: ${error.message}`);
    uploadAssetWithGh(apkFile);
  }

  const updatedRelease = await requestJson('GET', releasePath, token);
  const uploadedAsset = updatedRelease.assets.find((asset) => asset.name === releaseAsset);
  const expectedDigest = `sha256:${createHash('sha256').update(fs.readFileSync(apkFile)).digest('hex')}`;
  if (
    !uploadedAsset
    || uploadedAsset.size !== fs.statSync(apkFile).size
    || (uploadedAsset.digest && uploadedAsset.digest !== expectedDigest)
  ) {
    throw new Error(`GitHub release verification failed: ${releaseAsset} does not match the built APK.`);
  }
  console.log(paint('32', 'Release Updated'));
}

async function main() {
  const checkOnly = process.argv.includes('--check');
  checkGitHubAccess();
  if (checkOnly) {
    console.log(`SomaLux GitHub release ready: ${releaseTag}`);
    return;
  }

  const apkFile = process.argv[2] ? path.resolve(process.argv[2]) : apkPath;
  if (!fs.existsSync(apkFile) || !fs.statSync(apkFile).isFile()) {
    throw new Error(`Signed release APK was not found: ${apkFile}`);
  }

  const device = selectDevice();
  installApk(apkFile, device);
  await publishApk(apkFile);
}

main().catch((error) => {
  console.error(`Release failed: ${error.message}`);
  process.exitCode = 1;
});
