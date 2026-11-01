import { DeviceIdentity, IdentityPins } from './identity.js';
import type { WrappedIdentityV1 } from './identity.js';
import { check, decode, encode, id, origin, SdkError } from './validation.js';
import { request, transact } from './indexedDb.js';
import type { VaultScopeV1 } from './storageTypes.js';
import type { EncryptedDeviceBackupV1 } from './recovery.js';

interface VaultRecord { key: string; salt: string; iterations: 600000; revision: number; wrapped: WrappedIdentityV1 }
export const vaultKey = (scope: VaultScopeV1): string => JSON.stringify([scope.appId, scope.accountId, scope.participantId, scope.deviceId, scope.origin]);
function scopeChecked(input: VaultScopeV1): VaultScopeV1 {
  check(input.version === 1 && [input.appId, input.accountId, input.participantId, input.deviceId].every(id), 'vault_scope'); origin(input.origin);
  if (typeof location !== 'undefined') check(input.origin === location.origin, 'vault_scope');
  return Object.freeze({ version: 1, appId: input.appId, accountId: input.accountId, participantId: input.participantId, deviceId: input.deviceId, origin: input.origin });
}
async function wrappingKey(password: string, salt: string): Promise<CryptoKey> {
  check(typeof password === 'string' && password.length >= 12 && password.length <= 1024, 'vault_password');
  const bytes = new TextEncoder().encode(password);
  try {
    const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(decode(salt, 32)), iterations: 600000 }, material,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } finally { bytes.fill(0); }
}
export class UnlockedDeviceVault {
  static #handles = new Map<string, Set<UnlockedDeviceVault>>();
  #key: CryptoKey | undefined;
  #revision: number;
  #saving: Promise<void> = Promise.resolve();
  #channel?: BroadcastChannel;
  #lockListeners = new Set<() => void>();
  constructor(readonly scope: VaultScopeV1, readonly identity: DeviceIdentity, readonly pins: IdentityPins, private salt: string, key: CryptoKey, revision: number) {
    this.#key = key; this.#revision = revision;
    const slot = vaultKey(scope), handles = UnlockedDeviceVault.#handles.get(slot) ?? new Set<UnlockedDeviceVault>();
    handles.add(this); UnlockedDeviceVault.#handles.set(slot, handles);
    if (typeof location !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      this.#channel = new BroadcastChannel('muvlk-vault-lock-v1:' + slot);
      this.#channel.onmessage = event => {
        const value = event.data;
        if (value?.version === 1 && value.kind === 'lock' && typeof value.nonce === 'string' && value.nonce.length <= 64) this.#lockLocal();
      };
    }
  }
  get unlocked(): boolean { return Boolean(this.#key); }
  onLock(listener: () => void): () => void {
    check(typeof listener === 'function');
    if (!this.unlocked) listener(); else this.#lockListeners.add(listener);
    return () => { this.#lockListeners.delete(listener); };
  }
  async exportBackup(password: string): Promise<EncryptedDeviceBackupV1> {
    const key = this.#key; check(key, 'vault_locked');
    const backup = await this.identity.exportEncryptedBackup(this.scope, this.pins, password);
    check(this.#key === key, 'vault_locked'); return backup;
  }
  savePins(): Promise<void> {
    const save = this.#saving.then(async () => {
      const key = this.#key; check(key, 'vault_locked');
      const wrapped = await this.identity.wrapForVault(key, this.scope, this.pins);
      await transact(['vaults'], 'readwrite', async tx => {
        const store = tx.objectStore('vaults'), previous = await request(store.get(vaultKey(this.scope))) as VaultRecord | undefined;
        check(this.#key === key && previous && previous.revision === this.#revision, 'vault_conflict');
        await request(store.put({ key: vaultKey(this.scope), salt: this.salt, iterations: 600000, revision: previous.revision + 1, wrapped }));
      });
      this.#revision++;
    });
    this.#saving = save.catch(() => {}); return save;
  }
  #lockLocal(): void {
    if (!this.#key) return;
    this.#key = undefined; this.identity.destroy(); this.pins.clear(); this.#channel?.close(); this.#channel = undefined;
    const slot = vaultKey(this.scope), handles = UnlockedDeviceVault.#handles.get(slot); handles?.delete(this);
    if (!handles?.size) UnlockedDeviceVault.#handles.delete(slot);
    for (const listener of this.#lockListeners) { try { listener(); } catch {} } this.#lockListeners.clear();
  }
  static lockScope(scope: VaultScopeV1): void {
    const slot = vaultKey(scope);
    if (typeof location !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('muvlk-vault-lock-v1:' + slot);
      channel.postMessage({ version: 1, kind: 'lock', nonce: crypto.randomUUID() }); channel.close();
    }
    for (const handle of [...(UnlockedDeviceVault.#handles.get(slot) ?? [])]) handle.#lockLocal();
  }
  lock(): void { UnlockedDeviceVault.lockScope(this.scope); }
  dispose(): void { this.#lockLocal(); }
}
export class DeviceVault {
  static async create(input: VaultScopeV1, password: string): Promise<UnlockedDeviceVault> {
    return DeviceVault.#create(input, password, false);
  }
  static async #create(input: VaultScopeV1, password: string, replaceRemoved: boolean): Promise<UnlockedDeviceVault> {
    const scope = scopeChecked(input), identity = await DeviceIdentity.generate(scope.participantId, scope.deviceId, scope.origin), pins = new IdentityPins();
    try {
      const salt = encode(crypto.getRandomValues(new Uint8Array(32))), key = await wrappingKey(password, salt);
      const wrapped = await identity.wrapForVault(key, scope, pins);
      await transact(['vaults', 'markers'], 'readwrite', async tx => {
        const slot = vaultKey(scope);
        const marker = await request(tx.objectStore('markers').get(slot));
        check((replaceRemoved ? marker?.removed === true : !marker) && !await request(tx.objectStore('vaults').get(slot)), 'vault_exists');
        await request(tx.objectStore('vaults').add({ key: slot, salt, iterations: 600000, revision: 1, wrapped }));
        await request(tx.objectStore('markers').put({ key: slot, established: true }));
      });
      return new UnlockedDeviceVault(scope, identity, pins, salt, key, 1);
    } catch (error) { identity.destroy(); throw error; }
  }
  static async unlock(input: VaultScopeV1, password: string): Promise<UnlockedDeviceVault> {
    const scope = scopeChecked(input);
    const record = await transact(['vaults'], 'readonly', tx => request(tx.objectStore('vaults').get(vaultKey(scope)))) as VaultRecord | undefined;
    check(record, 'vault_missing'); check(record.iterations === 600000 && Number.isSafeInteger(record.revision) && record.revision > 0, 'vault_corrupt');
    let handle: UnlockedDeviceVault | undefined;
    try {
      const key = await wrappingKey(password, record.salt), restored = await DeviceIdentity.restoreVault(record.wrapped, key, scope);
      handle = new UnlockedDeviceVault(scope, restored.identity, restored.pins, record.salt, key, record.revision);
      // Removal/reset can finish while password derivation is still running.
      await transact(['vaults'], 'readonly', async tx => {
        const current = await request(tx.objectStore('vaults').get(vaultKey(scope))) as VaultRecord | undefined;
        check(handle?.unlocked && current?.revision === record.revision && current.salt === record.salt &&
          current.wrapped.ciphertext === record.wrapped.ciphertext, 'vault_conflict');
      });
      check(handle.unlocked, 'vault_locked'); return handle;
    } catch (error) {
      // Do not broadcast a failed stale unlock to a newly established identity.
      if (handle) handle.dispose();
      if (error instanceof SdkError) throw error; throw new SdkError('vault_unlock_failed', 'Wrong unlock secret or damaged vault; identity was not replaced.');
    }
  }
  static async remove(input: VaultScopeV1, confirmation: 'delete-local-device-and-history'): Promise<void> {
    check(confirmation === 'delete-local-device-and-history', 'confirmation_required'); const scope = scopeChecked(input);
    UnlockedDeviceVault.lockScope(scope);
    await transact(['vaults', 'messages', 'sync', 'markers'], 'readwrite', async tx => {
      await request(tx.objectStore('vaults').delete(vaultKey(scope)));
      const messages = tx.objectStore('messages'), cursor = messages.openCursor();
      await new Promise<void>((resolve, reject) => {
        cursor.onerror = () => reject(cursor.error); cursor.onsuccess = () => {
          const row = cursor.result;
          if (!row) { resolve(); return; }
          const s = row.value.owner;
          if (s?.appId === scope.appId && s.accountId === scope.accountId && s.deviceId === scope.deviceId) row.delete();
          row.continue();
        };
      });
      const checkpoints = await request(tx.objectStore('sync').getAllKeys());
      for (const checkpoint of checkpoints) {
        const s = JSON.parse(String(checkpoint));
        if (s[0] === scope.appId && s[1] === scope.accountId && s[3] === scope.deviceId) await request(tx.objectStore('sync').delete(checkpoint));
      }
      await request(tx.objectStore('markers').put({ key: vaultKey(scope), established: true, removed: true }));
    });
  }
  static async reset(input: VaultScopeV1, password: string, confirmation: 'backend-revoked-device-and-approved-reenrollment'): Promise<UnlockedDeviceVault> {
    check(confirmation === 'backend-revoked-device-and-approved-reenrollment', 'confirmation_required');
    check(typeof password === 'string' && password.length >= 12 && password.length <= 1024, 'vault_password');
    const scope = scopeChecked(input);
    await DeviceVault.remove(input, 'delete-local-device-and-history');
    return DeviceVault.#create(scope, password, true);
  }
  static async importBackup(input: VaultScopeV1, backup: unknown, backupPassword: string, vaultPassword: string,
    confirmation: 'backend-revoked-device-and-approved-reenrollment'): Promise<UnlockedDeviceVault> {
    check(confirmation === 'backend-revoked-device-and-approved-reenrollment', 'confirmation_required'); const scope = scopeChecked(input);
    const restored = await DeviceIdentity.importEncryptedBackup(backup, backupPassword, scope);
    try {
      const salt = encode(crypto.getRandomValues(new Uint8Array(32))), key = await wrappingKey(vaultPassword, salt);
      const wrapped = await restored.identity.wrapForVault(key, scope, restored.pins);
      await transact(['vaults', 'markers'], 'readwrite', async tx => {
        const slot = vaultKey(scope); check(!await request(tx.objectStore('vaults').get(slot)), 'vault_exists');
        await request(tx.objectStore('vaults').add({ key: slot, salt, iterations: 600000, revision: 1, wrapped }));
        await request(tx.objectStore('markers').put({ key: slot, established: true }));
      });
      return new UnlockedDeviceVault(scope, restored.identity, restored.pins, salt, key, 1);
    } catch (error) { restored.identity.destroy(); throw error; }
  }
}
