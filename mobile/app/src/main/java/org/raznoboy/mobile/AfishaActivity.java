package org.raznoboy.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

public class AfishaActivity extends Activity {
    private final Uri site = Uri.parse(BuildConfig.SITE_URL);
    private WebView afisha;

    @Override
    public void onCreate(Bundle previous) {
        super.onCreate(previous);
        afisha = new WebView(this);
        afisha.setBackgroundColor(Color.BLACK);
        afisha.getSettings().setJavaScriptEnabled(true);
        afisha.getSettings().setDomStorageEnabled(true);
        afisha.getSettings().setAllowFileAccess(false);
        afisha.getSettings().setAllowContentAccess(false);
        afisha.setWebChromeClient(new WebChromeClient());
        afisha.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri address = request.getUrl();
                if (!request.isForMainFrame() || sameOrigin(address)) return false;
                if ("https".equals(address.getScheme()) || "http".equals(address.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, address));
                    } catch (ActivityNotFoundException ignored) {
                        Toast.makeText(AfishaActivity.this, "Нет приложения для открытия ссылки", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
        });

        setContentView(afisha);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        if (previous == null || afisha.restoreState(previous) == null) afisha.loadUrl(site.toString());
    }

    private boolean sameOrigin(Uri address) {
        return site.getScheme().equalsIgnoreCase(address.getScheme())
                && site.getHost().equalsIgnoreCase(address.getHost())
                && port(site) == port(address);
    }

    private static int port(Uri address) {
        if (address.getPort() >= 0) return address.getPort();
        return "https".equalsIgnoreCase(address.getScheme()) ? 443 : 80;
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        afisha.saveState(state);
    }

    @Override
    public void onBackPressed() {
        goBack();
    }

    private void goBack() {
        if (afisha.canGoBack()) afisha.goBack();
        else finish();
    }
}
