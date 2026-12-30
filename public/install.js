if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
let promptEvent;
const install=document.getElementById('install-app');
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;install.hidden=false;});
install?.addEventListener('click',async()=>{if(!promptEvent)return;await promptEvent.prompt();await promptEvent.userChoice;promptEvent=null;install.hidden=true;});
window.addEventListener('appinstalled',()=>{if(install)install.hidden=true;});
