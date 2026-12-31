import {walletAuth} from './wallet-auth.js';
import * as OTPAuth from 'otpauth';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const hash = value => createHash('sha256').update(value).digest('hex');
const idFor = pub => 'ct_' + createHash('sha256').update(Buffer.from(pub, 'base64')).digest('base64url');
const ID = /^ct_[A-Za-z0-9_-]{43}$/;
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const valid64 = (s, min, max) => typeof s === 'string' && s.length >= min && s.length <= max && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
// Direct calling is enabled by default. Set CALL_CONNECTION_MODE=relay to require IP shielding.
export function buildCallConfig({ mode=process.env.CALL_CONNECTION_MODE||'direct', turnUrls=process.env.TURN_URLS||'', turnSecret=process.env.TURN_SECRET||'', stunUrls=process.env.STUN_URLS||'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302' }={}) {
  if(!['direct','relay'].includes(mode))fail(503,'Invalid call connection mode');
  const urls=turnUrls.split(',').map(s=>s.trim()).filter(Boolean);
  const relayReady=urls.length>0&&turnSecret.length>0&&urls.every(u=>/^turns?:/.test(u));
  if(mode==='relay'&&!relayReady)fail(503,'Relay-only calling needs a configured TURN relay.');
  const iceServers=[];
  if(mode==='direct') {
    const stun=stunUrls.split(',').map(s=>s.trim()).filter(Boolean);
    if(stun.some(u=>!/^stuns?:/.test(u)))fail(503,'Invalid STUN configuration');
    if(stun.length)iceServers.push({urls:stun});
  }
  if(relayReady) {
    const username=`${Math.floor(Date.now()/1000)+3600}:${randomBytes(12).toString('hex')}`;
    const credential=createHmac('sha1',turnSecret).update(username).digest('base64');
    iceServers.push({urls,username,credential});
  }
  return {iceTransportPolicy:mode==='relay'?'relay':'all',iceServers,iceCandidatePoolSize:1};
}
export function createApp({ dataDir = process.env.DATA_DIR || './data', origin = process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:3000', secure = process.env.NODE_ENV === 'production' } = {}) {
  if (secure && !origin.startsWith('https://')) throw new Error('APP_ORIGIN must use HTTPS in production');
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(dataDir, 'chaty.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, pub TEXT NOT NULL, secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid TEXT REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS contacts(a TEXT REFERENCES users(id) ON DELETE CASCADE, b TEXT REFERENCES users(id) ON DELETE CASCADE, state TEXT NOT NULL, PRIMARY KEY(a,b));
    CREATE TABLE IF NOT EXISTS messages(seq INTEGER PRIMARY KEY AUTOINCREMENT, mid TEXT UNIQUE NOT NULL, sender TEXT REFERENCES users(id) ON DELETE CASCADE, recipient TEXT REFERENCES users(id) ON DELETE CASCADE, iv TEXT NOT NULL, body TEXT NOT NULL, kind TEXT NOT NULL, ttl INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS factors(uid TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, secret TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT -1);
    CREATE INDEX IF NOT EXISTS inbox ON messages(recipient,seq);
    CREATE INDEX IF NOT EXISTS outbox ON messages(sender,seq);`);
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], connectSrc: ["'self'",'https://*.walletconnect.com','https://*.walletconnect.org','wss://*.walletconnect.com','wss://*.walletconnect.org','https://*.reown.com'], imgSrc: ["'self'", 'blob:', 'data:', 'https://*.walletconnect.com', 'https://*.reown.com'], mediaSrc: ["'self'", 'blob:'], objectSrc: ["'none'"], frameSrc: ['https://verify.walletconnect.org'], frameAncestors: ["'none'"], upgradeInsecureRequests: secure ? [] : null } } }));
  app.use((_req,res,next) => { res.set('Permissions-Policy','camera=(self), microphone=(self), geolocation=()'); next(); });
  app.get('/api/status', (_req,res)=>res.json({preview:process.env.PREVIEW_MODE==='true'}));
  app.get('/healthz', (_req,res) => { db.prepare('SELECT 1').get(); res.json({ok:true}); });
  app.use('/api', (_req,res,next) => {res.set('Cache-Control','no-store'); next();});
  app.use('/api', (req,_res,next) => {
    if (!['GET','HEAD'].includes(req.method) && (req.get('origin') !== origin || !req.is('application/json'))) return next(Object.assign(new Error('Invalid request origin or content type'),{status:403}));
    next();
  });
  app.use('/api', rateLimit({ windowMs:60_000, limit:240, standardHeaders:'draft-8', legacyHeaders:false }));
  app.use(express.json({limit:'800kb'}));
  const authLimit = rateLimit({windowMs:15*60_000,limit:30,standardHeaders:'draft-8',legacyHeaders:false});
  function session(res,uid) {
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token),uid,Date.now()+12*3600_000);
    res.cookie('chaty_session',token,{httpOnly:true,secure,sameSite:'strict',maxAge:12*3600_000,path:'/'});
  }
  const wallet=walletAuth(db,origin);
  app.post('/api/wallet/challenge',rateLimit({windowMs:15*60_000,limit:60}),wallet.challenge);
  app.use(['/api/register','/api/login'],(req,res,next)=>{req.chatIdentity=req.originalUrl==='/api/register'?idFor(req.body.pub||''):req.body.id;next();},wallet.verify);
  app.post('/api/register',authLimit,(req,res) => {
    const {name,pub,secret}=req.body;
    if (typeof name!=='string' || !name.trim() || name.length>40 || !valid64(pub,88,88) || Buffer.from(pub,'base64').length!==65 || Buffer.from(pub,'base64')[0]!==4 || !SECRET.test(secret)) fail(400,'Invalid identity');
    const id=idFor(pub);
    if(db.prepare('SELECT id FROM users WHERE id=?').get(id)) fail(409,'Identity already registered');
    if(db.prepare('SELECT 1 FROM wallets WHERE address=?').get(req.walletAddress))fail(409,'Wallet already registered. Import your Chaty 2.0 recovery file.');
    db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id,name.trim(),pub,hash(secret));
    db.prepare('INSERT INTO wallets VALUES(?,?)').run(id,req.walletAddress);
    session(res,id);res.status(201).json({id,name:name.trim(),pub});
  });
  app.post('/api/login',authLimit,(req,res) => {
    const {id,secret}=req.body;
    if(typeof id!=='string'||typeof secret!=='string'||!ID.test(id)||!SECRET.test(secret)) fail(401,'Unable to unlock account');
    if(db.prepare('SELECT address FROM wallets WHERE uid=?').get(id)?.address!==req.walletAddress)fail(401,'Wallet does not match this identity');
    const user=db.prepare('SELECT * FROM users WHERE id=?').get(id);
    const candidate=Buffer.from(hash(secret),'hex');
    if(!timingSafeEqual(candidate,Buffer.from(user?.secret||'0'.repeat(64),'hex')) || !user) fail(401,'Unable to unlock account');
    const factor=db.prepare('SELECT * FROM factors WHERE uid=? AND enabled=1').get(id);
    if(factor&&!verifyFactor(factor,req.body.code))fail(401,'Authenticator code required or invalid');
    session(res,id); res.json({id:user.id,name:user.name,pub:user.pub});
  });
  app.use('/api',(req,_res,next) => {
    const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('chaty_session='))?.slice(14);
    const row=token && db.prepare('SELECT uid FROM sessions WHERE token=? AND expires>?').get(hash(token),Date.now());
    if(!row)return next(Object.assign(new Error('Unlock your account'),{status:401}));
    req.uid=row.uid;req.sessionHash=hash(token);next();
  });
  const blocked=(a,b)=>!!db.prepare("SELECT 1 FROM contacts WHERE ((a=? AND b=?) OR (a=? AND b=?)) AND state='blocked'").get(a,b,b,a);
  const accepted=(a,b)=>!blocked(a,b)&&!!db.prepare("SELECT 1 FROM contacts WHERE ((a=? AND b=?) OR (a=? AND b=?)) AND state='accepted'").get(a,b,b,a);
  function verifyFactor(factor,code){
    if(typeof code!=='string'||!/^\d{6}$/.test(code))return false;
    const otp=new OTPAuth.TOTP({secret:OTPAuth.Secret.fromBase32(factor.secret)});
    const delta=otp.validate({token:code,window:1});
    if(delta===null)return false;
    const step=Math.floor(Date.now()/30000)+delta;
    if(step<=factor.last)return false;
    db.prepare('UPDATE factors SET last=? WHERE uid=?').run(step,factor.uid);return true;
  }
  app.get('/api/2fa', (req,res)=>res.json({enabled:!!db.prepare('SELECT 1 FROM factors WHERE uid=? AND enabled=1').get(req.uid)}));
  app.post('/api/2fa/setup',authLimit,(req,res)=>{
    if(db.prepare('SELECT 1 FROM factors WHERE uid=? AND enabled=1').get(req.uid))fail(409,'Two-factor authentication already enabled');
    const otp=new OTPAuth.TOTP({issuer:'Chaty',label:req.uid,secret:new OTPAuth.Secret({size:20})});
    db.prepare('INSERT OR REPLACE INTO factors(uid,secret) VALUES(?,?)').run(req.uid,otp.secret.base32);
    res.json({secret:otp.secret.base32,uri:otp.toString()});
  });
  app.post('/api/2fa/enable',authLimit,(req,res)=>{
    const factor=db.prepare('SELECT * FROM factors WHERE uid=? AND enabled=0').get(req.uid);
    if(!factor||!verifyFactor(factor,req.body.code))fail(400,'Invalid authenticator code');
    db.prepare('UPDATE factors SET enabled=1 WHERE uid=?').run(req.uid);
    db.prepare('DELETE FROM sessions WHERE uid=? AND token<>?').run(req.uid,req.sessionHash);
    res.json({ok:true});
  });
  app.post('/api/2fa/disable',authLimit,(req,res)=>{
    const factor=db.prepare('SELECT * FROM factors WHERE uid=? AND enabled=1').get(req.uid);
    if(!factor||!verifyFactor(factor,req.body.code))fail(400,'Invalid authenticator code');
    db.prepare('DELETE FROM factors WHERE uid=?').run(req.uid);res.json({ok:true});
  });
  app.post('/api/logout',(req,res)=> {db.prepare('DELETE FROM sessions WHERE token=?').run(req.sessionHash);res.clearCookie('chaty_session',{path:'/',secure,httpOnly:true,sameSite:'strict'});res.json({ok:true});});
  app.get('/api/me',(req,res)=>res.json(db.prepare('SELECT id,name,pub FROM users WHERE id=?').get(req.uid)));
  app.get('/api/contacts',(req,res)=>res.json(db.prepare(`SELECT c.a,c.b,c.state,u.id,u.name,u.pub FROM contacts c JOIN users u ON u.id=CASE WHEN c.a=? THEN c.b ELSE c.a END WHERE c.a=? OR c.b=?`).all(req.uid,req.uid,req.uid).filter(c=>c.state!=='blocked'||c.a===req.uid)));
  app.post('/api/requests',(req,res)=> {
    const id=req.body.id;
    if(typeof id!=='string'||!ID.test(id)||id===req.uid)fail(400,'Enter a different, complete Chaty ID');
    if(!db.prepare('SELECT id FROM users WHERE id=?').get(id)||blocked(req.uid,id))fail(404,'Account unavailable');
    if(db.prepare('SELECT 1 FROM contacts WHERE (a=? AND b=?) OR (a=? AND b=?)').get(req.uid,id,id,req.uid))fail(409,'A request or contact already exists');
    if(db.prepare('SELECT count(*) AS n FROM contacts WHERE a=?').get(req.uid).n>=200)fail(429,'Contact limit reached');
    db.prepare("INSERT INTO contacts VALUES(?,?,'pending')").run(req.uid,id);res.status(201).json({ok:true});
  });
  app.post('/api/requests/:id/:action',(req,res)=> {
    const {id,action}=req.params;
    if(!ID.test(id)||!['accept','decline'].includes(action))fail(400,'Invalid request');
    const result=action==='accept'?db.prepare("UPDATE contacts SET state='accepted' WHERE a=? AND b=? AND state='pending'").run(id,req.uid):db.prepare("DELETE FROM contacts WHERE a=? AND b=? AND state='pending'").run(id,req.uid);
    if(!result.changes)fail(404,'Request not found');res.json({ok:true});
  });
  app.post('/api/contacts/:id/block',(req,res)=> {
    const {id}=req.params;if(!ID.test(id)||id===req.uid||!db.prepare('SELECT id FROM users WHERE id=?').get(id))fail(400,'Invalid contact');
    db.exec('BEGIN');try{
      db.prepare('DELETE FROM contacts WHERE (a=? AND b=?) OR (a=? AND b=?)').run(req.uid,id,id,req.uid);
      db.prepare("INSERT INTO contacts VALUES(?,?,'blocked')").run(req.uid,id);
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e;}res.json({ok:true});
  });
  app.get('/api/messages',(req,res)=> {
    const after=Number(req.query.after||0);
    if(!Number.isSafeInteger(after)||after<0)fail(400,'Invalid cursor');
    res.json(db.prepare('SELECT * FROM messages WHERE seq>? AND (sender=? OR recipient=?) AND expires>? ORDER BY seq LIMIT 100').all(after,req.uid,req.uid,Date.now()).filter(m=>!blocked(m.sender,m.recipient)));
  });
  app.post('/api/messages',(req,res)=> {
    const {recipient,mid,iv,body,kind,ttl}=req.body;
    if(typeof recipient!=='string'||!ID.test(recipient)||typeof mid!=='string'||!/^[a-f0-9-]{36}$/.test(mid)||!valid64(iv,16,16)||!valid64(body,24,720000)||!['chat','signal'].includes(kind)||![3600,86400,604800].includes(ttl))fail(400,'Invalid encrypted envelope');
    if(!accepted(req.uid,recipient))fail(403,'An accepted contact is required');
    if(db.prepare('SELECT mid FROM messages WHERE mid=?').get(mid))fail(409,'Duplicate message');
    const quota=db.prepare('SELECT coalesce(sum(length(body)),0) AS bytes FROM messages WHERE sender=?').get(req.uid).bytes;
    if(quota+body.length>20*1024*1024)fail(429,'Encrypted mailbox quota reached; wait for older messages to expire');
    const now=Date.now();const expires=now+(kind==='signal'?120:ttl)*1000;
    const result=db.prepare('INSERT INTO messages(mid,sender,recipient,iv,body,kind,ttl,created,expires) VALUES(?,?,?,?,?,?,?,?,?)').run(mid,req.uid,recipient,iv,body,kind,ttl,now,expires);
    res.status(201).json({seq:Number(result.lastInsertRowid),created:now,expires});
  });
  app.get('/api/call-config',(_req,res)=>res.json(buildCallConfig()));
  app.delete('/api/account',(req,res)=>{db.prepare('DELETE FROM users WHERE id=?').run(req.uid);res.clearCookie('chaty_session',{path:'/'});res.json({ok:true});});
  app.use(express.static(fileURLToPath(new URL('./public',import.meta.url)),{maxAge:0,etag:false}));
  app.use((err,_req,res,_next)=>res.status(err.status||500).json({error:err.status&&err.status<500?err.message:'Request failed'}));
  const cleanup=setInterval(()=> {db.prepare('DELETE FROM messages WHERE expires<?').run(Date.now());db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());},60_000);cleanup.unref();
  return {app,db,close(){clearInterval(cleanup);db.close();}};
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const service=createApp();const server=service.app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Chaty is listening'));
  process.on('SIGTERM',()=>server.close(()=>{service.close();process.exit(0);}));
}
