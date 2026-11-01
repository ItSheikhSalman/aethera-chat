import { DeviceVault, HttpEncryptedStorageAdapter } from '@muvlk/sdk';
import type { ClientOptions, MuvlkClient, StorageConfiguration, UnlockedDeviceVault, VaultScopeV1 } from '@muvlk/sdk';

// Compose this with authenticated live callbacks. Do not trust browser scope
// as authorization; the backend must derive and verify it independently.
export function storage(mode: 'local' | 'external' | 'hybrid', vault: UnlockedDeviceVault,
  conversationId: string, authorize: Extract<StorageConfiguration, { vault: unknown }>['authorize']): StorageConfiguration {
  return { mode, vault, conversationId, authorize, retentionSeconds: 604800,
    ...(mode === 'local' ? {} : { adapter: new HttpEncryptedStorageAdapter('/api/history') }) };
}
export function persistentOptions(options: ClientOptions, vault: UnlockedDeviceVault, history: StorageConfiguration): ClientOptions {
  return { ...options, identity: vault.identity, pins: vault.pins, storage: history };
}
export async function startVideo(client: MuvlkClient, peerId: string, remote: HTMLVideoElement) {
  const unsubscribe = client.on('media', event => {
    if (event.remoteStream) remote.srcObject = event.remoteStream;
    if (event.state === 'ended' || event.state === 'failed') remote.srcObject = null;
  });
  try {
    const callId = await client.media.call(peerId, { video: true });
    return {
      mute: (muted: boolean) => client.media.mute(callId, muted),
      camera: (enabled: boolean) => client.media.camera(callId, enabled),
      screen: () => client.media.shareScreen(callId), // Invoke from a user gesture.
      stopScreen: () => client.media.stopScreen(callId),
      switchInput: (kind: 'audio' | 'video', id: string) => client.media.switchDevice(callId, kind, id),
      close: () => { client.media.end(callId); unsubscribe(); remote.srcObject = null; },
    };
  } catch (error) { unsubscribe(); throw error; }
}
export async function sendFile(client: MuvlkClient, peerId: string, file: File) {
  const receipt = await client.attachments.send(peerId, file);
  // Receiver must call attachments.accept(id) only after explicit user approval.
  return { id: receipt.id, cancel: () => receipt.cancel(), completion: receipt.completion };
}
export function receiveFile(client: MuvlkClient, id: string, anchor: HTMLAnchorElement) {
  const download = client.attachments.createDownload(id); // Completed, verified files only.
  anchor.href = download.url; anchor.download = download.name;
  return () => { download.revoke(); client.attachments.release(id); anchor.removeAttribute('href'); };
}
export async function restoreApprovedDevice(scope: VaultScopeV1, backup: unknown, backupPassword: string, newVaultPassword: string) {
  // Call only after independent backend authentication, old-device revocation
  // and approval. This confirmation string does not perform those operations.
  return DeviceVault.importBackup(scope, backup, backupPassword, newVaultPassword,
    'backend-revoked-device-and-approved-reenrollment');
}
