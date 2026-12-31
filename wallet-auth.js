import {SiweMessage,generateNonce} from 'siwe';
import {getAddress} from 'ethers';
export function walletAuth(db,origin){
 db.exec('CREATE TABLE IF NOT EXISTS wallet_challenges(nonce TEXT PRIMARY KEY, message TEXT NOT NULL, identity TEXT NOT NULL, expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS wallets(uid TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,address TEXT UNIQUE NOT NULL);');
 const domain=new URL(origin).host;
 return {
 challenge(req,res){
  const {address,id}=req.body;if(!/^ct_[A-Za-z0-9_-]{43}$/.test(id||''))return res.status(400).json({error:'Invalid chat identity'});
  let wallet;try{wallet=getAddress(address);}catch{return res.status(400).json({error:'Invalid wallet address'});}
  const nonce=generateNonce(),expires=Date.now()+300000;
  const message=new SiweMessage({domain,address:wallet,statement:'Sign in to Chaty 2.0. No transaction or token approval. Chat identity: '+id,uri:origin,version:'1',chainId:1,nonce,issuedAt:new Date().toISOString(),expirationTime:new Date(expires).toISOString()}).prepareMessage();
  db.prepare('DELETE FROM wallet_challenges WHERE expires<?').run(Date.now());
  db.prepare('INSERT INTO wallet_challenges VALUES(?,?,?,?)').run(nonce,message,id,expires);res.json({message});
 },
 async verify(req,res,next){
  try{
   const {message,signature}=req.body.walletProof||{};if(typeof message!=='string'||message.length>4096||typeof signature!=='string'||signature.length>512)throw Error();
   const parsed=new SiweMessage(message);const row=db.prepare('SELECT * FROM wallet_challenges WHERE nonce=?').get(parsed.nonce);
   if(!row||row.expires<Date.now()||row.message!==message||row.identity!==req.chatIdentity)throw Error();
   const verified=await parsed.verify({signature,domain,nonce:parsed.nonce});if(!verified.success)throw Error();
   if(!db.prepare('DELETE FROM wallet_challenges WHERE nonce=?').run(parsed.nonce).changes)throw Error();
   req.walletAddress=getAddress(parsed.address);next();
  }catch{res.status(401).json({error:'Wallet signature required, expired or invalid'});}
 }
 };
}
