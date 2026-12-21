/**
 * File: android-app/src/in/squadwar/app/MainActivity.java
 * Kya Kam Hai (Job): Native Android WebView MainActivity wrapping Squad War PWA into an installable APK.
 * Features Controlled: Edge-to-edge WindowInsets for Android 6-15+, dark status/nav bars & swipe back.
 * Handles file picker intents (dispute screenshots/avatars), external link intents & WebChrome progress.
 * Configures persistent login cookies, hardware acceleration, zoom lock & strict HTTPS origin boundaries.
 * Package in.squadwar.app | Compiled & signed by android-app/build-apk.sh.
 * Preserves native-like navigation & pull/gesture UX cleanly inside the WebView container.
 */

package in.squadwar.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://squad-war-wheat.vercel.app/en";
    private static final String APP_HOST = "squad-war-wheat.vercel.app";
    private static final int FILE_CHOOSER_REQ = 4101;

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.parseColor("#08090F"));
        window.setNavigationBarColor(Color.parseColor("#08090F"));
        if (Build.VERSION.SDK_INT >= 29) {
            window.setNavigationBarContrastEnforced(false);
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#08090F"));

        // Handle system bars, notch/display cutouts, and keyboard insets on Android 6-15+
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets sysBars = insets.getInsets(
                        WindowInsets.Type.systemBars()
                                | WindowInsets.Type.displayCutout()
                                | WindowInsets.Type.ime()
                );
                v.setPadding(sysBars.left, sysBars.top, sysBars.right, sysBars.bottom);
            } else {
                v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom()
                );
            }
            return insets;
        });

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#08090F"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        FrameLayout.LayoutParams pbParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                6
        );

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        root.addView(progressBar, pbParams);
        setContentView(root);
        root.requestApplyInsets();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(true);

        // Harden file/content URI isolation inside WebView
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        if (Build.VERSION.SDK_INT >= 26) {
            settings.setSafeBrowsingEnabled(true);
        }

        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null) {
            settings.setUserAgentString(defaultUa.replace("; wv)", ")"));
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress < 100) {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                } else {
                    progressBar.setVisibility(View.GONE);
                }
            }

            @Override
            public boolean onCreateWindow(
                    WebView view,
                    boolean isDialog,
                    boolean isUserGesture,
                    Message resultMsg
            ) {
                WebView.HitTestResult result = view.getHitTestResult();
                String targetUrl = result != null ? result.getExtra() : null;
                if (targetUrl != null && (targetUrl.startsWith("https://") || targetUrl.startsWith("http://"))) {
                    openUriSafely(Uri.parse(targetUrl));
                    return false;
                }
                return false;
            }

            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();

                if ("https".equals(scheme)) {
                    boolean inAppHost = host.equals(APP_HOST)
                            || host.endsWith(".supabase.co")
                            || host.endsWith("challenges.cloudflare.com")
                            || host.endsWith("accounts.google.com")
                            || host.endsWith("gstatic.com");
                    if (inAppHost) {
                        return false;
                    }
                    openUriSafely(uri);
                    return true;
                }

                // Never load cleartext http:// or non-HTTPS schemes directly inside app WebView
                if ("upi".equals(scheme) || "intent".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme) || "http".equals(scheme)) {
                    openUriSafely(uri);
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    String offlineHtml = "<!doctype html><html><body style='margin:0;background:#08090F;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center'>"
                            + "<div><h2 style='color:#fbbf24;margin:0 0 8px'>Squad War Offline</h2>"
                            + "<p style='color:#94a3b8;font-size:14px;margin:0 0 20px'>Check your internet connection and tap Retry.</p>"
                            + "<a href='" + HOME_URL + "' style='display:inline-block;padding:12px 24px;border-radius:10px;background:#f59e0b;color:#08090F;font-weight:700;text-decoration:none'>Retry Connection</a>"
                            + "</div></body></html>";
                    view.loadDataWithBaseURL(HOME_URL, offlineHtml, "text/html", "utf-8", null);
                }
            }
        });

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    new OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            if (webView != null && webView.canGoBack()) {
                                webView.goBack();
                            } else {
                                finish();
                            }
                        }
                    }
            );
        }

        String initialUrl = HOME_URL;
        Intent launchIntent = getIntent();
        if (launchIntent != null && launchIntent.getData() != null) {
            Uri data = launchIntent.getData();
            if ("https".equalsIgnoreCase(data.getScheme()) && APP_HOST.equalsIgnoreCase(data.getHost())) {
                initialUrl = data.toString();
            }
        }
        webView.loadUrl(initialUrl);
    }

    private void openUriSafely(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.getData() != null && webView != null) {
            Uri data = intent.getData();
            if ("https".equalsIgnoreCase(data.getScheme()) && APP_HOST.equalsIgnoreCase(data.getHost())) {
                webView.loadUrl(data.toString());
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQ && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }
}
