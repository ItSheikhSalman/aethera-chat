import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fixture,memoryDatabase} from './remoteFixtures.mjs';
import {createPrivateDirectory} from './protectedFiles.mjs';
import {prepareRemoteImport} from './remoteImport.mjs';
import {acquireRemoteBotState} from './remoteState.mjs';
import {remoteCodec} from './remoteCodec.mjs';

test('Protected offline import preserves real-format encrypted records, excludes legacy secrets, then restores without disk',async()=>{
  const f=fixture(),root=await fs.mkdtemp(path.join(os.tmpdir(),'muvlk-restore-remote-')),source=path.join(root,'source');
  await createPrivateDirectory(source);await fs.mkdir(path.join(source,'auth_session'),{mode:0o700});
  f.docs['settings.json'].sessionSecret='SYNTHETIC_OLD_WEBSITE_ROOT_NOT_FOR_REMOTE';
  f.docs['settings.json'].bridgeSecret='SYNTHETIC_OLD_BRIDGE_NOT_FOR_REMOTE';
  for(const [name,value] of Object.entries(f.docs))await fs.writeFile(path.join(source,name),JSON.stringify(value),{mode:0o600});
  await fs.writeFile(path.join(source,'admin-password.txt'),'SYNTHETIC_LOCAL_CONTROL_ONLY',{mode:0o600});
  const result=await prepareRemoteImport(source,f.secret);assert.equal(result.records.length,4);
  const codec=remoteCodec(f.secret);const settings=result.records.map(r=>codec.open(r)).find(r=>r.name==='settings.json').value;codec.close();
  assert.deepEqual(settings,{autoConnect:true,botNumber:f.env.WHATSAPP_BOT_NUMBER,adminNumbers:f.env.WHATSAPP_ADMIN_NUMBERS});
  const remote=await acquireRemoteBotState(f.env,{backend:memoryDatabase(result.records).backend()});await remote.release();
  await assert.rejects(prepareRemoteImport(source,'WRONG_SYNTHETIC_KEY'.repeat(3)));
  await fs.rename(path.join(source,'event-inbox.json'),path.join(root,'preserved-inbox.json'));
  await assert.rejects(prepareRemoteImport(source,f.secret));
});
