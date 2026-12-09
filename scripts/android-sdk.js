const fs = require('fs');
const os = require('os');
const path = require('path');

const isWindows = process.platform === 'win32';

function normalizeSdkRoot(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? path.resolve(trimmed) : null;
}

function hasAndroidSdkStructure(root) {
  if (!root) return false;
  const adbExecutable = path.join(
    root,
    'platform-tools',
    isWindows ? 'adb.exe' : 'adb',
  );
  return fs.existsSync(adbExecutable) &&
    fs.existsSync(path.join(root, 'platforms')) &&
    fs.existsSync(path.join(root, 'build-tools'));
}

function resolveAndroidSdkRoot(env = process.env) {
  const localAppData = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const programFiles = [
    env.ProgramW6432,
    env.ProgramFiles,
    env['ProgramFiles(x86)'],
  ].filter(Boolean);
  const candidates = [
    env.ANDROID_SDK_ROOT,
    env.ANDROID_HOME,
    path.join(os.homedir(), 'Android', 'Sdk'),
    path.join(os.homedir(), 'Android', 'sdk'),
    path.join(os.homedir(), '.android', 'sdk'),
    '/opt/android-sdk',
    '/usr/lib/android-sdk',
    path.join(localAppData, 'Android', 'Sdk'),
    path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk'),
    'C:\\Android\\Sdk',
    'C:\\Android\\sdk',
    ...programFiles.map((directory) => path.join(directory, 'Android', 'Sdk')),
    path.join(os.homedir(), '.local', 'share', 'android-sdk'),
    env.XDG_DATA_HOME && path.join(env.XDG_DATA_HOME, 'android-sdk'),
  ]
    .map(normalizeSdkRoot)
    .filter((candidate, index, all) => candidate && all.indexOf(candidate) === index);

  return candidates.find(hasAndroidSdkStructure) || null;
}

function escapeLocalPropertiesPath(p) {
  return process.platform === 'win32' ? p.replace(/\\/g, '\\\\') : p;
}

function isJdkHome(home) {
  if (!home) return false;
  const extension = isWindows ? '.exe' : '';
  return fs.existsSync(path.join(home, 'bin', `java${extension}`)) &&
    fs.existsSync(path.join(home, 'bin', `javac${extension}`));
}

function javaVersion(home) {
  const match = path.basename(home).match(/(?:jdk|temurin|zulu|corretto)[-_]?([0-9]+)/i);
  return match ? Number(match[1]) : 0;
}

function ensureJavaEnvironment(env = process.env) {
  if (env.JAVA_HOME && isJdkHome(env.JAVA_HOME)) {
    env.PATH = `${path.join(env.JAVA_HOME, 'bin')}${path.delimiter}${env.PATH || ''}`;
    return env.JAVA_HOME;
  }

  const localAppData = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const programFiles = [
    env.ProgramW6432,
    env.ProgramFiles,
    env['ProgramFiles(x86)'],
  ].filter(Boolean);
  const candidates = [
    '/usr/lib/jvm/default-java',
    '/usr/lib/jvm/java-21-openjdk-amd64',
    '/opt/android-studio/jbr',
    path.join(os.homedir(), '.jdks'),
    path.join(os.homedir(), '.local', 'share', 'jdks'),
    ...programFiles.flatMap((root) => [
      path.join(root, 'Android', 'Android Studio', 'jbr'),
      path.join(root, 'Android Studio', 'jbr'),
      path.join(root, 'Eclipse Adoptium'),
      path.join(root, 'Java'),
      path.join(root, 'Microsoft'),
    ]),
  ];

  for (const root of ['/usr/lib/jvm', path.join(os.homedir(), '.jdks'), path.join(os.homedir(), '.local', 'share', 'jdks')]) {
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory()) candidates.push(path.join(root, entry.name));
      }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error;
    }
  }

  const javaHomes = [...new Set(candidates.filter(isJdkHome))]
    .sort((left, right) => javaVersion(right) - javaVersion(left));
  const javaHome = javaHomes[0];
  if (!javaHome) {
    throw new Error('A Java JDK was not found. Install JDK 21 and set JAVA_HOME, then retry the Android build.');
  }

  env.JAVA_HOME = javaHome;
  env.PATH = `${path.join(javaHome, 'bin')}${path.delimiter}${env.PATH || ''}`;
  return javaHome;
}

function ensureAndroidSdkConfig(androidDir, env = process.env) {
  ensureJavaEnvironment(env);
  const sdkRoot = resolveAndroidSdkRoot(env);
  if (!sdkRoot) {
    throw new Error('Android SDK was not found. Set ANDROID_SDK_ROOT or ANDROID_HOME, or install Android SDK platform-tools, platforms, and build-tools (for example under ~/Android/Sdk).');
  }

  env.ANDROID_SDK_ROOT = sdkRoot;
  env.ANDROID_HOME = sdkRoot;

  const localPropertiesPath = path.join(androidDir, 'local.properties');
  const existing = fs.existsSync(localPropertiesPath)
    ? fs.readFileSync(localPropertiesPath, 'utf8')
    : '';

  const lines = existing
    .split(/\r?\n/)
    .filter((line) => !/^sdk\.dir=/i.test(line.trim()));

  lines.push(`sdk.dir=${escapeLocalPropertiesPath(sdkRoot)}`);
  fs.writeFileSync(localPropertiesPath, `${lines.join('\n')}\n`, 'utf8');

  return sdkRoot;
}

module.exports = {
  resolveAndroidSdkRoot,
  ensureAndroidSdkConfig,
  ensureJavaEnvironment,
};
