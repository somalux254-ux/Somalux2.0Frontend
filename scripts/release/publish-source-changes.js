#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..', '..');
const checkOnly = process.argv.includes('--check');
const allowedArguments = checkOnly ? ['--check'] : [];
if (process.argv.slice(2).some(argument => !allowedArguments.includes(argument))) {
  console.error('Usage: node publish-source-changes.js [--check]');
  process.exit(2);
}

const repositories = [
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

const colorsEnabled = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const colors = {
  cyan: '\u001b[36m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  red: '\u001b[31m',
  reset: '\u001b[0m',
};

function colorize(color, text) {
  return colorsEnabled ? `${colors[color]}${text}${colors.reset}` : text;
}

function wrapText(value, width) {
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

function report(level, message, indent = 0) {
  const markers = { info: '>', success: '+', warning: '!', error: 'x' };
  const colorByLevel = { info: 'cyan', success: 'green', warning: 'yellow', error: 'red' };
  const prefix = `${' '.repeat(indent)}${markers[level]} `;
  const reportedColumns = Number(process.stdout.columns) || 80;
  const configuredColumns = Number(process.env.COLUMNS) || reportedColumns;
  const columns = Math.min(reportedColumns, configuredColumns);
  const textWidth = Math.max(12, columns - prefix.length);
  const lines = wrapText(message, textWidth);
  const continuation = ' '.repeat(prefix.length);
  process.stdout.write(`${colorize(colorByLevel[level], prefix)}${lines.join(`\n${continuation}`)}\n`);
}

function runGit(repository, args) {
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

function normalizeRemote(value) {
  return value.trim().replace(/\.git$/i, '').replace(/\/$/, '').toLowerCase();
}

function remoteDestination(value) {
  const httpsRemote = value.trim().replace(/^git@github\.com:/i, 'https://github.com/');
  try {
    const url = new URL(httpsRemote);
    const [account, repository] = url.pathname.replace(/\.git$/i, '').split('/').filter(Boolean);
    if (url.hostname.toLowerCase() === 'github.com' && account && repository) {
      return `${account}/${repository}`;
    }
  } catch {
    // The configured GitHub remote is validated before its destination is displayed.
  }
  return value.trim();
}

function listPaths(repository, args) {
  return runGit(repository, args).split('\0').filter(Boolean);
}

function changedPaths(repository) {
  const tracked = listPaths(repository, ['diff', '--name-only', '-z', 'origin/main']);
  const untracked = listPaths(repository, ['ls-files', '--others', '--exclude-standard', '-z']);
  return [...new Set([...tracked, ...untracked])];
}

function isSensitivePath(filePath) {
  const normalized = filePath.replace(/\\/g, '/');
  const basename = path.posix.basename(normalized).toLowerCase();
  if (basename === '.env' || (basename.startsWith('.env.') && basename !== '.env.example')) return true;
  if (basename === 'keystore.properties' || /^id_(rsa|ed25519)$/.test(basename)) return true;
  return /\.(jks|keystore|p12|pfx|key)$/i.test(basename);
}

function assertNoSecrets(repository, paths) {
  const blocked = paths.filter(isSensitivePath);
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

function validateBackendJavaScript(repository, paths) {
  if (repository.name !== 'backend') return;
  const scripts = paths.filter(filePath => /\.(?:cjs|js|mjs)$/i.test(filePath));
  if (!scripts.length) {
    report('success', 'No changed JavaScript files need syntax checks.', 4);
    return;
  }
  report('info', `Checking syntax for ${scripts.length} changed JavaScript file(s)...`, 4);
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
  report('success', `Syntax check passed for ${scripts.length} JavaScript file(s).`, 4);
}

function prepareRepository(repository) {
  report('info', `Checking ${repository.name} changes...`);
  const root = runGit(repository, ['rev-parse', '--show-toplevel']).trim();
  if (path.resolve(root) !== path.resolve(repository.directory)) {
    throw new Error(`${repository.name}: expected a separate Git repository at ${repository.directory}.`);
  }

  const branch = runGit(repository, ['branch', '--show-current']).trim();
  if (branch !== 'main') throw new Error(`${repository.name}: expected branch main, found ${branch || 'detached HEAD'}.`);

  const remote = runGit(repository, ['remote', 'get-url', 'origin']);
  if (normalizeRemote(remote) !== normalizeRemote(repository.remote)) {
    throw new Error(`${repository.name}: origin does not match the configured GitHub repository.`);
  }
  const destination = remoteDestination(remote);
  report('info', `Push destination: ${destination} (main)`, 2);

  report('info', 'Checking branch and refreshing origin/main...', 4);
  runGit(repository, ['fetch', 'origin', '+refs/heads/main:refs/remotes/origin/main']);
  const [ahead, behind] = runGit(repository, ['rev-list', '--left-right', '--count', 'HEAD...origin/main'])
    .trim()
    .split(/\s+/)
    .map(Number);
  if (behind > 0) {
    throw new Error(`${repository.name}: origin/main has ${behind} commit(s) not present locally; sync it before release.`);
  }

  if (!checkOnly) runGit(repository, ['add', '-A']);
  const paths = changedPaths(repository);
  const changeSummary = paths.length
    ? `Found ${paths.length} changed file(s).`
    : 'Found no uncommitted file changes.';
  const commitSummary = ahead
    ? `${ahead} local commit(s) are ready to push.`
    : 'No local commits are waiting to push.';
  report(paths.length ? 'success' : 'info', `${changeSummary} ${commitSummary}`, 4);

  report('info', 'Checking for environment files or signing keys...', 4);
  assertNoSecrets(repository, paths);
  report('success', 'Sensitive-file check passed.', 4);
  validateBackendJavaScript(repository, paths);

  const stagedPaths = checkOnly ? [] : listPaths(repository, ['diff', '--cached', '--name-only', '-z']);
  if (stagedPaths.length && !checkOnly) {
    runGit(repository, ['var', 'GIT_AUTHOR_IDENT']);
    runGit(repository, ['var', 'GIT_COMMITTER_IDENT']);
  }

  if (stagedPaths.length && !checkOnly) {
    report('info', `${stagedPaths.length} file change(s) are ready to commit.`, 4);
  }
  return { ...repository, ahead, stagedPaths, destination };
}

try {
  const prepared = repositories.map(prepareRepository);
  if (checkOnly) {
    report('success', 'Source check complete. Nothing was staged, committed, or pushed.');
  } else {
    for (const repository of prepared) {
      if (!repository.stagedPaths.length) {
        if (!repository.ahead) report('success', `${repository.name}: nothing to commit or push.`, 2);
        continue;
      }
      report('info', `Committing ${repository.stagedPaths.length} ${repository.name} file change(s)...`, 2);
      runGit(repository, ['commit', '-m', repository.commitMessage]);
      const commit = runGit(repository, ['rev-parse', '--short', 'HEAD']).trim();
      report('success', `Committed ${repository.name} update ${commit}.`, 2);
      repository.ahead += 1;
    }

    for (const repository of prepared) {
      if (!repository.ahead) continue;
      report('info', `Pushing ${repository.ahead} commit(s) to ${repository.destination} (main)...`, 2);
      runGit(repository, ['push', 'origin', 'main']);
      report('success', `Pushed updates to ${repository.destination} (main).`, 2);
    }
    report('success', 'Frontend and backend source publishing complete.');
  }
} catch (error) {
  report('error', `Source publishing failed: ${error.message}`);
  process.exitCode = 1;
}