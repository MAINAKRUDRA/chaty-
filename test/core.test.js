import {Wallet} from 'ethers';
import {createHash} from 'node:crypto';
const testWallets=new Map();
import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp,buildCallConfig} from '../server.js';
import {createIdentity,lockVault,unlockVault,seal,open} from '../public/crypto.js';
const directory=mkdtempSync(join(tmpdir(),'chaty-'));
let service,server,base;
before(async()=>{service=createApp({dataDir:directory,origin:'http://localhost:3000',secure:false});server=service.app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;});
after(async()=>{await new Promise(r=>server.close(r));service.close();rmSync(directory,{recursive:true,force:true});});
async function request(path,method='GET',body,cookie,origin='http://localhost:3000'){if(['/register','/login'].includes(path)&&body){const id=body.id||'ct_'+createHash('sha256').update(Buffer.from(body.pub,'base64')).digest('base64url');if(!testWallets.has(id))testWallets.set(id,Wallet.createRandom());const w=testWallets.get(id);const challenge=await fetch(base+'/api/wallet/challenge',{method:'POST',headers:{'Content-Type':'application/json',origin:'http://localhost:3000'},body:JSON.stringify({id,address:w.address})});const data=await challenge.json();if(data.message)body={...body,walletProof:{message:data.message,signature:await w.signMessage(data.message)}};}const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',origin,...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};}
async function user(name){const identity=await createIdentity();const result=await request('/register','POST',{name,pub:identity.pub,secret:identity.secret});assert.equal(result.status,201);assert.equal(result.body.id,identity.id);return {...identity,cookie:result.cookie};}
test('encrypted identity recovery round trip and wrong-passphrase rejection',async()=>{const a=await createIdentity();const vault=await lockVault(a,'a long recovery passphrase');assert.ok(!JSON.stringify(vault).includes(a.secret));assert.deepEqual(await unlockVault(vault,'a long recovery passphrase'),a);await assert.rejects(unlockVault(vault,'incorrect passphrase'));});
test('message round trip and recipient identity binding',async()=>{const a=await createIdentity(),b=await createIdentity(),c=await createIdentity();const m=await seal(a,b,{text:'hello',file:{name:'note.txt',data:'aGk='}});assert.deepEqual(await open(b,a,m),{text:'hello',file:{name:'note.txt',data:'aGk='}});await assert.rejects(open(c,a,m));await assert.rejects(seal(a,{...b,pub:c.pub},{text:'hello'}));});
test('account, consent, confidentiality, expiration, block and deletion integration',async()=>{
 const a=await user('Alice'),b=await user('Bob'),c=await user('Charlie');
 const m=await seal(a,b,{text:'private hello'});
 assert.equal((await request('/messages','POST',m,a.cookie)).status,403);
 assert.equal((await request('/requests','POST',{id:b.id},a.cookie)).status,201);
 assert.equal((await request('/requests/'+a.id+'/accept','POST',{},c.cookie)).status,404);
 assert.equal((await request('/requests/'+a.id+'/accept','POST',{},b.cookie)).status,200);
 assert.equal((await request('/messages','POST',m,a.cookie)).status,201);
 assert.equal((await request('/messages','POST',m,a.cookie)).status,409);
 const inbox=await request('/messages','GET',undefined,b.cookie);assert.equal(inbox.body.length,1);
 assert.equal((await open(b,a,inbox.body[0])).text,'private hello');
 assert.equal((await request('/messages','GET',undefined,c.cookie)).body.length,0);
 assert.ok(!JSON.stringify(service.db.prepare('SELECT * FROM messages').all()).includes('private hello'));
 assert.equal((await request('/messages','GET')).status,401);
 assert.equal((await request('/messages','POST',m,a.cookie,'https://elsewhere.test')).status,403);
 const config=await request('/call-config','GET',undefined,a.cookie);assert.equal(config.status,200);assert.equal(config.body.iceTransportPolicy,'all');assert.ok(config.body.iceServers.some(s=>s.urls.some(url=>url.startsWith('stun:'))));
 service.db.prepare('UPDATE messages SET expires=0').run();assert.equal((await request('/messages','GET',undefined,b.cookie)).body.length,0);
 assert.equal((await request('/contacts/'+a.id+'/block','POST',{},b.cookie)).status,200);
 assert.equal((await request('/messages','POST',await seal(a,b,{text:'blocked'}),a.cookie)).status,403);
 assert.equal((await request('/account','DELETE',{},a.cookie)).status,200);
 assert.equal((await request('/me','GET',undefined,a.cookie)).status,401);
});
test('login and logout enforce sessions; private secrets are not returned',async()=>{const u=await user('Dana');const bad=await request('/login','POST',{id:u.id,secret:'x'.repeat(43)});assert.equal(bad.status,401);const good=await request('/login','POST',{id:u.id,secret:u.secret});assert.equal(good.status,200);assert.equal(good.body.secret,undefined);assert.equal((await request('/logout','POST',{},good.cookie)).status,200);assert.equal((await request('/me','GET',undefined,good.cookie)).status,401);});
test('database persists across application reopen',()=>{const folder=mkdtempSync(join(tmpdir(),'chaty-reopen-'));let app=createApp({dataDir:folder});app.db.prepare('INSERT INTO users VALUES(?,?,?,?)').run('test-id','Test','public','hash');app.close();app=createApp({dataDir:folder});assert.equal(app.db.prepare('SELECT name FROM users WHERE id=?').get('test-id').name,'Test');app.close();rmSync(folder,{recursive:true,force:true});});

test('call modes allow direct connectivity and preserve optional relay-only policy',()=>{
 const direct=buildCallConfig({mode:'direct',turnUrls:'',turnSecret:''});assert.equal(direct.iceTransportPolicy,'all');assert.ok(direct.iceServers.length>0);
 assert.throws(()=>buildCallConfig({mode:'relay',turnUrls:'',turnSecret:''}),{status:503});
 const relay=buildCallConfig({mode:'relay',turnUrls:'turns:relay.example.test:5349',turnSecret:'test-only-secret'});
 assert.equal(relay.iceTransportPolicy,'relay');assert.equal(relay.iceServers.length,1);assert.ok(relay.iceServers[0].credential);assert.ok(!JSON.stringify(relay).includes('test-only-secret'));
 const fallback=buildCallConfig({mode:'direct',turnUrls:'turns:relay.example.test:5349',turnSecret:'test-only-secret'});assert.equal(fallback.iceServers.length,2);
 assert.throws(()=>buildCallConfig({mode:'invalid'}),{status:503});
});
test('two-factor enrollment, required login code and replay rejection',async()=>{
 const {TOTP,Secret}=await import('otpauth');const u=await user('Factor test');
 const setup=await request('/2fa/setup','POST',{},u.cookie);assert.equal(setup.status,200);
 const otp=new TOTP({secret:Secret.fromBase32(setup.body.secret)});const code=otp.generate();
 assert.equal((await request('/2fa/enable','POST',{code:'invalid'},u.cookie)).status,400);
 assert.equal((await request('/2fa/enable','POST',{code},u.cookie)).status,200);
 assert.equal((await request('/login','POST',{id:u.id,secret:u.secret})).status,401);
 assert.equal((await request('/login','POST',{id:u.id,secret:u.secret,code})).status,401);
 service.db.prepare('UPDATE factors SET last=-1 WHERE uid=?').run(u.id);
 assert.equal((await request('/login','POST',{id:u.id,secret:u.secret,code})).status,200);
 assert.equal((await request('/login','POST',{id:u.id,secret:u.secret,code})).status,401);
});
test('wallet login rejects missing proof and replayed signatures',async()=>{
 const u=await user('Wallet replay');const signer=testWallets.get(u.id);
 const headers={'Content-Type':'application/json',origin:'http://localhost:3000'};
 const challenge=await fetch(base+'/api/wallet/challenge',{method:'POST',headers,body:JSON.stringify({id:u.id,address:signer.address})});
 const {message}=await challenge.json();const walletProof={message,signature:await signer.signMessage(message)};
 const login=body=>fetch(base+'/api/login',{method:'POST',headers,body:JSON.stringify(body)});
 assert.equal((await login({id:u.id,secret:u.secret})).status,401);
 assert.equal((await login({id:u.id,secret:u.secret,walletProof})).status,200);
 assert.equal((await login({id:u.id,secret:u.secret,walletProof})).status,401);
});
