#!/usr/bin/env node

const archiver = require('archiver');
const crypto = require('crypto');
const dotenv = require('dotenv');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const projectRoot = path.resolve(__dirname, '..', '..');
dotenv.config({ path: path.join(projectRoot, '.env') });

const bucketName = 'somalux-ota';
const buildDirectory = path.join(projectRoot, 'build');
const keyDirectory = path.join(projectRoot, 'android');
const privateKeyPath = path.join(keyDirectory, 'ota-signing-private.pem');
const publicKeyPath = path.join(keyDirectory, 'ota-signing-public.pem');

const requireValue = (name, value) => {
  if (!value) throw new Error(`Missing ${name}. See the OTA setup in DEPLOYMENT.md.`);
  return value;
};

const decodeJwtPayload = (token) => {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
};

const createBundleZip = (zipPath) => new Promise((resolve, reject) => {
  const output = fs.createWriteStream(zipPath);
  const archive = new archiver.ZipArchive({ zlib: { level: 9 } });
  output.on('close', resolve);
  output.on('error', reject);
  archive.on('error', reject);
  archive.pipe(output);
  archive.directory(buildDirectory, false);
  archive.finalize().catch(reject);
});

async function main() {
  const supabaseUrl = requireValue('SUPABASE_URL', process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL);
  const serviceRoleKey = requireValue('SUPABASE_SERVICE_ROLE_KEY', process.env.SUPABASE_SERVICE_ROLE_KEY);
  const serviceRoleClaims = decodeJwtPayload(serviceRoleKey);
  if (serviceRoleClaims?.role !== 'service_role') {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not a valid service_role JWT. Replace it from Supabase Project Settings > API Keys; do not edit the token manually.');
  }
  const configuredProjectRef = new URL(supabaseUrl).hostname.split('.')[0];
  if (serviceRoleClaims.ref && serviceRoleClaims.ref !== configuredProjectRef) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY belongs to a different project than SUPABASE_URL.');
  }
  if (!fs.existsSync(privateKeyPath) || !fs.existsSync(publicKeyPath)) {
    throw new Error('OTA signing keys are missing. Run npm run ota:keys first.');
  }
  if (!fs.existsSync(path.join(buildDirectory, 'index.html'))) {
    throw new Error('The production build is missing. Run npm run build first.');
  }

  const privateKey = fs.readFileSync(privateKeyPath, 'utf8');
  const expectedPublicKey = fs.readFileSync(publicKeyPath, 'utf8').trim();
  const derivedPublicKey = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString().trim();
  if (derivedPublicKey !== expectedPublicKey) {
    throw new Error('OTA signing key pair does not match. Restore the matching public/private keys.');
  }

  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'somalux-ota-'));
  let bundle;
  try {
    const zipPath = path.join(tempDirectory, 'bundle.zip');
    await createBundleZip(zipPath);
    bundle = fs.readFileSync(zipPath);
  } finally {
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
  const checksum = crypto.createHash('sha256').update(bundle).digest('hex');
  const version = Date.now().toString();
  const release = {
    schemaVersion: 1,
    version,
    checksum,
    createdAt: new Date().toISOString(),
  };
  const payload = Buffer.from(JSON.stringify(release));
  const envelope = {
    payload: payload.toString('base64'),
    signature: crypto.sign('sha256', payload, privateKey).toString('base64'),
  };

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const bundlePath = `bundles/${version}.zip`;
  const { error: bundleError } = await supabase.storage.from(bucketName).upload(bundlePath, bundle, {
    contentType: 'application/zip',
    cacheControl: '31536000',
    upsert: false,
  });
  if (bundleError) throw bundleError;

  const { error: manifestError } = await supabase.storage.from(bucketName).upload(
    'latest.json',
    Buffer.from(JSON.stringify(envelope)),
    { contentType: 'application/json', cacheControl: '0', upsert: true }
  );
  if (manifestError) throw manifestError;

  console.log(`Published SomaLux web bundle ${version} to Supabase Storage (${(bundle.length / 1024 / 1024).toFixed(2)} MB).`);
}

main().catch((error) => {
  console.error(`OTA publish failed: ${error.message}`);
  process.exitCode = 1;
});