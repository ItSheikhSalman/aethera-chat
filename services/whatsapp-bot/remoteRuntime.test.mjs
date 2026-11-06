import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,memoryDatabase} from './remoteFixtures.mjs';
import {acquireRemoteBotState} from './remoteState.mjs';
import {createBotRuntime} from './runtime.mjs';

test('Private runtime wires remote stores, denies nonadmin approvals and provides no pairing/control surface',async()=>{
  const f=fixture(),db=memoryDatabase(f.records),state=await acquireRemoteBotState(f.env,{backend:db.backend()});
  const previous=Object.fromEntries(Object.keys(f.env).map(k=>[k,process.env[k]])),previousFetch=globalThis.fetch;
  Object.assign(process.env,f.env,{WHATSAPP_BOT_NUMBER:'12025550108',WHATSAPP_ADMIN_NUMBERS:'12025550109'});let callbacks,requests=0,connects=0;
  globalThis.fetch=async url=>{assert.equal(url,'https://example.test/api/wa/webhook');requests++;return Response.json({ok:true,replies:[],notifications:[]});};
  const factory=options=>{callbacks=options;return {connect(){connects++;},disconnect(){},drain:async()=>{},status:()=>({connected:false,state:'disconnected',phone:'12025550102'}),setError(){},sendContent:()=>assert.fail('No WhatsApp send')};};
  const runtime=createBotRuntime({remoteState:state.remoteState,controlEnabled:false,probeStorage:state.probe,connectionFactory:factory});
  try {
    assert.equal(runtime.server,null);await runtime.start();assert.equal(connects,1);
    assert.equal(await callbacks.onConnected({user:{id:'12025550101:1@s.whatsapp.net'}}),'12025550101');
    await assert.rejects(callbacks.archiveAuth());await assert.rejects(callbacks.renderQR('never-public'));
    const auth=await callbacks.loadAuth();assert.equal(auth.state.creds.registered,true);await auth.drain();
    const event=phone=>({type:'notify',messages:[{key:{remoteJid:phone+'@s.whatsapp.net',id:'synthetic-'+phone},message:{extendedTextMessage:{text:'done',contextInfo:{stanzaId:'synthetic-review'}}}}]});
    const client={sendMessage:()=>assert.fail('Unexpected reply')};
    await callbacks.onMessages(client,event('12025550109'));assert.equal(requests,0);
    const ownMessage=event('12025550109');ownMessage.messages[0].key.fromMe=true;
    await callbacks.onMessages(client,ownMessage);assert.equal(requests,0,'An admin-authored message in an outsider chat cannot trigger replies or approvals');
    await callbacks.onMessages(client,event('12025550102'));assert.equal(requests,1);
    await callbacks.onMessages(client,event('12025550102'));assert.equal(requests,1);
    for(const phone of ['12025550102','12025550109'])for(const text of ['login','LOGIN','otp','OTP']){
      await callbacks.onMessages(client,{type:'notify',messages:[{key:{remoteJid:phone+'@s.whatsapp.net',id:'developer-'+text+phone},message:{conversation:text}}]});
    }
    assert.equal(requests,9,'Both developers and administrators can request sender-bound login codes');
    const lid=event('12025550109');lid.messages[0].key={remoteJid:'123@lid',remoteJidAlt:'12025550102@s.whatsapp.net',id:'spoofed-lid'};
    await callbacks.onMessages(client,lid);assert.equal(requests,9,'Unverified alternate phone is insufficient');
    await callbacks.onMessages({...client,signalRepository:{lidMapping:{getPNForLID:async()=>{throw new Error('Synthetic identity lookup failure');}}}},lid);
    assert.equal(requests,9,'Identity failures must not reply or forward');
  } finally {await runtime.stop();await state.release();globalThis.fetch=previousFetch;for(const[k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
