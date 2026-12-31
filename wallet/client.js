import {EthereumProvider} from '@walletconnect/ethereum-provider';
const projectId='6bf5db09ba03cb443c0c0eb61de17a5d';
let provider;
export async function walletProof(id){
 if(!provider)provider=await EthereumProvider.init({projectId,chains:[1],methods:['personal_sign'],optionalMethods:[],events:['accountsChanged','chainChanged'],showQrModal:true,metadata:{name:'Chaty 2.0',description:'Private off-chain chat. Sign-in only; no transactions.',url:location.origin,icons:[location.origin+'/icon.svg']}});
 if(!provider.session)await provider.connect();
 const address=provider.accounts[0];if(!address)throw Error('Connect a wallet to continue');
 const response=await fetch('/api/wallet/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address,id})});
 const result=await response.json();if(!response.ok)throw Error(result.error);
 const bytes=new TextEncoder().encode(result.message);const hex='0x'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const signature=await provider.request({method:'personal_sign',params:[hex,address]});
 return {message:result.message,signature};
}
