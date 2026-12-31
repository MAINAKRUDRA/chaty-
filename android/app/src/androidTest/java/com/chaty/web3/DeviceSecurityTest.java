package com.chaty.web3;
import android.net.Uri;
import android.content.Intent;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.Until;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class DeviceSecurityTest {
 @Test public void rejectsUntrustedOrigins(){
  assertTrue(MainActivity.trusted(Uri.parse(BuildConfig.APP_ORIGIN)));
  assertFalse(MainActivity.trusted(Uri.parse("http://chaty-2-web3.onrender.com")));
  assertFalse(MainActivity.trusted(Uri.parse("https://chaty-2-web3.onrender.com.attacker.invalid")));
  assertFalse(MainActivity.trusted(Uri.parse("https://attacker@chaty-2-web3.onrender.com")));
 }
 @Test public void metamaskLinkTargetsInstalledWallet(){
  assertEquals("io.metamask",MainActivity.externalIntent(Uri.parse("https://metamask.app.link/wc?uri=test")).getPackage());
  assertNull(MainActivity.externalIntent(Uri.parse("https://metamask.app.link.attacker.invalid")).getPackage());
  var context=InstrumentationRegistry.getInstrumentation().getTargetContext();
  context.startActivity(MainActivity.externalIntent(Uri.parse("https://metamask.app.link")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
  var device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
  assertTrue("Official MetaMask must open",device.wait(Until.hasObject(By.pkg("io.metamask")),30000));
 }
 @Test public void noScreenLockRequiresDeviceSecurity(){
  var context=InstrumentationRegistry.getInstrumentation().getTargetContext();
  context.startActivity(new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
  var device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
  assertTrue("App must fail closed when no device lock is set",device.wait(Until.hasObject(By.text("Device lock required")),15000));
 }
}
