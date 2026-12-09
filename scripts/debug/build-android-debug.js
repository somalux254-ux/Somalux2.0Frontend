const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ensureAndroidSdkConfig } = require('../android-sdk');

const androidDir = path.resolve(__dirname, '..', '..', 'android');
ensureAndroidSdkConfig(androidDir, process.env);

const isWindows = process.platform === 'win32';
const gradle = isWindows ? 'gradlew.bat' : './gradlew';
const result = spawnSync(gradle, ['assembleDebug'], {
  cwd: androidDir,
  shell: isWindows,
  stdio: 'inherit',
});

if (result.status === 0) {
  const apkPath = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  if (fs.existsSync(apkPath)) {
    const bytes = fs.statSync(apkPath).size;
    let size = bytes;
    let unit = 'B';
    if (size >= 1024) { size /= 1024; unit = 'KB'; }
    if (size >= 1024) { size /= 1024; unit = 'MB'; }
    if (size >= 1024) { size /= 1024; unit = 'GB'; }
    console.log(`\nDebug APK built successfully: ${apkPath}`);
    console.log(`Debug APK size: ${size.toFixed(2)} ${unit} (${bytes.toLocaleString()} bytes)`);
  }
}

process.exit(result.status ?? 1);
