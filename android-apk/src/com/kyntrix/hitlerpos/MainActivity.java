package com.kyntrix.hitlerpos;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.ServiceWorkerController;
import android.webkit.ServiceWorkerClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import java.io.OutputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/** Android shell for the customer-owned HTTPS POS. No credentials are bundled. */
public class MainActivity extends Activity {
    private static final String HOME = "https://hitler-pos.vercel.app/";
    private static final int PICK_FILE = 110, SAVE_FILE = 111, CAMERA = 112;
    private WebView web;
    private ProgressBar progress;
    private LinearLayout root;
    private View errorView;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest cameraRequest;
    private byte[] pendingDownload;

    private boolean trusted(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equals(uri.getScheme()) && "hitler-pos.vercel.app".equals(uri.getHost())
            && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private WebResourceResponse bundledPage(WebResourceRequest request) {
        if (!trusted(request.getUrl().toString()) || !"GET".equals(request.getMethod())) return null;
        String path = request.getUrl().getPath();
        if (path == null || path.contains("..")) return null;
        String asset;
        if ("/__android-start".equals(path)) asset = "web/android-start.html";
        else if ("/".equals(path) || "/index.html".equals(path)) asset = "web/index.html";
        else if (path.startsWith("/assets/") || "/icon.svg".equals(path) || "/manifest.json".equals(path)) asset = "web" + path;
        else return null;
        try {
            InputStream stream = getAssets().open(asset);
            String mime = asset.endsWith(".html") ? "text/html" : asset.endsWith(".js") ? "application/javascript"
                : asset.endsWith(".css") ? "text/css" : asset.endsWith(".svg") ? "image/svg+xml"
                : asset.endsWith(".json") ? "application/json" : "application/octet-stream";
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream);
        } catch (Exception e) { return null; }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        // Keep content out of the system status and navigation bars, including newer Android.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            root.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(root);
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        root.addView(progress, new LinearLayout.LayoutParams(-1, 5));
        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(false);
        settings.setUserAgentString(settings.getUserAgentString() + " KyntrixAndroid/1.0");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebView.setWebContentsDebuggingEnabled(false);
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) { return bundledPage(request); }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) { return bundledPage(request); }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (!request.isForMainFrame()) return !trusted(url);
                if (trusted(url)) return false;
                if (request.hasGesture()) openExternal(url);
                return true;
            }
            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                progress.setVisibility(View.VISIBLE);
            }
            @Override public void onPageFinished(WebView view, String url) {
                progress.setVisibility(View.GONE);
                if (trusted(url)) {
                    installDocumentHooks();
                    if (errorView == null && "/".equals(Uri.parse(url).getPath())) {
                        view.evaluateJavascript("Boolean(window.__KYNTRIX_ANDROID_BUNDLED__ && document.getElementById('root') && document.getElementById('root').childElementCount)",
                            result -> android.util.Log.i("KyntrixPOS", "Bundled cloud client rendered: " + result));
                    }
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showOffline();
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
                showOffline();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) { progress.setProgress(value); }
            @Override public boolean onJsAlert(WebView view, String url, String text, JsResult result) {
                if (!trusted(url)) { result.cancel(); return true; }
                new AlertDialog.Builder(MainActivity.this).setTitle("Hitler Mens Wear POS")
                    .setMessage(text).setPositiveButton("OK",(dialog,which)->result.confirm())
                    .setOnCancelListener(dialog->result.cancel()).show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView view, String url, String text, JsResult result) {
                if (!trusted(url)) { result.cancel(); return true; }
                new AlertDialog.Builder(MainActivity.this).setTitle("Please confirm")
                    .setMessage(text).setPositiveButton("Confirm",(dialog,which)->result.confirm())
                    .setNegativeButton("Cancel",(dialog,which)->result.cancel())
                    .setOnCancelListener(dialog->result.cancel()).show();
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (!trusted(request.getOrigin().toString())) { request.deny(); return; }
                    boolean wantsCamera = false;
                    for (String resource : request.getResources())
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) wantsCamera = true;
                    if (!wantsCamera) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    else {
                        if (cameraRequest != null) cameraRequest.deny();
                        cameraRequest = request;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
                    }
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (cameraRequest == request) cameraRequest = null;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!trusted(view.getUrl())) return false;
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try { startActivityForResult(params.createIntent(), PICK_FILE); }
                catch (ActivityNotFoundException e) { fileCallback.onReceiveValue(null); fileCallback = null; message("No file picker is available."); }
                return true;
            }
            @Override public boolean onJsPrompt(WebView view, String url, String text, String value, JsPromptResult result) {
                // WebChromeClient supplies the initiating frame URL. Only our HTTPS origin may use these actions.
                if (!trusted(url) || !trusted(view.getUrl())) { result.cancel(); return true; }
                if ("KYNTRIX_PRINT".equals(text)) {
                    result.confirm("");
                    PrintManager manager = (PrintManager)getSystemService(PRINT_SERVICE);
                    manager.print("Hitler Mens Wear Invoice", web.createPrintDocumentAdapter("Invoice"), null);
                    return true;
                }
                if ("KYNTRIX_SAVE".equals(text)) {
                    result.confirm("");
                    try {
                        JSONObject data = new JSONObject(value);
                        String encoded = data.getString("data");
                        if (encoded.length() > 28 * 1024 * 1024) { message("File is too large. Download it in your browser."); return true; }
                        byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                        saveDocument(data.optString("name", "invoice.pdf"), data.optString("mime", "application/octet-stream"), bytes);
                    } catch (Exception e) { message("Unable to save this file. Please try again."); }
                    return true;
                }
                result.cancel();
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, mime, size) -> {
            if (!trusted(web.getUrl())) return;
            String name = URLUtil.guessFileName(url, disposition, mime);
            if (url.startsWith("blob:") || url.startsWith("data:")) downloadBlob(url, name);
            else if (trusted(url)) {
                try {
                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    request.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
                    request.addRequestHeader("User-Agent", agent);
                    request.setMimeType(mime);
                    request.setTitle(name);
                    request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                    ((DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
                    message("Download started.");
                } catch (Exception e) { message("Unable to start download."); }
            } else message("Open external downloads in your browser.");
        });
        // Upgrade static app files without touching the app's saved store data or login storage.
        web.loadUrl(HOME + "__android-start");
    }

    private void installDocumentHooks() {
        web.evaluateJavascript("(function(){if(window.__kyntrixAndroid)return;window.__kyntrixAndroid=true;"
            + "window.print=function(){window.prompt('KYNTRIX_PRINT','');};"
            + "window.__kyntrixSave=async function(url,name){try{const r=await fetch(url);const b=await r.blob();"
            + "if(b.size>20*1024*1024){alert('File too large. Please download in your browser.');return;}"
            + "const f=new FileReader();f.onload=function(){window.prompt('KYNTRIX_SAVE',JSON.stringify({name:name||'download',mime:b.type||'application/octet-stream',data:String(f.result).split(',')[1]}));};f.readAsDataURL(b);"
            + "}catch(e){alert('Download failed. Please try again.');}};"
            + "document.addEventListener('click',function(e){const a=e.target.closest&&e.target.closest('a');"
            + "if(a&&a.download&&(a.href.startsWith('blob:')||a.href.startsWith('data:'))){e.preventDefault();e.stopImmediatePropagation();window.__kyntrixSave(a.href,a.download);}},true);})();", null);
    }

    private void downloadBlob(String url, String name) {
        web.evaluateJavascript("window.__kyntrixSave&&window.__kyntrixSave(" + JSONObject.quote(url) + "," + JSONObject.quote(name) + ");", null);
    }

    private void saveDocument(String name, String mime, byte[] bytes) {
        if (pendingDownload != null) { message("Finish saving the current file first."); return; }
        pendingDownload = bytes;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime.isEmpty() ? "application/octet-stream" : mime);
        intent.putExtra(Intent.EXTRA_TITLE, name.replaceAll("[\\\\/\\r\\n]", "_"));
        try { startActivityForResult(intent, SAVE_FILE); }
        catch (ActivityNotFoundException e) { pendingDownload = null; message("No document picker is available."); }
    }

    private void openExternal(String url) {
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"mailto".equals(scheme) && !"tel".equals(scheme) && !"upi".equals(scheme)) {
            message("This link cannot be opened inside the app."); return;
        }
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
        catch (ActivityNotFoundException e) { message("No app is available to open this link."); }
    }

    private void showOffline() {
        android.util.Log.w("KyntrixPOS", "Connection unavailable; showing retry screen.");
        progress.setVisibility(View.GONE);
        if (errorView != null) return;
        web.setVisibility(View.GONE);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(android.view.Gravity.CENTER);
        panel.setPadding(36,36,36,36);
        TextView title = new TextView(this);
        title.setText("Hitler Mens Wear POS"); title.setTextSize(24); title.setTextColor(Color.rgb(6,78,59));
        TextView description = new TextView(this);
        description.setText("Unable to connect. Check your internet connection and try again.");
        description.setTextSize(16); description.setPadding(0,24,0,24); description.setGravity(17);
        Button retry = new Button(this); retry.setText("Try again");
        retry.setOnClickListener(v -> { root.removeView(errorView); errorView=null;web.setVisibility(View.VISIBLE);web.loadUrl(HOME); });
        panel.addView(title); panel.addView(description); panel.addView(retry);
        root.addView(panel, new LinearLayout.LayoutParams(-1,0,1)); errorView=panel;
    }

    private void message(String text) { Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }
    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request,permissions,results);
        if (request == CAMERA && cameraRequest != null) {
            if (results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED && trusted(web.getUrl()))
                cameraRequest.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else cameraRequest.deny();
            cameraRequest=null;
        }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if(request==PICK_FILE && fileCallback!=null){
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));fileCallback=null;
        }
        if(request==SAVE_FILE){
            if(result==RESULT_OK && data!=null && data.getData()!=null && pendingDownload!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData())){out.write(pendingDownload);message("File saved.");}
                catch(Exception e){message("Unable to save this file.");}
            }
            pendingDownload=null;
        }
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);web.saveState(out);}
    @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else new AlertDialog.Builder(this).setTitle("Close POS?").setMessage("Your saved store data stays on this device.").setNegativeButton("Stay",null).setPositiveButton("Close",(dialog,which)->finish()).show();}
    @Override protected void onPause(){super.onPause();web.onPause();CookieManager.getInstance().flush();}
    @Override protected void onResume(){super.onResume();if(web!=null)web.onResume();}
    @Override protected void onDestroy(){if(cameraRequest!=null)cameraRequest.deny();if(fileCallback!=null)fileCallback.onReceiveValue(null);web.destroy();super.onDestroy();}
}
