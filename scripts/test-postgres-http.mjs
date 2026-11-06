import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';

// Called only by the disposable-database harness, while its owner controls outages.
export async function testPostgresHTTP({ owner, runtimeRole, folder }) {
  assert.ok(process.env.MUVLK_TEST_PG_CA, 'Verified local PostgreSQL TLS required');
  const port = await new Promise(resolve => { const server=net.createServer();server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port));}); });
  const base='http://127.0.0.1:'+port, logs=[], started=performance.now();
  const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{
    windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,NODE_ENV:'production',NEXT_DIST_DIR:'artifacts/monorepo-production-build',MUVLK_STATE_DATABASE_CA_FILE:process.env.MUVLK_TEST_PG_CA},
  });
  child.stdout.on('data',data=>logs.push(data));child.stderr.on('data',data=>logs.push(data));
  const request=(route,options={})=>fetch(base+route,{...options,signal:AbortSignal.timeout(20000)});
  const bridge={Authorization:'Bearer '+process.env.WHATSAPP_BRIDGE_SECRET,'Content-Type':'application/json'};
  const json=(body,headers={})=>({method:'POST',headers:{'Content-Type':'application/json',Origin:base,...headers},body:JSON.stringify(body)});
  let permissionsRevoked=false, browser;
  try {
    const deadline=Date.now()+60000;
    while(true){if(child.exitCode!==null)throw new Error('Local Next server exited');try{if((await request('/api/healthz')).status===200)break;}catch{}if(Date.now()>deadline)throw new Error('Local Next readiness timed out');await new Promise(r=>setTimeout(r,250));}
    const startupMs=performance.now()-started;
    assert.equal((await request('/api/wa/outbox')).status,401);
    const event={id:'http-login',from:'12025550106',text:'otp',name:'Synthetic HTTP account'};
    const first=await request('/api/wa/webhook',json(event,bridge));assert.equal(first.status,200);const issued=await first.json();
    assert.deepEqual((await (await request('/api/wa/webhook',json(event,bridge))).json()).replies,[]);
    const code=issued.replies[0].match(/\*(\d{8})\*/)[1];
    const signed=await request('/api/auth/wa/verify-otp',json({phone:event.from,code}));assert.equal(signed.status,200);
    const cookie=signed.headers.get('set-cookie').split(';')[0];assert.ok(signed.headers.get('set-cookie').includes('HttpOnly'));
    assert.equal((await request('/api/auth/wa/verify-otp',json({phone:event.from,code}))).status,400);
    assert.equal((await request('/api/v1/billing/checkout',json({planId:'developer',methodId:'test'},{Cookie:cookie,Origin:'https://untrusted.example'}))).status,401);
    const checkout=await request('/api/v1/billing/checkout',json({planId:'developer',methodId:'test'},{Cookie:cookie}));assert.equal(checkout.status,201);const order=(await checkout.json()).order;
    const proof=await request('/api/v1/billing/submit',json({orderId:order.orderId,transactionId:'HTTP-SYNTHETIC'},{Cookie:cookie}));assert.equal(proof.status,200);
    const notices=(await (await request('/api/wa/outbox',{headers:bridge})).json()).notifications;
    const review=notices.find(item=>item.type==='payment_review');assert.ok(review);
    assert.equal((await request('/api/wa/outbox',json({id:review.id,messageId:'HTTP_REVIEW_MESSAGE'},bridge))).status,200);
    const approval={id:'http-approve',from:'12025550101',text:'done',replyTo:'HTTP_REVIEW_MESSAGE'};
    assert.equal((await request('/api/wa/webhook',json(approval,bridge))).status,200);
    const account=await (await request('/api/auth/session',{headers:{Cookie:cookie}})).json();assert.equal(account.plan,'developer');
    const key=await request('/api/v1/keys',json({name:'HTTP synthetic key'},{Cookie:cookie}));assert.equal(key.status,201);const keyRecord=(await key.json()).key;
    assert.equal((await request('/api/v1/keys?id='+keyRecord.id,{method:'DELETE',headers:{Cookie:cookie,Origin:base}})).status,200);
    await owner.query(`REVOKE SELECT ON muvlk_state.records FROM "${runtimeRole}"`);permissionsRevoked=true;
    const failed=await request('/api/auth/session',{headers:{Cookie:cookie}});assert.equal(failed.status,503);assert.equal((await failed.json()).code,'state_unavailable');assert.equal(failed.headers.get('retry-after'),'3');
    const unavailableRoom=await request('/api/v1/rooms?roomId=SYNTHETIC');assert.equal(unavailableRoom.status,503);assert.equal(unavailableRoom.headers.get('access-control-allow-origin'),'*');
    await new Promise(r=>setTimeout(r,3100));assert.equal((await request('/api/healthz')).status,503);
    await owner.query(`GRANT SELECT ON muvlk_state.records TO "${runtimeRole}"`);permissionsRevoked=false;
    assert.equal((await request('/api/auth/logout',json({},{Cookie:cookie}))).status,200);
    assert.equal((await (await request('/api/auth/session',{headers:{Cookie:cookie}})).json()).authed,false);
    const bundleRoot=path.resolve('artifacts/monorepo-production-build/static');
    for(const item of await fs.readdir(bundleRoot,{recursive:true}))if(item.endsWith('.js')){
      const source=await fs.readFile(path.join(bundleRoot,item),'utf8');
      for(const secret of [process.env.MUVLK_STATE_DATABASE_URL,process.env.MUVLK_STORAGE_SECRET,process.env.SESSION_SECRET])assert.ok(!source.includes(secret),'Server credential absent from browser bundle');
    }
    let browserVerified=false;
    if(process.env.MUVLK_TEST_PG_BROWSER==='1'){
      const {chromium,expect}=await import('@playwright/test');
      browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-gpu']});
      const page=await browser.newPage();
      const phone='12025550107';
      const login=await (await request('/api/wa/webhook',json({id:'pg-browser-login',from:phone,text:'login'},bridge))).json();
      const loginCode=login.replies[0].match(/\*(\d{8})\*/)[1];
      await page.goto(base+'/developer');
      await page.getByLabel('Your WhatsApp number').fill(phone);
      await page.getByLabel('Sign-in code').fill(loginCode);
      await page.getByRole('button',{name:'Continue to workspace'}).click();
      await expect(page).toHaveURL(base+'/console');
      await page.reload();await expect(page).toHaveURL(base+'/console');
      assert.equal((await page.evaluate(async()=>await (await fetch('/api/auth/session')).json())).phone,phone);
      await page.getByRole('button',{name:'Plans & billing',exact:true}).click();
      await expect(page.locator('.plan-card')).toHaveCount(2);
      assert.equal(await page.evaluate(async()=> (await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status),200);
      await page.reload();await expect(page).toHaveURL(base+'/developer');
      browserVerified=true;
    }
    const result={passed:true,startupMs,productionNext:true,postgresTLS:true,browserVerified,syntheticOnly:true,realMessagesSent:0};
    await fs.writeFile(path.join(folder,'http-result.json'),JSON.stringify(result,null,2));return result;
  } finally {
    await browser?.close();
    if(permissionsRevoked)await owner.query(`GRANT SELECT ON muvlk_state.records TO "${runtimeRole}"`);
    child.kill();await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);setTimeout(resolve,3000).unref();});
    await fs.writeFile(path.join(folder,'next-http.log'),Buffer.concat(logs));
  }
}
