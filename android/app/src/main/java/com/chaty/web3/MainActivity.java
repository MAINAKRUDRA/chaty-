package com.chaty.web3;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.Button;
import android.widget.TextView;
import android.widget.Toast;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;

/** An HTTPS-only client for the Chaty preview. No contact, phone, SMS or storage access. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = BuildConfig.APP_ORIGIN;
    private static final int PICK_FILE=101, SAVE_FILE=102, MEDIA_PERMISSION=103;
    private WebView web;
    private LinearLayout root;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest mediaRequest;
    private byte[] exportBytes;
    private boolean errorShown;
    private boolean unlocked;
    private static final int UNLOCK_DEVICE=104;

    static boolean trusted(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && Uri.parse(ORIGIN).getHost().equals(uri.getHost()) && (uri.getPort()==-1 || uri.getPort()==443) && uri.getUserInfo()==null;
    }
    static Intent externalIntent(Uri uri) {
        Intent intent=new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE);
        if ("https".equals(uri.getScheme()) && "metamask.app.link".equals(uri.getHost()) && uri.getUserInfo()==null && (uri.getPort()==-1 || uri.getPort()==443)) intent.setPackage("io.metamask");
        return intent;
    }
    private void openExternal(Uri uri) {
        Intent intent=externalIntent(uri);
        try { startActivity(intent); }
        catch(android.content.ActivityNotFoundException missing) {
            if(intent.getPackage()!=null) {
                intent.setPackage(null);
                try { startActivity(intent); } catch(android.content.ActivityNotFoundException absent) { tell("Install MetaMask or a browser to continue."); }
            } else tell("Install the selected wallet to continue.");
        }
    }
    private void tell(String text) { Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,WindowManager.LayoutParams.FLAG_SECURE);
        root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(17,27,33));
        root.setOnApplyWindowInsetsListener((view,insets)->{view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
        setContentView(root);web=new WebView(this);web.setBackgroundColor(Color.rgb(17,27,33));
        root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSupportMultipleWindows(false);settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSafeBrowsingEnabled(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                if(trusted(request.getUrl()))return false;
                String scheme=request.getUrl().getScheme();
                if(request.isForMainFrame() && request.hasGesture() && Arrays.asList("wc","metamask","trust","rainbow","zerion","coinbasewallet").contains(scheme)){
                    openExternal(request.getUrl());
                    return true;
                }
                if(request.isForMainFrame() && "https".equals(request.getUrl().getScheme())) {
                    openExternal(request.getUrl());
                }
                return true;
            }
            @Override public void onReceivedSslError(WebView view,SslErrorHandler handler,SslError error){handler.cancel();showError("A secure connection could not be verified. Please try again later.");}
            @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){if(request.isForMainFrame())showError("Chaty could not connect. Check your internet connection. The free server may need a moment to wake up.");}
            @Override public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse response){if(request.isForMainFrame())showError("The Chaty service is temporarily unavailable. Please retry.");}
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl()))){callback.onReceiveValue(null);return true;}
                if(fileCallback!=null)fileCallback.onReceiveValue(null);fileCallback=callback;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,false);
                try{startActivityForResult(intent,PICK_FILE);}catch(Exception error){fileCallback.onReceiveValue(null);fileCallback=null;tell("File picker is unavailable.");}
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request){runOnUiThread(()->askMedia(request));}
            @Override public void onPermissionRequestCanceled(PermissionRequest request){if(mediaRequest==request)mediaRequest=null;}
        });
        if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web,"chatyDownloads",Collections.singleton(ORIGIN),(view,message,sourceOrigin,isMainFrame,reply)->{
                if(!isMainFrame || !trusted(sourceOrigin) || !trusted(Uri.parse(view.getUrl()==null?"":view.getUrl())))return;
                try{
                    String input=message.getData();if(input==null || input.length()>800000)throw new Exception();
                    JSONObject data=new JSONObject(input);if(!"download".equals(data.getString("type")))return;
                    if(exportBytes!=null){tell("Finish the current file save first.");return;}
                    byte[] bytes=Base64.decode(data.getString("data"),Base64.DEFAULT);if(bytes.length>600000)throw new Exception();
                    String name=data.optString("name","chaty-file").replaceAll("[^a-zA-Z0-9._-]","_");if(name.isEmpty())name="chaty-file";if(name.length()>120)name=name.substring(0,120);
                    Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name);
                    exportBytes=bytes;startActivityForResult(intent,SAVE_FILE);
                }catch(Exception error){exportBytes=null;tell("This file could not be saved.");}
            });
        } else {
            new AlertDialog.Builder(this).setTitle("Update Android System WebView").setMessage("Encrypted recovery export needs a newer Android System WebView. Update it before creating an account, or use Chaty in your browser.").setPositiveButton("Open browser",(d,w)->{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(ORIGIN)));finish();}).setCancelable(false).show();
            return;
        }
        web.setVisibility(View.INVISIBLE);web.loadUrl(ORIGIN);
    }
    @Override protected void onResume(){
        super.onResume();
        if(web==null || unlocked)return;
        web.setVisibility(View.INVISIBLE);
        android.app.KeyguardManager km=(android.app.KeyguardManager)getSystemService(KEYGUARD_SERVICE);
        if(!km.isDeviceSecure()){
            new AlertDialog.Builder(this).setTitle("Device lock required").setMessage("Set a fingerprint or screen lock in Android settings to protect Chaty.").setPositiveButton("Settings",(d,w)->{startActivity(new Intent(android.provider.Settings.ACTION_SECURITY_SETTINGS));}).setNegativeButton("Close",(d,w)->finish()).setCancelable(false).show();return;
        }
        if(android.os.Build.VERSION.SDK_INT>=28){
            new android.hardware.biometrics.BiometricPrompt.Builder(this).setTitle("Unlock Chaty").setNegativeButton("Use screen lock",getMainExecutor(),(d,w)->startActivityForResult(km.createConfirmDeviceCredentialIntent("Unlock Chaty","Confirm your device lock"),UNLOCK_DEVICE)).build().authenticate(new android.os.CancellationSignal(),getMainExecutor(),new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback(){
                @Override public void onAuthenticationSucceeded(android.hardware.biometrics.BiometricPrompt.AuthenticationResult result){unlocked=true;web.setVisibility(View.VISIBLE);}
                @Override public void onAuthenticationError(int code,CharSequence message){if(code!=android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED)startActivityForResult(km.createConfirmDeviceCredentialIntent("Unlock Chaty","Confirm your device lock"),UNLOCK_DEVICE);else finish();}
            });
        }else startActivityForResult(km.createConfirmDeviceCredentialIntent("Unlock Chaty","Confirm your device lock"),UNLOCK_DEVICE);
    }
    private void showError(String message){
        if(errorShown || isFinishing())return;errorShown=true;web.setVisibility(View.GONE);
        LinearLayout error=new LinearLayout(this);error.setOrientation(LinearLayout.VERTICAL);error.setPadding(32,64,32,32);
        TextView label=new TextView(this);label.setTextColor(Color.WHITE);label.setTextSize(18);label.setText(message);error.addView(label);
        Button retry=new Button(this);retry.setText(R.string.retry_chaty);error.addView(retry);root.addView(error);
        retry.setOnClickListener(v->{root.removeView(error);errorShown=false;web.setVisibility(View.VISIBLE);web.loadUrl(ORIGIN);});
    }
    private void askMedia(PermissionRequest request){
        if(!trusted(request.getOrigin()) || mediaRequest!=null){request.deny();return;}
        for(String resource:request.getResources())if(!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)&&!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)){request.deny();return;}
        mediaRequest=request;
        new AlertDialog.Builder(this).setTitle("Allow this Chaty call?").setMessage("Chaty needs your microphone or camera for the call you chose. Access stops when you leave the app.")
            .setPositiveButton("Continue",(dialog,which)->{
                if(mediaRequest!=request)return;
                ArrayList<String> permissions=new ArrayList<>();
                for(String resource:request.getResources()){
                    String p=PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)?Manifest.permission.RECORD_AUDIO:Manifest.permission.CAMERA;
                    if(checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED)permissions.add(p);
                }
                if(permissions.isEmpty())completeMedia();else requestPermissions(permissions.toArray(new String[0]),MEDIA_PERMISSION);
            }).setNegativeButton("Cancel",(d,w)->{request.deny();mediaRequest=null;}).setOnCancelListener(d->{request.deny();mediaRequest=null;}).show();
    }
    private void completeMedia(){
        PermissionRequest request=mediaRequest;mediaRequest=null;if(request==null)return;
        if(!trusted(request.getOrigin())||!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl()))){request.deny();return;}
        for(String resource:request.getResources()){
            String p=PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)?Manifest.permission.RECORD_AUDIO:Manifest.permission.CAMERA;
            if(checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED){request.deny();return;}
        }
        request.grant(request.getResources());
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){super.onRequestPermissionsResult(code,permissions,results);if(code==MEDIA_PERMISSION)completeMedia();}
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==UNLOCK_DEVICE){unlocked=result==RESULT_OK;if(unlocked)web.setVisibility(View.VISIBLE);else finish();}
        if(code==PICK_FILE && fileCallback!=null){fileCallback.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);fileCallback=null;}
        if(code==SAVE_FILE){
            byte[] bytes=exportBytes;exportBytes=null;
            if(result==RESULT_OK&&data!=null&&data.getData()!=null&&bytes!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData())){if(out==null)throw new Exception();out.write(bytes);tell("File saved.");}catch(Exception error){tell("File could not be saved.");}
            }
            if(bytes!=null)Arrays.fill(bytes,(byte)0);
        }
    }
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onStop(){
        unlocked=false;if(web!=null)web.setVisibility(View.INVISIBLE);
        if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('chaty-native-background'))",null);
        if(mediaRequest!=null){mediaRequest.deny();mediaRequest=null;}super.onStop();
    }
    @Override protected void onDestroy(){
        if(fileCallback!=null)fileCallback.onReceiveValue(null);
        if(exportBytes!=null)Arrays.fill(exportBytes,(byte)0);
        if(web!=null){web.stopLoading();root.removeView(web);web.destroy();}super.onDestroy();
    }
}
