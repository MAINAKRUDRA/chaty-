try {
  const response=await fetch('./release.json',{cache:'no-store'});
  if(!response.ok)throw new Error('Release metadata unavailable');
  const release=await response.json();
  document.getElementById('version').textContent=release.version;
  if(release.android?.status!=='released')throw new Error('The Android APK is not published yet. Use the web app for now.');
  const {file,sha256,bytes,certificateSha256}=release.android;
  if(!/^downloads\/chaty-[0-9.]+-preview\.apk$/.test(file)||!/^[a-f0-9]{64}$/.test(sha256)||!Number.isSafeInteger(bytes)||bytes<=0)throw new Error('Release details could not be verified.');
  const asset=await fetch(file,{method:'HEAD'});
  if(!asset.ok)throw new Error('The APK is temporarily unavailable. Use the web app for now.');
  const length=asset.headers.get('content-length');
  if(length!==null&&Number(length)!==bytes)throw new Error('APK size verification failed. Please use the web app.');
  const link=document.getElementById('apk-download');link.href=file;link.hidden=false;
  document.getElementById('apk-status').textContent='Signed preview · Version '+release.version;
  document.getElementById('apk-details').textContent='Android 8.0+ · '+(bytes/1024/1024).toFixed(2)+' MB · Internet required';
  document.getElementById('checksum').textContent=sha256;
  if(/^[a-f0-9]{64}$/.test(certificateSha256||''))document.getElementById('certificate').textContent='Signing certificate SHA-256: '+certificateSha256;
} catch(error) { document.getElementById('apk-status').textContent=error.message; }
