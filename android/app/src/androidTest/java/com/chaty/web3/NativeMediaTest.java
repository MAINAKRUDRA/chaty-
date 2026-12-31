package com.chaty.web3;

import android.content.Intent;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.Until;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.*;

/** Real WebView capture/permission and RTP loopback. Not a two-device network test. */
@RunWith(AndroidJUnit4.class)
public class NativeMediaTest {
 private void insCleanup(){InstrumentationRegistry.getInstrumentation().runOnMainSync(()->android.webkit.ServiceWorkerController.getInstance().setServiceWorkerClient(null));}
 @Test public void cameraMicrophoneAndRtpLoopback() throws Exception {
  var instrumentation=InstrumentationRegistry.getInstrumentation();
  var device=UiDevice.getInstance(instrumentation);
  var context=instrumentation.getTargetContext();
  MainActivity activity=null;
  String pin="246810";
  try {
   assertTrue(device.executeShellCommand("locksettings set-pin "+pin).contains("set to"));
   activity=(MainActivity)instrumentation.startActivitySync(new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
   var entry=device.wait(Until.findObject(By.clazz("android.widget.EditText")),20000);
   if(entry==null){var dump=new java.io.ByteArrayOutputStream();device.dumpWindowHierarchy(dump);System.out.println(dump.toString());}
   assertNotNull("Android credential prompt must appear",entry);
   entry.setText(pin);device.pressEnter();
   Thread.sleep(1000);
   var field=MainActivity.class.getDeclaredField("web");field.setAccessible(true);
   WebView web=(WebView)field.get(activity);
   String html="<html><body><h1>Native media test</h1><video id='a' autoplay playsinline muted></video><video id='b' autoplay playsinline muted></video><script>"+
    "window.result='pending';(async()=>{try{"+
    "await import('"+BuildConfig.APP_ORIGIN+"/wallet.js');"+
    "const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});"+
    "const config={iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}],iceCandidatePoolSize:1};const a=new RTCPeerConnection(config),b=new RTCPeerConnection(config);window.peers=[a,b];window.stream=stream;"+
    "const qa=[],qb=[];a.onicecandidate=e=>{if(e.candidate){if(b.remoteDescription)b.addIceCandidate(e.candidate);else qb.push(e.candidate)}};b.onicecandidate=e=>{if(e.candidate){if(a.remoteDescription)a.addIceCandidate(e.candidate);else qa.push(e.candidate)}};"+
    "a.ontrack=e=>document.getElementById('a').srcObject=e.streams[0];b.ontrack=e=>document.getElementById('b').srcObject=e.streams[0];"+
    "stream.getTracks().forEach(t=>{a.addTrack(t,stream);b.addTrack(t.clone(),stream)});"+
    "await a.setLocalDescription(await a.createOffer());await b.setRemoteDescription(a.localDescription);for(const c of qb)await b.addIceCandidate(c);await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription);for(const c of qa)await a.addIceCandidate(c);"+
    "const until=Date.now()+30000;while(Date.now()<until){let ok=true;for(const p of [a,b]){const s=Array.from((await p.getStats()).values());for(const kind of ['audio','video'])ok=ok&&s.some(r=>r.type==='inbound-rtp'&&(r.kind||r.mediaType)===kind&&r.bytesReceived>0)}if(ok&&document.getElementById('a').videoWidth>0&&document.getElementById('b').videoWidth>0){window.result='passed';break}await new Promise(r=>setTimeout(r,250))}if(window.result!=='passed'){const diagnostic=[];for(const p of [a,b])diagnostic.push({state:p.connectionState,ice:p.iceConnectionState,rtp:Array.from((await p.getStats()).values()).filter(r=>r.type==='inbound-rtp').map(r=>({kind:r.kind,mediaType:r.mediaType,bytes:r.bytesReceived,frames:r.framesDecoded}))});throw Error('RTP or decoded video missing: '+JSON.stringify({peers:diagnostic,widths:[document.getElementById('a').videoWidth,document.getElementById('b').videoWidth]}))};stream.getTracks().forEach(t=>t.stop());a.close();b.close();"+
    "}catch(e){window.result='failed: '+e.message;console.error(window.result)}})();</script></body></html>";
   instrumentation.runOnMainSync(()->{
    android.webkit.ServiceWorkerController.getInstance().setServiceWorkerClient(new android.webkit.ServiceWorkerClient(){
     @Override public android.webkit.WebResourceResponse shouldInterceptRequest(android.webkit.WebResourceRequest request){
      if(request.getUrl().toString().equals(BuildConfig.APP_ORIGIN+"/__native_media_test"))
       return new android.webkit.WebResourceResponse("text/html","UTF-8",new java.io.ByteArrayInputStream(html.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
      return null;
     }
    });
    web.setWebViewClient(new android.webkit.WebViewClient(){
     @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view,android.webkit.WebResourceRequest request){
      if(request.getUrl().toString().equals(BuildConfig.APP_ORIGIN+"/__native_media_test"))
       return new android.webkit.WebResourceResponse("text/html","UTF-8",new java.io.ByteArrayInputStream(html.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
      return null;
     }
    });
    web.loadUrl(BuildConfig.APP_ORIGIN+"/__native_media_test");
   });
   var consent=device.wait(Until.findObject(By.text(java.util.regex.Pattern.compile("(?i)continue"))),20000);
   if(consent==null){
    var dump=new java.io.ByteArrayOutputStream();device.dumpWindowHierarchy(dump);System.out.println(dump.toString());
    instrumentation.runOnMainSync(()->web.evaluateJavascript("JSON.stringify({result:window.result,url:location.href,secure:isSecureContext})",value->System.out.println("Media diagnostic: "+value)));
    Thread.sleep(500);
   }
   assertNotNull("Chaty's media consent must appear",consent);consent.click();
   long end=System.currentTimeMillis()+55000;String result="pending";
   while(System.currentTimeMillis()<end){
    var permission=device.findObject(By.res("com.android.permissioncontroller","permission_allow_foreground_only_button"));
    if(permission!=null)permission.click();
    var latch=new CountDownLatch(1);var value=new AtomicReference<String>();
    instrumentation.runOnMainSync(()->web.evaluateJavascript("window.result",s->{value.set(s);latch.countDown();}));
    assertTrue(latch.await(5,TimeUnit.SECONDS));result=value.get();
    if(result!=null&&(result.contains("passed")||result.contains("failed:")))break;
    Thread.sleep(250);
   }
   if(!"\"passed\"".equals(result))instrumentation.runOnMainSync(()->System.out.println("Native WebView URL: "+web.getUrl()+" camera="+context.checkSelfPermission(android.Manifest.permission.CAMERA)+" microphone="+context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)));
   assertEquals("\"passed\"",result);
  } finally {
   insCleanup();
   if(activity!=null){MainActivity closing=activity;instrumentation.runOnMainSync(closing::finish);}
   device.executeShellCommand("locksettings clear --old "+pin);
  }
 }
}
