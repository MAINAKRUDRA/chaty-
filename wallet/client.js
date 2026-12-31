import {EthereumProvider} from '@walletconnect/ethereum-provider';
const projectId='6bf5db09ba03cb443c0c0eb61de17a5d';
let provider,providerMode;
function walletLink(uri){const link=document.getElementById("metamask-open");link.href="https://metamask.app.link/wc?uri="+encodeURIComponent(uri);link.hidden=false;document.getElementById("wallet-help").textContent="Tap Open MetaMask, approve the connection, then return here. No QR scan needed.";}
export async function walletProof(id,mode="walletconnect"){
 const direct=mode==="metamask";
 if(provider&&providerMode!==mode){await provider.disconnect();provider=undefined;}
 providerMode=mode;
 if(!provider)provider=await EthereumProvider.init({projectId,chains:[1],methods:['personal_sign'],optionalMethods:[],events:['accountsChanged','chainChanged'],showQrModal:!direct,metadata:{name:'Chaty 2.0',description:'Private off-chain chat. Sign-in only; no transactions.',url:location.origin,icons:[location.origin+'/icon.svg']}});
 const onUri=uri=>walletLink(uri);
 if(direct)provider.on('display_uri',onUri);
 try{if(!provider.session)await provider.connect();}finally{if(direct)provider.removeListener('display_uri',onUri);}
 document.getElementById('metamask-open').hidden=true;
 const address=provider.accounts[0];if(!address)throw Error('Connect a wallet to continue');
 const response=await fetch('/api/wallet/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address,id})});
 const result=await response.json();if(!response.ok)throw Error(result.error);
 const bytes=new TextEncoder().encode(result.message);const hex='0x'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const pending=provider.request({method:'personal_sign',params:[hex,address]});
 if(direct){const link=document.getElementById('metamask-open');link.href='https://metamask.app.link';link.hidden=false;document.getElementById('wallet-help').textContent='Open MetaMask to sign the Chaty login message, then return here.';}
 let signature;try{signature=await pending;}finally{document.getElementById('metamask-open').hidden=true;}
 document.getElementById('wallet-help').textContent='Wallet signature received.';
 return {message:result.message,signature};
}
