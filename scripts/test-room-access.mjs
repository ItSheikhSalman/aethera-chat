import { chromium, expect } from '@playwright/test';
import fs from 'node:fs/promises';
const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const out = 'artifacts/room-access';
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });
const errors = [];
const contexts = [];
const pages = [];
async function page() {
  const context = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1440, height: 960 } }); contexts.push(context);
  const page = await context.newPage(); pages.push(page); page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') console.error(message.text().slice(0, 400)); });
  return page;
}
async function create(password, approval) {
  const host = await page();
  const response = await host.request.post(base + '/api/v1/rooms', { data: { title: 'Access test', password, requiresApproval: approval } });
  expect(response.status()).toBe(201); const room = await response.json();
  await host.goto(room.hostUrl);
  await expect(host.getByRole('button', { name: 'Copy invite link', exact: true })).toBeVisible();
  expect(new URL(host.url()).hash).toBe('');
  return { host, room };
}
async function join(room, password, code = false) {
  const guest = await page();
  if (code) {
    await guest.goto(base + '/?action=join');
    await guest.locator('[data-ready="true"]').waitFor();
    await guest.getByLabel('Your display name').fill('Code Guest');
    await guest.getByLabel('Room code or invite link').fill(room.roomId);
    await guest.getByRole('button', { name: 'Join room', exact: true }).click();
  } else {
    await guest.goto(room.roomUrl); await guest.getByLabel('Your display name').fill('Invite Guest');
  }
  if (password) {
    await expect(guest.getByLabel('Room password', { exact: true })).toBeVisible();
    await guest.getByLabel('Room password', { exact: true }).fill('incorrect-password');
    await guest.getByRole('button', { name: /Join room|Request Admission/ }).click();
    await expect(guest.locator('.product-alert[role="alert"]')).toContainText('Incorrect room password');
    await guest.getByLabel('Room password', { exact: true }).fill(password);
  }
  if (!code || password) await guest.getByRole('button', { name: /Join room|Request Admission/ }).click();
  return guest;
}
try {
  for (const [password, approval, code] of [['',false,true],['Access-pass-1',false,false],['Access-pass-2',true,true],['',true,false]]) {
    const {host,room} = await create(password,approval); const guest = await join(room,password,code);
    if (approval) {
      await expect(guest.getByRole('dialog',{name:'Waiting for approval'})).toBeVisible({timeout:45000});
      await expect(guest.locator('.floating-input-field')).toBeDisabled();
      await host.getByRole('button',{name:'Approve',exact:true}).click();
    } else await expect(host.getByRole('dialog',{name:'Join requests'})).toHaveCount(0);
    await expect(guest.locator('.floating-input-field')).toBeEnabled({timeout:45000});
    await guest.locator('.floating-input-field').fill('Access flow confirmed'); await guest.locator('.floating-send-btn').click();
    await expect(host.getByText('Access flow confirmed',{exact:true})).toBeVisible({timeout:20000});
    console.log('PASS: '+(code?'room code':'invite')+', '+(password?'password required':'no password')+', '+(approval?'host approval':'automatic admission')+'.');
    if (!password && !approval) {
      await host.getByTitle('User settings').click();
      await host.getByRole('switch',{name:'Lock room',exact:true}).click();
      await expect(host.getByRole('switch',{name:'Lock room',exact:true})).toHaveAttribute('aria-checked','true');
      const locked=await guest.request.get(base+'/api/rooms?roomId='+room.roomId);expect((await locked.json()).locked).toBe(true);
      const denied=await guest.request.post(base+'/api/rooms',{data:{action:'join',roomId:room.roomId}});expect(denied.status()).toBe(400);expect((await denied.json()).error).toContain('locked');
      await host.getByRole('switch',{name:'Lock room',exact:true}).click();
      await host.getByLabel('Add a room password',{exact:true}).fill('Changed-password');
      await host.getByRole('button',{name:'Save password',exact:true}).click();
      await expect(host.getByLabel('Change room password',{exact:true})).toBeVisible();
      expect((await (await guest.request.post(base+'/api/rooms',{data:{action:'join',roomId:room.roomId}})).json()).error).toContain('password');
      await host.getByRole('button',{name:'Remove password',exact:true}).click();
      await expect(host.getByLabel('Add a room password',{exact:true})).toBeVisible();
      await host.screenshot({path:out+'/settings.png'}); await host.getByRole('button',{name:'Close settings'}).click();
      console.log('PASS: live host lock/unlock and add/remove password enforce directory access.');
    }
    await host.context().close(); await guest.context().close();
  }
  const {host,room}=await create('',true);const guest=await join(room,'');
  await expect(host.getByRole('dialog',{name:'Join requests'})).toBeVisible({timeout:45000});
  await host.getByRole('button',{name:'Turn off approval and admit everyone',exact:true}).click();
  await expect(guest.locator('.floating-input-field')).toBeEnabled({timeout:45000});
  expect((await (await host.request.get(base+'/api/rooms?roomId='+room.roomId)).json()).requiresApproval).toBe(false);
  const automaticGuest=await join(room,'');
  await expect(automaticGuest.locator('.floating-input-field')).toBeEnabled({timeout:45000});
  await host.getByTitle('User settings').click();
  await host.getByRole('switch',{name:'Require host approval',exact:true}).click();
  await expect(host.getByRole('switch',{name:'Require host approval',exact:true})).toHaveAttribute('aria-checked','true');
  await host.getByRole('button',{name:'Close settings'}).click();
  const rejectedGuest=await join(room,'');
  await expect(host.getByRole('dialog',{name:'Join requests'})).toBeVisible({timeout:45000});
  await host.getByRole('button',{name:'Reject',exact:true}).click();
  await expect(rejectedGuest).toHaveURL(new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/?$'),{timeout:15000});
  const spoof=await page();await spoof.goto(base+'/chat/'+room.roomId+'?host=true');
  await expect(spoof.getByLabel('Your display name')).toBeVisible();await expect(spoof.getByTitle('User settings')).toHaveCount(0);
  expect((await host.request.delete(base+'/api/v1/rooms?roomId='+room.roomId,{headers:{'x-manage-token':'invalid'}})).status()).toBe(403);
  expect((await host.request.delete(base+'/api/v1/rooms?roomId='+room.roomId,{headers:{'x-manage-token':room.manageToken}})).status()).toBe(200);
  expect((await host.request.get(base+'/api/rooms?roomId='+room.roomId)).status()).toBe(404);
  expect((await host.request.post(base+'/api/v1/rooms',{headers:{Authorization:'Bearer invalid-key'},data:{}})).status()).toBe(401);
  expect(errors).toEqual([]);
  await fs.writeFile(out+'/result.json',JSON.stringify({passed:true,errors},null,2));
  console.log('PASS: rejection, host-role spoof rejection, management authorization, expired lookup and invalid API keys.');
} catch(error) {
  for (let i=0;i<pages.length;i++) { await pages[i].screenshot({path:out+'/failure-'+i+'.png'}).catch(()=>{}); const body=await pages[i].locator('body').innerText().catch(()=>''); console.log('PAGE',i,body.slice(0,1600)); }
  await fs.writeFile(out+'/result.json',JSON.stringify({passed:false,error:error.message,errors},null,2));throw error;
}
finally {await browser.close();}
