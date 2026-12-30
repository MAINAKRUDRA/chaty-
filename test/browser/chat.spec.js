import {test,expect} from '@playwright/test';
test('two independent browsers exchange requests, encrypted text and a file',async({browser})=>{
 const ac=await browser.newContext(),bc=await browser.newContext();const a=await ac.newPage(),b=await bc.newPage();
 const errors=[];a.on('pageerror',e=>errors.push(e.message));b.on('pageerror',e=>errors.push(e.message));
 for(const [page,name] of [[a,'Alice'],[b,'Bob']]){await page.goto('/');await page.locator('#name').fill(name);await page.locator('#password').fill('correct horse battery staple');await page.locator('#create-form button').click();await expect(page.locator('#identity-dialog')).toBeVisible();}
 const aid=await a.locator('#full-id').inputValue(),bid=await b.locator('#full-id').inputValue();expect(aid).toMatch(/^ct_/);
 const downloadPromise=a.waitForEvent('download');await a.locator('#backup').click();expect((await downloadPromise).suggestedFilename()).toBe('chaty-recovery.json');
 await a.locator('#identity-dialog [data-close]').click();await b.locator('#identity-dialog [data-close]').click();
 await a.locator('#add-contact').click();await a.locator('#contact-id').fill(bid);await a.locator('#request-form .primary').click();
 await b.getByRole('button',{name:'Accept',exact:true}).click();await a.locator('.contact').click();await b.locator('.contact').click();
 await a.locator('#message').fill('Hello from Alice');await a.getByRole('button',{name:'Send message'}).click();await expect(b.locator('#messages')).toContainText('Hello from Alice');
 await a.locator('#attachment').setInputFiles({name:'hello.txt',mimeType:'text/plain',buffer:Buffer.from('encrypted attachment')});await a.getByRole('button',{name:'Send message'}).click();await expect(b.locator('#messages')).toContainText('hello.txt');
 const config=await b.request.get('/api/call-config');expect(config.status()).toBe(200);expect((await config.json()).iceTransportPolicy).toBe('all');

 for(const button of ['voice-call','video-call']){
  await a.locator('#'+button).click();await expect(b.locator('#answer')).toBeVisible();await b.locator('#answer').click();
  await expect(a.locator('#call-status')).toHaveText('Connected',{timeout:30000});await expect(b.locator('#call-status')).toHaveText('Connected',{timeout:30000});
  for(const page of [a,b])expect(await page.locator('#remote-video').evaluate(el=>el.srcObject.getTracks().map(t=>t.kind))).toContain('audio');
  if(button==='video-call')for(const page of [a,b])await expect.poll(()=>page.locator('#remote-video').evaluate(el=>el.videoWidth)).toBeGreaterThan(0);
  await a.locator('#mute').click();await expect(a.locator('#mute')).toHaveText('Unmute microphone');
  await a.locator('#hangup').click();await expect(b.locator('#call-dialog')).not.toBeVisible();
 }
 await a.locator('#settings').click();await a.locator('#lock').click();await expect(a.locator('#unlock-form')).toBeVisible();await a.locator('#unlock-password').fill('correct horse battery staple');await a.locator('#unlock-form button').click();await a.locator('.contact').click();await expect(a.locator('#messages')).toContainText('Hello from Alice');
 expect(errors).toEqual([]);await ac.close();await bc.close();
});
test('mobile entry fits viewport',async({page})=>{await page.setViewportSize({width:390,height:844});await page.goto('/');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);await expect(page.locator('#create-form')).toBeVisible();});
