import { chromium, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { signSession } from '../src/lib/server/session.js';
const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const out = 'artifacts/product-ui'; await fs.mkdir(out,{recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true,args:['--disable-gpu']});
const errors = [];
try {
  const context = await browser.newContext(); const page = await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:960});
    for(const [route,heading] of [['/','Private rooms with post-quantum chat'],['/developer','Real conversations'],['/docs','From your first room'],['/status','How things are running']]) {
      const response=await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:90000});expect(response.status()).toBe(200);
      await expect(page.locator('h1').first()).toContainText(heading);
      if(route==='/')await page.locator('[data-ready="true"]').waitFor();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.screenshot({path:out+'/'+(route==='/'?'home':route.slice(1))+'-'+width+'.png',fullPage:true});
    }
  }
  await page.goto(base);await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Open navigation'}).click();await expect(page.getByRole('link',{name:'Developers',exact:true}).first()).toBeVisible();
  await context.addCookies([{name:'muvlk_dev_session',value:signSession({phone:'923005555555',email:'923005555555@whatsapp.muvlk.io',authMethod:'whatsapp'}),url:base,httpOnly:true,sameSite:'Lax'}]);
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:960});await page.goto(base+'/console');await expect(page.locator('.dev-console')).toBeVisible();
    for(const label of ['Overview','API keys','Rooms & embeds','Plans & billing']){await page.getByRole('button',{name:label,exact:true}).click();await expect(page.locator('.dev-main h1')).toBeVisible();if(label==='Plans & billing')await expect(page.locator('.plan-card')).toHaveCount(2);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:out+'/console-'+label.split(' ')[0].toLowerCase()+'-'+width+'.png',fullPage:true});}
  }
  const admin=await browser.newPage({viewport:{width:1440,height:960}});admin.on('pageerror',error=>errors.push(error.message));
  await admin.goto('http://127.0.0.1:3001');await admin.getByLabel('Administrator password').fill((await fs.readFile('services/whatsapp-bot/admin-password.txt','utf8')).trim());await admin.getByRole('button',{name:'Sign in',exact:true}).click();await expect(admin.locator('#panel')).toBeVisible();await admin.screenshot({path:out+'/bot-admin.png',fullPage:true});
  await admin.setViewportSize({width:390,height:844});expect(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await admin.screenshot({path:out+'/bot-admin-mobile.png',fullPage:true});
  expect(errors).toEqual([]);await fs.writeFile(out+'/result.json',JSON.stringify({passed:true,errors},null,2));console.log('PASS: desktop/mobile product pages, console navigation, admin sign-in and layout checks.');
}catch(error){await fs.writeFile(out+'/result.json',JSON.stringify({passed:false,error:error.message,errors},null,2));throw error;}finally{await browser.close();}
