import {Wallet} from 'ethers';
import {test,expect,chromium} from '@playwright/test';
test('two independent browsers exchange requests, encrypted text and a file',async({browser})=>{
 const second=process.env.CHROMIUM_PATH?await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-zygote','--single-process','--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']}):browser;
 const ac=await browser.newContext({serviceWorkers:process.env.CHROMIUM_PATH?'block':'allow'}),bc=await second.newContext({serviceWorkers:process.env.CHROMIUM_PATH?'block':'allow'});const a=await ac.newPage(),b=await bc.newPage();
 for(const page of [a,b])await page.addInitScript(()=>{const Original=window.RTCPeerConnection;window.__pcs=[];window.RTCPeerConnection=class extends Original{constructor(c){super(c);window.__pcs.push(this);}};});
 for(const page of [a,b]){
  const signer=Wallet.createRandom();await page.exposeFunction('testWalletSign',message=>signer.signMessage(message));
  await page.route('**/wallet.js',route=>route.fulfill({contentType:'text/javascript',body:`export async function walletProof(id,mode){window.testWalletMode=mode;const r=await fetch('/api/wallet/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,address:'${signer.address}'})});const {message}=await r.json();return {message,signature:await window.testWalletSign(message)};}`}));
 }
 const errors=[];a.on('pageerror',e=>errors.push(e.message));b.on('pageerror',e=>errors.push(e.message));
 for(const [page,name] of [[a,'Alice'],[b,'Bob']]){await page.goto('/');await page.locator('#name').fill(name);await page.locator('#password').fill('correct horse battery staple');await page.locator(name==='Alice'?'#create-form [data-wallet=metamask]':'#create-form .primary').click();await expect(page.locator('#identity-dialog')).toBeVisible();}
 expect(await a.evaluate(()=>window.testWalletMode)).toBe('metamask');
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
  try{await expect(a.locator('#call-status')).toHaveText('Connected',{timeout:30000});}catch(e){for(const page of [a,b])console.log(await page.evaluate(()=>({notice:document.getElementById('notice').textContent,pcs:window.__pcs.map(p=>({state:p.connectionState,ice:p.iceConnectionState,signal:p.signalingState,local:!!p.localDescription,remote:!!p.remoteDescription}))})));throw e;}await expect(b.locator('#call-status')).toHaveText('Connected',{timeout:30000});
  for(const page of [a,b])expect(await page.locator('#remote-video').evaluate(el=>el.srcObject.getTracks().map(t=>t.kind))).toContain('audio');
  if(button==='video-call')for(const page of [a,b])await expect.poll(()=>page.locator('#remote-video').evaluate(el=>el.videoWidth)).toBeGreaterThan(0);
  // Verify transport carries media in both directions, not only SDP/ICE success.
  for(const page of [a,b])for(const kind of button==='video-call'?['audio','video']:['audio']){
   await expect.poll(()=>page.evaluate(async kind=>{
    const pc=window.__pcs.findLast(p=>p.connectionState==='connected');
    if(!pc)return 0;
    const reports=Array.from((await pc.getStats()).values());
    return reports.filter(s=>s.type==='inbound-rtp' && s.kind===kind).reduce((n,s)=>n+(s.bytesReceived||0),0);
   },kind),{timeout:15000,message:`Remote ${kind} packets must arrive`}).toBeGreaterThan(0);
  }
  await a.locator('#mute').click();await expect(a.locator('#mute')).toHaveText('Unmute microphone');
  await a.locator('#hangup').click();await expect(b.locator('#call-dialog')).not.toBeVisible();
 }
 await a.locator('#settings').click();await a.locator('#lock').click();await expect(a.locator('#unlock-form')).toBeVisible();await a.locator('#unlock-password').fill('correct horse battery staple');await a.locator('#unlock-form button').first().click();await a.locator('.contact').click();await expect(a.locator('#messages')).toContainText('Hello from Alice');
 expect(errors).toEqual([]);await ac.close();await bc.close();if(second!==browser)await second.close();
});
test('mobile entry fits viewport',async({page})=>{await page.setViewportSize({width:390,height:844});await page.goto('/');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);await expect(page.locator('#create-form')).toBeVisible();});
