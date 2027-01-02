#!/usr/bin/env node

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const sourceRoot = path.join(projectRoot, 'src', 'Assets', 'android-icons');
const resourceRoot = path.join(projectRoot, 'android', 'app', 'src', 'main', 'res');

execFileSync('python3', [path.join(__dirname, 'generate-somalux-icon.py')], { stdio: 'inherit' });

const densities = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];

for (const density of densities) {
  fs.mkdirSync(path.join(resourceRoot, density), { recursive: true });
}

for (const stale of [
  'mipmap-anydpi-v26',
  'drawable/somalux_launcher_foreground.xml',
  'drawable/somalux_app_info_foreground.xml',
  'drawable-v24/ic_launcher_foreground.xml',
]) {
  fs.rmSync(path.join(resourceRoot, stale), { recursive: true, force: true });
}

for (const density of densities) {
  const sourceDir = path.join(sourceRoot, density);
  const resourceDir = path.join(resourceRoot, density);
  fs.mkdirSync(sourceDir, { recursive: true });

  for (const stale of ['ic_app_info.png', 'ic_app_info_round.png', 'ic_launcher_foreground.png']) {
    fs.rmSync(path.join(sourceDir, stale), { force: true });
    fs.rmSync(path.join(resourceDir, stale), { force: true });
  }
}

for (const density of ['drawable-mdpi', 'drawable-hdpi', 'drawable-xhdpi', 'drawable-xxhdpi', 'drawable-xxxhdpi']) {
  fs.rmSync(path.join(sourceRoot, density, 'paltech_branding.png'), { force: true });
  fs.rmSync(path.join(resourceRoot, density, 'paltech_branding.png'), { force: true });
}

const adaptiveDir = path.join(resourceRoot, 'mipmap-anydpi-v26');
fs.mkdirSync(adaptiveDir, { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/colorPrimary" />
    <foreground android:drawable="@drawable/somalux_logo_master" />
    <monochrome android:drawable="@drawable/somalux_logo_master" />
</adaptive-icon>
`;
fs.writeFileSync(path.join(adaptiveDir, 'ic_launcher.xml'), adaptiveXml);
fs.writeFileSync(path.join(adaptiveDir, 'ic_launcher_round.xml'), adaptiveXml);

const drawableDir = path.join(resourceRoot, 'drawable');
fs.mkdirSync(drawableDir, { recursive: true });

const masterSource = path.join(sourceRoot, 'drawable', 'somalux_logo_master.png');
if (fs.existsSync(masterSource)) {
  fs.copyFileSync(masterSource, path.join(drawableDir, 'somalux_logo_master.png'));
  fs.copyFileSync(masterSource, path.join(drawableDir, 'somalux_logo_bitmap.png'));
}

const manifestPath = path.join(projectRoot, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
manifest = manifest.replace(/android:icon="[^"]*"/g, 'android:icon="@mipmap/ic_launcher"');
manifest = manifest.replace(/android:roundIcon="[^"]*"/g, 'android:roundIcon="@mipmap/ic_launcher_round"');
fs.writeFileSync(manifestPath, manifest);

console.log('Recreated a fresh circular flat Somalux Android icon set.');
