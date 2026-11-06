import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {channelKey, packetFrom, verifyPacket, signPacket, packetHeaders} from './ownerChannel.mjs';

if (process.argv[2] === '--fixture') {
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url),'https://muvlk.vercel.app/api/owner/worker');
    const key=channelKey(process.env), request=packetFrom(new Headers(options.headers),options.body);
    verifyPacket(key,'worker',request);
    process.send({type:'request-verified'});
    if(process.argv[3]==='rejected')return new Response('{}',{status:401});
    const reply=signPacket(key,'website',{command:null,bridgeVerified:false},request.nonce);
    return new Response(reply.body,{headers:packetHeaders(reply)});
  };
  await import('./ownerWorker.mjs');
} else {
  for(const scenario of ['ready','rejected','missing']) test('Actual owner worker startup: '+scenario+' with no enable flags or extra control secret',async()=>{
    const child=fork(fileURLToPath(import.meta.url),['--fixture',scenario],{
      env:{NODE_ENV:'test',WHATSAPP_BRIDGE_SECRET:scenario==='missing'?'':'synthetic-bridge-secret-for-worker-test'},
      execArgv:[],windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],
    });
    let output='';const messages=[];
    for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output+=chunk;});
    const exited=new Promise(resolve=>child.once('exit',resolve));
    let timer;
    try {
      const result=await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(new Error('Worker startup timed out')),5000);
        child.once('error',reject);child.once('exit',()=>reject(new Error('Worker exited before reporting')));
        child.on('message',message=>{messages.push(message.type);if(['ready','blocked'].includes(message.type))resolve(message);});
      });
      assert.equal(result.type,scenario==='ready'?'ready':'blocked');
      if(scenario==='ready') {assert.deepEqual(messages,['request-verified','ready']);child.send({type:'stop'});}
      else assert.equal(result.reason,scenario==='missing'?'CONTROL_CONFIGURATION_REQUIRED':'WEBSITE_AUTH_REJECTED');
      await exited;assert(!output.includes('synthetic-bridge-secret'));
    } finally {clearTimeout(timer);if(child.exitCode===null)child.kill();await exited;}
  });
}
