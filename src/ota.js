import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

const bucketName = 'somalux-ota';
const supabaseUrl = (process.env.REACT_APP_SUPABASE_URL || 'https://qvlcgnegumsuibxuguat.supabase.co').replace(/\/$/, '');
const publicKeyPem = process.env.REACT_APP_OTA_PUBLIC_KEY || '';
let checkInProgress = false;

const decodeBase64 = (value) => {
  const binary = window.atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const verifyEnvelope = async (envelope) => {
  if (!publicKeyPem || !envelope || typeof envelope.payload !== 'string' || typeof envelope.signature !== 'string') {
    return null;
  }

  const publicKeyBytes = decodeBase64(publicKeyPem.replace(/-----[^-]+-----|\s/g, ''));
  const publicKey = await window.crypto.subtle.importKey(
    'spki',
    publicKeyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const payloadBytes = decodeBase64(envelope.payload);
  const valid = await window.crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    decodeBase64(envelope.signature),
    payloadBytes
  );

  if (!valid) return null;

  const manifest = JSON.parse(new TextDecoder().decode(payloadBytes));
  if (
    manifest.schemaVersion !== 1 ||
    !/^\d{13}$/.test(manifest.version) ||
    !/^[a-f0-9]{64}$/i.test(manifest.checksum)
  ) {
    return null;
  }

  return manifest;
};

const checkForBundle = async () => {
  if (checkInProgress || !publicKeyPem || !window.crypto?.subtle) return;
  checkInProgress = true;

  try {
    const response = await fetch(
      `${supabaseUrl}/storage/v1/object/public/${bucketName}/latest.json?ts=${Date.now()}`,
      { cache: 'no-store' }
    );
    if (!response.ok) return;

    const manifest = await verifyEnvelope(await response.json());
    if (!manifest) return;

    const bundleUrl = new URL(
      `${supabaseUrl}/storage/v1/object/public/${bucketName}/bundles/${manifest.version}.zip`
    );
    if (bundleUrl.origin !== new URL(supabaseUrl).origin) return;

    const current = await CapacitorUpdater.current();
    const activeVersion = current.bundle.version;
    if (activeVersion === manifest.version) return;
    if (/^\d{13}$/.test(activeVersion) && Number(manifest.version) <= Number(activeVersion)) return;

    const bundle = await CapacitorUpdater.download({
      url: bundleUrl.toString(),
      version: manifest.version,
      checksum: manifest.checksum,
    });
    await CapacitorUpdater.next({ id: bundle.id });
    await CapacitorUpdater.reload();
  } catch (error) {
    console.warn('SomaLux bundle check was skipped:', error);
  } finally {
    checkInProgress = false;
  }
};

export const initializeOtaUpdates = () => {
  if (!Capacitor.isNativePlatform()) return;

  CapacitorUpdater.notifyAppReady().catch((error) => {
    console.warn('SomaLux bundle readiness notification failed:', error);
  });

  if (Capacitor.getPlatform() !== 'android') return;

  void checkForBundle();
  App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) void checkForBundle();
  });
};