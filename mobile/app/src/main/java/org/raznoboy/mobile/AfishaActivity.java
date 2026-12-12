package org.raznoboy.mobile;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.Environment;
import android.webkit.CookieManager;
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
        afisha.setDownloadListener((url, agent, disposition, mime, size) -> downloadTicket(Uri.parse(url)));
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

    private void downloadTicket(Uri address) {
        String path = address.getPath();
        if (!sameOrigin(address) || path == null || !path.matches("/api/tickets/[1-9][0-9]{0,9}/pdf")) return;
        long number = Long.parseLong(address.getPathSegments().get(2));
        String filename = String.format(java.util.Locale.ROOT, "RZ-%06d.pdf", number);
        DownloadManager.Request request = new DownloadManager.Request(address)
                .setTitle(filename)
                .setMimeType("application/pdf")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        String cookie = CookieManager.getInstance().getCookie(address.toString());
        if (cookie != null) request.addRequestHeader("Cookie", cookie);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
            } else {
                request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, filename);
            }
            getSystemService(DownloadManager.class).enqueue(request);
            Toast.makeText(this, "Билет скачивается", Toast.LENGTH_SHORT).show();
        } catch (IllegalArgumentException | IllegalStateException | SecurityException ignored) {
            Toast.makeText(this, "Не удалось скачать билет", Toast.LENGTH_SHORT).show();
        }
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
