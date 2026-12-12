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
    name: 'backend',
    directory: path.join(projectRoot, 'backend'),
    remote: 'https://github.com/somalux254-ux/Somalux2.0Backend.git',
    commitMessage: 'chore(release): publish backend changes',
  },
  {
    name: 'frontend',
    directory: projectRoot,
    remote: 'https://github.com/somalux254-ux/Somalux2.0Frontend.git',
    commitMessage: 'chore(release): publish frontend changes',
  },
];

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
  if (scripts.length) console.log(`backend: syntax checked ${scripts.length} changed JavaScript file(s).`);
}

function prepareRepository(repository) {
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
  assertNoSecrets(repository, paths);
  validateBackendJavaScript(repository, paths);

  const stagedPaths = checkOnly ? [] : listPaths(repository, ['diff', '--cached', '--name-only', '-z']);
  if (stagedPaths.length && !checkOnly) {
    runGit(repository, ['var', 'GIT_AUTHOR_IDENT']);
    runGit(repository, ['var', 'GIT_COMMITTER_IDENT']);
  }

  console.log(`${repository.name}: ${paths.length} changed file(s), ${ahead} local commit(s) to publish.`);
  return { ...repository, ahead, stagedPaths };
}

try {
  const prepared = repositories.map(prepareRepository);
  if (checkOnly) {
    console.log('Source check complete; no files were staged, committed, or pushed.');
  } else {
    for (const repository of prepared) {
      if (!repository.stagedPaths.length) continue;
      const output = runGit(repository, ['commit', '-m', repository.commitMessage]);
      process.stdout.write(output);
      repository.ahead += 1;
    }

    for (const repository of prepared) {
      if (!repository.ahead) continue;
      const output = runGit(repository, ['push', 'origin', 'main']);
      process.stdout.write(output);
      console.log(`${repository.name}: pushed to origin/main.`);
    }
    console.log('Frontend and backend source publishing complete.');
  }
} catch (error) {
  console.error(`Source publishing failed: ${error.message}`);
  process.exitCode = 1;
}