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
  aqua: '\u001b[96m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  red: '\u001b[31m',
  white: '\u001b[37m',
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

function report(level, message, indent = 0, events = null) {
  if (events) {
    events.push({ type: 'report', level, message, indent });
    return;
  }
  const markers = { info: '🔄', neutral: '🔄', plain: '', success: '✅', warning: '!', error: '✗' };
  const colorByLevel = { info: 'white', neutral: 'white', plain: 'white', success: 'green', warning: 'yellow', error: 'red' };
  const marker = markers[level];
  const prefix = `${' '.repeat(indent)}${marker ? `${marker} ` : ''}`;
  const reportedColumns = Number(process.stdout.columns) || 80;
  const configuredColumns = Number(process.env.COLUMNS) || reportedColumns;
  const columns = Math.min(reportedColumns, configuredColumns);
  const textWidth = Math.max(12, columns - prefix.length);
  const lines = wrapText(message, textWidth);
  const continuation = ' '.repeat(prefix.length);
  const formattedLines = lines.map((line, index) => `${index === 0 ? prefix : continuation}${line}`);
  process.stdout.write(`${formattedLines.map(line => colorize(colorByLevel[level], line)).join('\n')}\n`);
}

function reportHeading(repository, events = null) {
  if (events) {
    events.push({ type: 'heading', repository });
    return;
  }
  const name = `${repository.name[0].toUpperCase()}${repository.name.slice(1).toLowerCase()}`;
  const heading = `${name} changes`;
  process.stdout.write(`\n${colorize('aqua', heading)}\n`);
}

function flushReports(events) {
  for (const event of events) {
    if (event.type === 'heading') reportHeading(event.repository);
    else report(event.level, event.message, event.indent);
  }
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

function validateBackendJavaScript(repository, paths, events) {
  if (repository.name !== 'backend') return;
  const scripts = paths.filter(filePath => /\.(?:cjs|js|mjs)$/i.test(filePath));
  if (!scripts.length) {
    report('success', 'No changed JavaScript files need syntax checks.', 4, events);
    return;
  }
  report('info', `Checking syntax for ${scripts.length} changed JavaScript file(s)...`, 4, events);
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
  report('success', `Syntax check passed for ${scripts.length} JavaScript file(s).`, 4, events);
}

function prepareRepository(repository, events) {
  reportHeading(repository, events);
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
  report('plain', 'Connecting to GitHub...', 2, events);

  report('neutral', 'Checking and refreshing origin/main...', 2, events);
  runGit(repository, ['fetch', 'origin', '+refs/heads/main:refs/remotes/origin/main']);
  report('success', `Connected to ${destination} (${branch}).`, 2, events);
  const [ahead, behind] = runGit(repository, ['rev-list', '--left-right', '--count', 'HEAD...origin/main'])
    .trim()
    .split(/\s+/)
    .map(Number);
  if (behind > 0) {
    throw new Error(`${repository.name}: origin/main has ${behind} commit(s) not present locally; sync it before release.`);
  }

  if (!checkOnly) runGit(repository, ['add', '-A']);
  const paths = changedPaths(repository);
  const diffSummary = runGit(repository, ['diff', '--shortstat', 'origin/main']).trim();
  if (diffSummary) {
    report('success', diffSummary, 2, events);
  } else if (paths.length) {
    report('success', `Found ${paths.length} changed file(s).`, 2, events);
  } else {
    report('info', 'No file changes found.', 2, events);
  }
  if (ahead) report('info', `${ahead} local commit(s) are ready to push.`, 2, events);

  report('info', 'Checking for environment files or signing keys...', 2, events);
  assertNoSecrets(repository, paths);
  report('success', 'Sensitive-file check passed.', 2, events);
  validateBackendJavaScript(repository, paths, events);

  const stagedPaths = checkOnly ? [] : listPaths(repository, ['diff', '--cached', '--name-only', '-z']);
  if (stagedPaths.length && !checkOnly) {
    runGit(repository, ['var', 'GIT_AUTHOR_IDENT']);
    runGit(repository, ['var', 'GIT_COMMITTER_IDENT']);
  }

  if (stagedPaths.length && !checkOnly) {
    report('info', `${stagedPaths.length} file(s) staged to commit.`, 2, events);
  }
  return { ...repository, ahead, stagedPaths, destination, events };
}

try {
  const prepared = [];
  for (const repository of repositories) {
    const events = [];
    try {
      prepared.push(prepareRepository(repository, events));
    } catch (error) {
      for (const completed of prepared) flushReports(completed.events);
      flushReports(events);
      throw error;
    }
  }

  if (checkOnly) {
    for (const repository of prepared) flushReports(repository.events);
    report('success', 'Source check complete. Nothing was staged, committed, or pushed.');
  } else {
    for (const repository of prepared) {
      flushReports(repository.events);
      if (!repository.stagedPaths.length) {
        if (!repository.ahead) {
          report('success', 'Nothing to commit or push.', 2);
          continue;
        }
      } else {
        report('info', `Committing ${repository.name} changes...`, 2);
        runGit(repository, ['commit', '-m', repository.commitMessage]);
        const commit = runGit(repository, ['rev-parse', '--short', 'HEAD']).trim();
        report('success', `${repository.name} commit successful (${commit}).`, 2);
        repository.ahead += 1;
      }

      if (!repository.ahead) continue;
      report('info', `Pushing ${repository.ahead} commit(s) to main...`, 2);
      runGit(repository, ['push', 'origin', 'main']);
      report('plain', 'PUSHED to main.', 2);
    }
    report('success', 'Frontend and backend source publishing complete.');
  }
} catch (error) {
  report('error', `Source publishing failed: ${error.message}`);
  process.exitCode = 1;
}