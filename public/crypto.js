const enc=new TextEncoder(),dec=new TextDecoder();
export const b64=bytes=> { let s='';for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);return btoa(s); };
export const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export const identityId=async pub=>'ct_'+b64(await crypto.subtle.digest('SHA-256',unb64(pub))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
export async function createIdentity(){
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey']);
  const pub=b64(await crypto.subtle.exportKey('raw',pair.publicKey));
  return {v:1,id:await identityId(pub),pub,privateKey:await crypto.subtle.exportKey('jwk',pair.privateKey),secret:b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')};
}
async function vaultKey(password,salt){
  const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function lockVault(identity,password){
  if(password.length<12)throw new Error('Use a vault passphrase with at least 12 characters.');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},await vaultKey(password,salt),enc.encode(JSON.stringify(identity)));
  return {v:1,salt:b64(salt),iv:b64(iv),body:b64(body)};
}
export async function unlockVault(vault,password){
  if(vault?.v!==1||typeof vault.body!=='string'||vault.body.length>16000||unb64(vault.salt).length!==16||unb64(vault.iv).length!==12)throw new Error('Invalid recovery file');
  const identity=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(vault.iv)},await vaultKey(password,unb64(vault.salt)),unb64(vault.body))));
  if(identity.v!==1||await identityId(identity.pub)!==identity.id)throw new Error('Invalid identity');
  const jwk=identity.privateKey;
  const publicKey=await crypto.subtle.importKey('jwk',{kty:jwk.kty,crv:jwk.crv,x:jwk.x,y:jwk.y},{name:'ECDH',namedCurve:'P-256'},true,[]);
  if(b64(await crypto.subtle.exportKey('raw',publicKey))!==identity.pub)throw new Error('Identity key mismatch');
  return identity;
}
async function shared(identity,contact){
  if(await identityId(contact.pub)!==contact.id)throw new Error('Contact identity verification failed.');
  const own=await crypto.subtle.importKey('jwk',identity.privateKey,{name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
  const other=await crypto.subtle.importKey('raw',unb64(contact.pub),{name:'ECDH',namedCurve:'P-256'},false,[]);
  return crypto.subtle.deriveKey({name:'ECDH',public:other},own,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const aad=m=>enc.encode(JSON.stringify(['chaty-v1',m.mid,m.sender,m.recipient,m.kind,m.ttl]));
export async function seal(identity,contact,payload,kind='chat',ttl=86400){
  const m={mid:crypto.randomUUID(),sender:identity.id,recipient:contact.id,kind,ttl};
  const iv=crypto.getRandomValues(new Uint8Array(12));
  return {...m,iv:b64(iv),body:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(m)},await shared(identity,contact),enc.encode(JSON.stringify(payload))))};
}
export async function open(identity,contact,m){
  if(!((m.sender===identity.id&&m.recipient===contact.id)||(m.recipient===identity.id&&m.sender===contact.id)))throw new Error('Wrong conversation');
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(m.iv),additionalData:aad(m)},await shared(identity,contact),unb64(m.body))));
}
