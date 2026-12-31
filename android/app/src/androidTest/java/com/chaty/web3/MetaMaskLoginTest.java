package com.chaty.web3;

import android.content.Intent;
import android.net.Uri;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

/** External integration: official MetaMask, disposable empty wallet, real SIWE. */
@RunWith(AndroidJUnit4.class)
public class MetaMaskLoginTest {
 private final android.app.Instrumentation ins=InstrumentationRegistry.getInstrumentation();
 private final UiDevice device=UiDevice.getInstance(ins);
 private String stage="start";
 private UiObject2 find(String id,long ms) throws Exception {
  long end=System.currentTimeMillis()+ms;
  do {var node=device.findObject(By.res(id));if(node==null)node=device.findObject(By.desc(id));if(node!=null)return node;Thread.sleep(200);}while(System.currentTimeMillis()<end);
  return null;
 }
 private void tap(String id) throws Exception {stage=id;var node=find(id,30000);assertNotNull("MetaMask stage missing: "+id,node);node.click();}
 private void optional(String id) throws Exception {var node=find(id,2500);if(node!=null)node.click();}
 private String eval(WebView web,String code) throws Exception {
  var out=new AtomicReference<String>();var latch=new CountDownLatch(1);
  ins.runOnMainSync(()->web.evaluateJavascript(code,s->{out.set(s);latch.countDown();}));
  assertTrue(latch.await(10,TimeUnit.SECONDS));return out.get();
 }
 private void waitJs(WebView web,String condition) throws Exception {
  long end=System.currentTimeMillis()+60000;
  do {if("true".equals(eval(web,condition)))return;Thread.sleep(500);}while(System.currentTimeMillis()<end);
  fail("Chaty stage timed out: "+stage+"; state="+eval(web,"JSON.stringify({notice:document.getElementById('notice')?.textContent,help:document.getElementById('wallet-help')?.textContent,linkVisible:!document.getElementById('metamask-open')?.hidden})"));
 }
 private void unlock() throws Exception {
  var pin=device.wait(Until.findObject(By.clazz("android.widget.EditText")),20000);
  assertNotNull("Device PIN prompt",pin);pin.setText("246810");device.pressEnter();Thread.sleep(1500);
 }
 @Test public void realWalletConnectionAndLoginSignature() throws Exception {
  var context=ins.getTargetContext();MainActivity activity=null;WebView web=null;
  try {
   androidx.test.uiautomator.Configurator.getInstance().setWaitForIdleTimeout(500);
   context.startActivity(MainActivity.externalIntent(Uri.parse("https://metamask.app.link")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
   optional("terms-of-use-scroll-end-arrow-button-id");
   optional("terms-of-use-checkbox");optional("terms-of-use-accept-button-id");
   tap("wallet-setup-screen-create-new-wallet-button-id");
   optional("terms-of-use-scroll-end-arrow-button-id");optional("terms-of-use-checkbox");optional("terms-of-use-accept-button-id");
   optional("onboarding-sheet-import-seed-button-id");
   stage="create disposable wallet password";
   String password="CiOnly!"+java.util.UUID.randomUUID();
   var first=find("create-password-first-input-field",30000);assertNotNull(stage,first);first.setText(password);
   var second=find("create-password-second-input-field",10000);assertNotNull(stage,second);second.setText(password);device.pressBack();
   tap("submit-button");optional("password-reset-warning-sheet-confirm-button");
   tap("remind-me-later-button");
   optional("skip-backup-text");optional("Skip-button");
   optional("optin-metrics-metrics-checkbox");tap("optin-metrics-continue-button-id");
   optional("notification-remind-later-button");optional("skip-backup-text");optional("Skip-button");
   stage="launch Chaty";device.executeShellCommand("locksettings set-pin 246810");
   activity=(MainActivity)ins.startActivitySync(new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));unlock();
   var field=MainActivity.class.getDeclaredField("web");field.setAccessible(true);web=(WebView)field.get(activity);
   stage="create Chaty identity";waitJs(web,"!!document.getElementById('create-form')");
   eval(web,"document.getElementById('name').value='CI disposable wallet';document.getElementById('password').value='CI-only disposable vault passphrase';document.getElementById('create-form').requestSubmit(document.querySelector('#create-form [data-wallet=metamask]'))");
   stage="WalletConnect pairing link";waitJs(web,"!document.getElementById('metamask-open').hidden");
   eval(web,"document.getElementById('metamask-open').click()");
   tap("connect-button");
   Thread.sleep(1500);
   var connectionState=new java.io.ByteArrayOutputStream();device.dumpWindowHierarchy(connectionState);System.out.println("Post-connect wallet UI: "+connectionState.toString());
   stage="return after pairing";context.startActivity(new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));unlock();
   stage="login signing link";waitJs(web,"!document.getElementById('metamask-open').hidden && document.getElementById('wallet-help').textContent.includes('sign')");
   eval(web,"document.getElementById('metamask-open').click()");
   stage="confirm SIWE login request";
   assertNotNull("Expected SIWE account information, not a transaction",find("siwe-signing-account-info",30000));
   tap("confirm-button");
   stage="verify Chaty login";context.startActivity(new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));unlock();
   waitJs(web,"document.getElementById('identity-dialog').open && document.getElementById('full-id').value.startsWith('ct_')");
  } finally {
   System.out.println("MetaMask integration final stage: "+stage);
   if(web!=null){try{eval(web,"fetch('/api/account',{method:'DELETE',headers:{'Content-Type':'application/json'},body:'{}'}).then(()=>localStorage.clear())");}catch(Exception ignored){}}
   if(activity!=null){MainActivity closing=activity;ins.runOnMainSync(closing::finish);}
   device.executeShellCommand("locksettings clear --old 246810");
  }
 }
}
