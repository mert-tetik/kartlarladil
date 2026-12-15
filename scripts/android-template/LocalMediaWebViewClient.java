package __PACKAGE__;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.SystemClock;
import android.os.Trace;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebResourceError;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ServiceWorkerClient;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.ByteArrayInputStream;
import java.io.FileNotFoundException;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

public final class LocalMediaWebViewClient extends WebViewClient {
    public interface PageCallback {
        void onPageCallback(String url, long callbackElapsedRealtimeMs);
    }

    private static final String TAG = "FoxiesDeckMedia";
    private static final boolean LOCAL_MEDIA_FALLBACK_DEBUG_MODE_ENABLED = true;
    private static final String LOCAL_MEDIA_LOCAL_HIT_EVENT = "foxiesdeck:native-media-local-hit";
    private static final String LOCAL_MEDIA_LOCAL_MISS_EVENT = "foxiesdeck:native-media-local-miss";
    private final Activity activity;
    private final NativeMediaStore mediaStore;
    private final PageCallback onPageStarted;
    private final PageCallback onPageCommitVisible;
    private final PageCallback onPageFinished;
    private final Set<String> loggedRemoteFallbacks = Collections.synchronizedSet(new HashSet<>());
    private final AtomicBoolean loggedFirstChestFrameHit = new AtomicBoolean(false);
    private final AtomicBoolean loggedFirstChestFrameMiss = new AtomicBoolean(false);
    private static final AtomicInteger nextViteAssetTraceCookie = new AtomicInteger(1000);
    private volatile WebView webView;
    private final AtomicReference<String> interceptedPackagedViteMainDocumentKey = new AtomicReference<>();
    private volatile String startedPackagedViteMainDocumentKey;
    private volatile boolean committedPackagedViteMainDocument;

    public LocalMediaWebViewClient(
            Activity activity,
            NativeMediaStore mediaStore,
            PageCallback onPageStarted,
            PageCallback onPageCommitVisible,
            PageCallback onPageFinished
    ) {
        this.activity = activity;
        this.mediaStore = mediaStore;
        this.onPageStarted = onPageStarted;
        this.onPageCommitVisible = onPageCommitVisible;
        this.onPageFinished = onPageFinished;
    }

    public void attachWebView(WebView view) {
        webView = view;
    }

    public ServiceWorkerClient createServiceWorkerClient() {
        return new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                WebView currentWebView = LocalMediaWebViewClient.this.webView;
                return intercept(
                        currentWebView,
                        request.getUrl(),
                        request.getRequestHeaders(),
                        request.getMethod(),
                        false
                );
            }
        };
    }

    @Override
    public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
        long callbackElapsedRealtimeMs = SystemClock.elapsedRealtime();
        if (isVitePocMode()) {
            String startedDocumentKey = mainDocumentKey(url);
            String interceptedDocumentKey = interceptedPackagedViteMainDocumentKey.getAndSet(null);
            boolean startedFromPackagedAsset = startedDocumentKey != null
                    && startedDocumentKey.equals(interceptedDocumentKey);
            startedPackagedViteMainDocumentKey = startedFromPackagedAsset ? startedDocumentKey : null;
            committedPackagedViteMainDocument = false;
            debugBridgeVerification("page_started path=" + safePath(url)
                    + " intercepted_match=" + startedFromPackagedAsset);
        }
        super.onPageStarted(view, url, favicon);
        if (onPageStarted != null) {
            view.post(() -> onPageStarted.onPageCallback(url, callbackElapsedRealtimeMs));
        }
    }

    @Override
    public void onPageCommitVisible(WebView view, String url) {
        long callbackElapsedRealtimeMs = SystemClock.elapsedRealtime();
        if (isVitePocMode()) {
            String committedDocumentKey = mainDocumentKey(url);
            String interceptedDocumentKey = interceptedPackagedViteMainDocumentKey.getAndSet(null);
            boolean interceptedBeforeStart = committedDocumentKey != null
                    && committedDocumentKey.equals(interceptedDocumentKey);
            boolean interceptedAtStart = committedDocumentKey != null
                    && committedDocumentKey.equals(startedPackagedViteMainDocumentKey);
            boolean allowedDocumentUrl = isVitePocCapabilityDocumentUrl(url);
            committedPackagedViteMainDocument = (interceptedBeforeStart || interceptedAtStart)
                    && allowedDocumentUrl;
            debugBridgeVerification("page_commit path=" + safePath(url)
                    + " intercepted_before_start=" + interceptedBeforeStart
                    + " intercepted_at_start=" + interceptedAtStart
                    + " allowed_document_url=" + allowedDocumentUrl
                    + " committed=" + committedPackagedViteMainDocument);
            startedPackagedViteMainDocumentKey = null;
        }
        super.onPageCommitVisible(view, url);
        if (onPageCommitVisible != null) {
            view.post(() -> onPageCommitVisible.onPageCallback(url, callbackElapsedRealtimeMs));
        }
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        long callbackElapsedRealtimeMs = SystemClock.elapsedRealtime();
        super.onPageFinished(view, url);
        if (onPageFinished != null) {
            view.post(() -> onPageFinished.onPageCallback(url, callbackElapsedRealtimeMs));
        }
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return handleNavigation(request.getUrl());
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, String url) {
        return handleNavigation(Uri.parse(url));
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return intercept(
                view,
                request.getUrl(),
                request.getRequestHeaders(),
                request.getMethod(),
                request.isForMainFrame()
        );
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
        return intercept(view, Uri.parse(url), null, "GET", false);
    }

    /**
     * Confirms that the current document was actually served from the APK's
     * packaged Vite assets, not merely that its URL resembles an app route.
     */
    public boolean isVerifiedPackagedVitePage(String url) {
        boolean viteMode = isVitePocMode();
        boolean allowedDocumentUrl = isVitePocUiDocumentUrl(url);
        boolean verified = viteMode && committedPackagedViteMainDocument && allowedDocumentUrl;
        if (!verified) {
            debugBridgeVerification("verify_failed path=" + safePath(url)
                    + " vite_mode=" + viteMode
                    + " committed=" + committedPackagedViteMainDocument
                    + " allowed_document_url=" + allowedDocumentUrl);
        }
        return verified;
    }

    /** Also accepts the one packaged, script-restricted startup preflight document. */
    public boolean isVerifiedPackagedViteCapabilityDocument(String url) {
        return isVitePocMode()
                && committedPackagedViteMainDocument
                && isVitePocCapabilityDocumentUrl(url);
    }

    @Override
    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        Uri failedUrl = request == null ? null : request.getUrl();
        if (isViteStartupFailureRequest(request)) {
            reportViteStartupFailure(failedUrl, error == null ? -1 : error.getErrorCode());
            return;
        }
        if (!isVitePocMode()
                && request != null
                && request.isForMainFrame()
                && failedUrl != null
                && isAppHost(failedUrl.getHost())
                && !isOfflineShellPath(failedUrl.getPath())
                && error != null
                && isConnectivityError(error.getErrorCode())) {
            Uri offlineUrl = new Uri.Builder()
                    .scheme("https")
                    .authority("www.foxiesdeck.com")
                    .path("/~offline")
                    .appendQueryParameter("returnTo", failedUrl.toString())
                    .build();
            view.post(() -> view.loadUrl(offlineUrl.toString()));
            return;
        }
        super.onReceivedError(view, request, error);
    }

    @Override
    public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
        if (isViteStartupFailureRequest(request)) {
            reportViteStartupFailure(
                    request.getUrl(),
                    errorResponse == null ? -1 : errorResponse.getStatusCode()
            );
        }
        super.onReceivedHttpError(view, request, errorResponse);
    }

    private boolean isViteStartupFailureRequest(WebResourceRequest request) {
        if (!isVitePocMode() || request == null || request.getUrl() == null
                || !"GET".equalsIgnoreCase(request.getMethod())) return false;

        Uri uri = request.getUrl();
        if (!isAppHost(uri.getHost())) return false;
        if (request.isForMainFrame()) return isVitePocUiDocumentUrl(uri.toString());

        String path = uri.getPath();
        if (path == null || !path.startsWith("/_vite-poc/assets/")) return false;
        String normalizedPath = path.toLowerCase(Locale.ROOT);
        return normalizedPath.endsWith(".js")
                || normalizedPath.endsWith(".mjs")
                || normalizedPath.endsWith(".css");
    }

    private void reportViteStartupFailure(Uri failedUrl, int statusOrErrorCode) {
        if (!(activity instanceof LauncherActivity)) return;
        String failedPath = failedUrl == null ? "" : failedUrl.getPath();
        ((LauncherActivity) activity).showVitePocStartupFailure(failedPath, statusOrErrorCode);
    }

    private WebResourceResponse intercept(
            WebView view,
            Uri uri,
            Map<String, String> requestHeaders,
            String requestMethod,
            boolean isMainFrame
    ) {
        if (uri == null) {
            return null;
        }

        boolean appHost = isAppHost(uri.getHost());
        if (isQaNetworkIsolatedBuild() && !appHost) {
            Log.i(TAG, "Blocked non-app network request in isolated QA package: " + safePath(uri.toString()));
            return qaNetworkBlockedResponse();
        }
        if (!appHost) return null;

        String requestedPath = uri.getPath();
        if (isQaNetworkIsolatedBuild() && (requestedPath == null
                || requestedPath.startsWith("/api/")
                || isViteServerAuthCallback(uri))) {
            Log.i(TAG, "Blocked uncaught API request in isolated QA package: " + safePath(uri.toString()));
            return qaNetworkBlockedResponse();
        }
        if (isVitePocMode()
                && "GET".equalsIgnoreCase(requestMethod)
                && isViteServerAuthCallback(uri)) {
            // OAuth/email verification must execute the existing server-side
            // callback, which only exchanges credentials and redirects. It is
            // not a remote UI route and must never be rewritten to the SPA.
            return null;
        }
        if (isVitePocMode() && "GET".equalsIgnoreCase(requestMethod)) {
            String vitePocMediaPath = resolveVitePocMediaPath(uri);
            if (vitePocMediaPath != null) {
                // Vite's configured base path prefixes some public/imported
                // media URLs. They are served by NativeMediaStore, not by the
                // hashed Vite bundle directory (publicDir copying is disabled).
                return openBundledMedia(view, uri, vitePocMediaPath, requestHeaders);
            }
        }
        if (isVitePocMode()
                && "GET".equalsIgnoreCase(requestMethod)
                && requestedPath != null
                && !requestedPath.startsWith("/_vite-poc/")
                && !"/_vite-poc".equals(requestedPath)
                && !requestedPath.startsWith("/api/")
                && !requestedPath.startsWith("/offline-shell/")
                && !"/~offline".equals(requestedPath)
                && !requestedPath.contains(".")) {
            String localPath = "/_vite-poc" + ("/".equals(requestedPath) ? "/" : requestedPath);
            return openVitePocAsset(uri.buildUpon().path(localPath).build(), "GET", isMainFrame);
        }

        WebResourceResponse vitePocResponse = openVitePocAsset(uri, requestMethod, isMainFrame);
        if (vitePocResponse != null) {
            return vitePocResponse;
        }

        WebResourceResponse offlineResponse = openOfflineShellAsset(uri.getPath());
        if (offlineResponse != null) {
            return offlineResponse;
        }

        // API traffic is the only same-origin network traffic the packaged
        // Android UI requires. Never fall through to remote Next.js HTML,
        // scripts, stylesheets, or missing app media in Vite mode.
        if (isVitePocMode() && uri.getPath() != null && uri.getPath().startsWith("/api/")) {
            return null;
        }

        String localPath = resolveLocalPath(uri);
        if (localPath == null) {
            if (isVitePocMode()) return vitePocNotFound("This resource is not available in the packaged Android app.");
            return null;
        }

        return openBundledMedia(view, uri, localPath, requestHeaders);
    }

    private WebResourceResponse openBundledMedia(
            WebView view,
            Uri uri,
            String localPath,
            Map<String, String> requestHeaders
    ) {
        // A media element uses this one-shot query parameter after a local
        // asset fails. Vite mode must never fall back to remote UI/media.
        if (uri.getQueryParameter("native-media-fallback") != null) {
            if (isVitePocMode()) return vitePocNotFound("Remote media fallback is disabled in the packaged Android app.");
            logRemoteFallback(view, localPath, "explicit remote media fallback");
            return null;
        }

        if (!mediaStore.contains(localPath)) {
            if (isVitePocMode()) return vitePocNotFound("Android Vite asset is not included in this build.");
            logRemoteFallback(view, localPath, "not in bundled media index");
            return null;
        }

        String range = getHeader(requestHeaders, "Range");
        NativeMediaStore.MediaResponse response = mediaStore.open(localPath, range);
        if (response == null) {
            if (isVitePocMode()) return vitePocNotFound("Bundled Android Vite media is unreadable.");
            logRemoteFallback(view, localPath, "bundled asset is not readable");
            return null;
        }

        if (LOCAL_MEDIA_FALLBACK_DEBUG_MODE_ENABLED
                && localPath.startsWith("/chests/opening-frames/")
                && loggedFirstChestFrameHit.compareAndSet(false, true)) {
            Log.i(TAG, "Serving bundled chest frame locally: " + localPath);
            notifyLocalMediaHit(view, localPath);
        }

        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Cache-Control", "public, max-age=31536000, immutable");
        headers.put("Accept-Ranges", "bytes");
        if (response.length >= 0) headers.put("Content-Length", String.valueOf(response.length));
        if (response.partial) {
            headers.put("Content-Range", "bytes " + response.start + "-" + response.end + "/" + response.totalLength);
        }

        InputStream data = response.stream;
        if (isVitePocMode() && isVitePocDiagnosticsEnabled()) {
            data = new TimedVitePocAssetInputStream(data, localPath);
        }
        return new WebResourceResponse(
                response.mimeType,
                "",
                response.partial ? 206 : 200,
                response.partial ? "Partial Content" : "OK",
                headers,
                data
        );
    }

    private WebResourceResponse openVitePocAsset(Uri uri, String requestMethod, boolean isMainFrame) {
        if (!isVitePocMode() || uri == null || !"GET".equalsIgnoreCase(requestMethod)) return null;
        String path = uri.getPath();
        if ("/_vite-poc/__migration_test_root_sw__.js".equals(path)
                && activity instanceof LauncherActivity
                && ((LauncherActivity) activity).isVitePocCdpEnabled()) {
            String worker = "self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));"
                    + "self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));"
                    + "self.addEventListener('fetch',event=>{if(event.request.mode==='navigate')"
                    + "event.respondWith(new Response('<!doctype html><title>Stale worker</title><main>Stale root worker response</main>',"
                    + "{headers:{'Content-Type':'text/html; charset=utf-8'}}));});";
            Map<String, String> headers = new LinkedHashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Service-Worker-Allowed", "/");
            headers.put("X-Content-Type-Options", "nosniff");
            return new WebResourceResponse(
                    "application/javascript",
                    "utf-8",
                    200,
                    "OK",
                    headers,
                    new ByteArrayInputStream(worker.getBytes(java.nio.charset.StandardCharsets.UTF_8))
            );
        }
        if ("/_vite-poc/__native_preflight__.html".equals(path)) {
            String html = ((LauncherActivity) activity).getVitePocServiceWorkerPreflightHtml();
            if (html == null) return vitePocNotFound("The local startup preflight is unavailable.");
            if (isMainFrame) {
                interceptedPackagedViteMainDocumentKey.set(mainDocumentKey(uri.toString()));
                debugBridgeVerification("local_preflight_intercepted path=" + path);
            }
            Map<String, String> headers = new LinkedHashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("X-Content-Type-Options", "nosniff");
            return new WebResourceResponse(
                    "text/html",
                    "utf-8",
                    200,
                    "OK",
                    headers,
                    new ByteArrayInputStream(html.getBytes(java.nio.charset.StandardCharsets.UTF_8))
            );
        }
        if ("/_vite-poc".equals(path)) path = "/_vite-poc/";
        if (path == null || !path.startsWith("/_vite-poc/")) return null;

        String relativePath = path.substring("/_vite-poc/".length());
        if (relativePath.isEmpty()) relativePath = "index.html";
        if (relativePath.contains("..") || relativePath.contains("\\") || relativePath.startsWith("/")) {
            return vitePocNotFound("Invalid local bundle path.");
        }

        // Client-side route reloads use the local app shell; hashed assets must
        // resolve to an exact packaged file and must never fall through to Vercel.
        if (!relativePath.contains(".")) relativePath = "index.html";
        String assetPath = "foxiesdeck-vite/" + relativePath;
        boolean profileEnabled = isVitePocDiagnosticsEnabled();
        long startedAtNanos = profileEnabled ? SystemClock.elapsedRealtimeNanos() : 0L;
        if (profileEnabled) Trace.beginSection("FD:VitePocAsset.open");
        try {
            InputStream input = activity.getAssets().open(assetPath);
            if (isMainFrame && "index.html".equals(relativePath)) {
                interceptedPackagedViteMainDocumentKey.set(mainDocumentKey(uri.toString()));
                debugBridgeVerification("local_main_intercepted path=" + path);
            }
            int availableBytes = profileEnabled ? input.available() : -1;
            Map<String, String> headers = new LinkedHashMap<>();
            headers.put("X-Content-Type-Options", "nosniff");
            if (relativePath.toLowerCase(Locale.ROOT).endsWith(".json.gzbin")) {
                headers.put("Content-Encoding", "gzip");
                if (availableBytes >= 0) headers.put("Content-Length", String.valueOf(availableBytes));
            }
            if ("index.html".equals(relativePath)) {
                String contentSecurityPolicy = isQaNetworkIsolatedBuild()
                        ? "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; "
                                + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                                + "font-src 'self' data:; connect-src 'self'; media-src 'self' blob:; "
                                + "frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"
                        : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
                                + "img-src 'self' data: blob: https:; font-src 'self' data:; "
                                + "connect-src 'self' https: wss:; media-src 'self' blob: https:; "
                                + "frame-src 'self'; object-src 'none'; base-uri 'self'";
                headers.put("Content-Security-Policy", contentSecurityPolicy);
            }
            headers.put("Cache-Control", "index.html".equals(relativePath)
                    ? "no-store"
                    : "public, max-age=31536000, immutable");
            if (profileEnabled) {
                Trace.endSection();
                Log.i(TAG, "stage=vite_poc_asset_open path=" + relativePath
                        + " elapsed_us=" + ((SystemClock.elapsedRealtimeNanos() - startedAtNanos) / 1_000L)
                        + " available_bytes=" + availableBytes);
            }
            InputStream responseStream = profileEnabled
                    ? new TimedVitePocAssetInputStream(input, relativePath)
                    : input;
            return new WebResourceResponse(vitePocMimeType(relativePath), vitePocEncoding(relativePath), 200, "OK", headers, responseStream);
        } catch (FileNotFoundException missingAsset) {
            if (profileEnabled) {
                Trace.endSection();
                Log.w(TAG, "stage=vite_poc_asset_missing path=" + relativePath
                        + " elapsed_us=" + ((SystemClock.elapsedRealtimeNanos() - startedAtNanos) / 1_000L));
            }
            return vitePocNotFound("Local Vite bundle asset is missing.");
        } catch (java.io.IOException readFailure) {
            if (profileEnabled) Trace.endSection();
            Log.e(TAG, "Unable to read local Vite bundle asset: " + assetPath, readFailure);
            return vitePocNotFound("Unable to read local Vite bundle asset.");
        }
    }

    private static WebResourceResponse vitePocNotFound(String message) {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        return new WebResourceResponse(
                "text/plain",
                "utf-8",
                404,
                "Not Found",
                headers,
                new ByteArrayInputStream(message.getBytes(java.nio.charset.StandardCharsets.UTF_8))
        );
    }

    private boolean isQaNetworkIsolatedBuild() {
        try {
            return activity.getResources().getBoolean(R.bool.qa_network_isolated);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private static WebResourceResponse qaNetworkBlockedResponse() {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Content-Security-Policy", "default-src 'none'");
        return new WebResourceResponse(
                "application/json",
                "utf-8",
                451,
                "Blocked by isolated FoxiesDeck QA build",
                headers,
                new ByteArrayInputStream("{\"error\":\"qa_network_blocked\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8))
        );
    }

    private static String vitePocMimeType(String path) {
        String normalized = path.toLowerCase(Locale.ROOT);
        if (normalized.endsWith(".html")) return "text/html";
        if (normalized.endsWith(".js")) return "text/javascript";
        if (normalized.endsWith(".css")) return "text/css";
        if (normalized.endsWith(".json.gzbin")) return "application/json";
        if (normalized.endsWith(".json")) return "application/json";
        if (normalized.endsWith(".map")) return "application/json";
        if (normalized.endsWith(".svg")) return "image/svg+xml";
        if (normalized.endsWith(".woff2")) return "font/woff2";
        if (normalized.endsWith(".woff")) return "font/woff";
        if (normalized.endsWith(".ttf")) return "font/ttf";
        if (normalized.endsWith(".webp")) return "image/webp";
        if (normalized.endsWith(".png")) return "image/png";
        if (normalized.endsWith(".jpg") || normalized.endsWith(".jpeg")) return "image/jpeg";
        return "application/octet-stream";
    }

    private static String vitePocEncoding(String path) {
        String normalized = path.toLowerCase(Locale.ROOT);
        return normalized.endsWith(".html") || normalized.endsWith(".js")
                || normalized.endsWith(".css") || normalized.endsWith(".json")
                || normalized.endsWith(".json.gzbin") || normalized.endsWith(".map")
                ? "utf-8"
                : null;
    }

    /** Measures WebView's actual APK-asset consumption, not just AssetManager.open(). */
    private static final class TimedVitePocAssetInputStream extends FilterInputStream {
        private final String path;
        private final long openedAtNanos = SystemClock.elapsedRealtimeNanos();
        private final int traceCookie = nextViteAssetTraceCookie.getAndIncrement();
        private long firstReadAtNanos;
        private long bytesRead;
        private long readCalls;
        private boolean finished;

        TimedVitePocAssetInputStream(InputStream input, String path) {
            super(input);
            this.path = path;
            Trace.beginAsyncSection("FD:VitePocAsset.stream:" + path, traceCookie);
            Log.i(TAG, "stage=vite_poc_asset_stream_started path=" + path);
        }

        @Override
        public int read() throws IOException {
            int value = super.read();
            recordRead(value < 0 ? 0 : 1, value < 0);
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            int count = super.read(buffer, offset, length);
            recordRead(Math.max(0, count), count < 0);
            return count;
        }

        @Override
        public void close() throws IOException {
            try {
                super.close();
            } finally {
                finish("closed");
            }
        }

        private void recordRead(int count, boolean eof) {
            long now = SystemClock.elapsedRealtimeNanos();
            if (count > 0 && firstReadAtNanos == 0L) firstReadAtNanos = now;
            bytesRead += count;
            readCalls += 1;
            if (eof) finish("eof");
        }

        private void finish(String status) {
            if (finished) return;
            finished = true;
            long now = SystemClock.elapsedRealtimeNanos();
            Trace.endAsyncSection("FD:VitePocAsset.stream:" + path, traceCookie);
            Log.i(TAG, "stage=vite_poc_asset_stream_finished path=" + path
                    + " status=" + status
                    + " bytes=" + bytesRead
                    + " read_calls=" + readCalls
                    + " first_byte_us=" + (firstReadAtNanos == 0L ? -1L : (firstReadAtNanos - openedAtNanos) / 1_000L)
                    + " stream_lifetime_us=" + ((now - openedAtNanos) / 1_000L));
        }
    }

    private boolean isVitePocMode() {
        try {
            return activity.getResources().getBoolean(R.bool.vite_poc_mode);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private static String safePath(String value) {
        if (value == null) return "<null>";
        try {
            String path = Uri.parse(value).getPath();
            return path == null ? "<no-path>" : path;
        } catch (RuntimeException ignored) {
            return "<invalid-path>";
        }
    }

    private static String mainDocumentKey(String value) {
        if (value == null) return null;
        try {
            Uri uri = Uri.parse(value);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            String path = uri.getPath();
            if (scheme == null || host == null || path == null) return null;
            return scheme.toLowerCase(Locale.ROOT) + "://"
                    + host.toLowerCase(Locale.ROOT)
                    + (uri.getPort() < 0 ? "" : ":" + uri.getPort())
                    + path;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private static void debugBridgeVerification(String message) {
        if (Log.isLoggable("FoxiesDeckMedia", Log.DEBUG)) {
            Log.d("FoxiesDeckMedia", "bridge_verify " + message);
        }
    }

    private static boolean isVitePocUiDocumentUrl(String value) {
        if (value == null) return false;
        try {
            Uri uri = Uri.parse(value);
            String path = uri.getPath();
            return "https".equalsIgnoreCase(uri.getScheme())
                    && isAppHost(uri.getHost())
                    && (uri.getPort() == -1 || uri.getPort() == 443)
                    && path != null
                    && !path.startsWith("/api/")
                    && !path.startsWith("/offline-shell/")
                    && !"/~offline".equals(path)
                    && !isViteServerAuthCallback(uri)
                    && !"/_vite-poc/__native_preflight__.html".equals(path);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private static boolean isVitePocCapabilityDocumentUrl(String value) {
        if (isVitePocUiDocumentUrl(value)) return true;
        if (value == null) return false;
        try {
            Uri uri = Uri.parse(value);
            return "https".equalsIgnoreCase(uri.getScheme())
                    && isAppHost(uri.getHost())
                    && (uri.getPort() == -1 || uri.getPort() == 443)
                    && "/_vite-poc/__native_preflight__.html".equals(uri.getPath());
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private boolean isVitePocDiagnosticsEnabled() {
        try {
            return activity.getIntent() != null
                    && activity.getIntent().getBooleanExtra("native-loading-diagnostics", false);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private WebResourceResponse openOfflineShellAsset(String path) {
        if (path == null) return null;

        if (isVitePocMode()
                && isOfflineShellPath(path)
                && !"/offline-shell/card-design.css".equals(path)) {
            return vitePocNotFound("Legacy offline screens are not included in the Android Vite app.");
        }

        String assetPath;
        if ("/~offline".equals(path) || "/~offline/".equals(path)) {
            assetPath = "foxiesdeck-offline/index.html";
        } else if (path.startsWith("/offline-shell/")) {
            String relativePath = path.substring("/offline-shell/".length());
            if (relativePath.isEmpty() || relativePath.contains("..") || relativePath.contains("\\")) {
                return null;
            }
            assetPath = "foxiesdeck-offline/" + relativePath;
        } else {
            return null;
        }

        try {
            InputStream input = activity.getAssets().open(assetPath);
            String mimeType;
            String encoding = null;
            if (assetPath.endsWith(".html")) {
                mimeType = "text/html";
                encoding = "utf-8";
            } else if (assetPath.endsWith(".js")) {
                mimeType = "application/javascript";
                encoding = "utf-8";
            } else if (assetPath.endsWith(".css")) {
                mimeType = "text/css";
                encoding = "utf-8";
            } else if (assetPath.endsWith(".webp")) {
                mimeType = "image/webp";
            } else if (assetPath.endsWith(".ttf")) {
                mimeType = "font/ttf";
            } else {
                mimeType = "application/octet-stream";
            }
            Map<String, String> headers = new LinkedHashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("X-Content-Type-Options", "nosniff");
            return new WebResourceResponse(mimeType, encoding, 200, "OK", headers, input);
        } catch (java.io.IOException missingAsset) {
            Log.e(TAG, "Bundled offline shell asset missing: " + assetPath, missingAsset);
            return null;
        }
    }

    private static boolean isOfflineShellPath(String path) {
        return "/~offline".equals(path)
                || "/~offline/".equals(path)
                || (path != null && path.startsWith("/offline-shell/"));
    }

    private static boolean isConnectivityError(int errorCode) {
        return errorCode == ERROR_UNKNOWN
                || errorCode == ERROR_HOST_LOOKUP
                || errorCode == ERROR_CONNECT
                || errorCode == ERROR_TIMEOUT
                || errorCode == ERROR_IO;
    }

    private void logRemoteFallback(WebView view, String localPath, String reason) {
        if (!isMediaPath(localPath)) {
            return;
        }

        if (loggedRemoteFallbacks.add(localPath)) {
            if (localPath.startsWith("/chests/opening-frames/")
                    && !loggedFirstChestFrameMiss.compareAndSet(false, true)) {
                return;
            }
            Log.i(TAG, "Remote media fallback: " + localPath + " (" + reason + ")");
            if (LOCAL_MEDIA_FALLBACK_DEBUG_MODE_ENABLED && isVisualMediaPath(localPath)) {
                notifyLocalMediaMiss(view, localPath);
            }
        }
    }

    private void notifyLocalMediaMiss(WebView view, String localPath) {
        notifyMediaPathEvent(view, LOCAL_MEDIA_LOCAL_MISS_EVENT, localPath);
    }

    private void notifyLocalMediaHit(WebView view, String localPath) {
        notifyMediaPathEvent(view, LOCAL_MEDIA_LOCAL_HIT_EVENT, localPath);
    }

    private void notifyMediaPathEvent(WebView view, String eventName, String localPath) {
        if (view == null) return;

        String quotedEventName = JSONObject.quote(eventName);
        String quotedLocalPath = JSONObject.quote(localPath);
        String script = "window.__foxiesDeckNativeMediaDiagnostics = window.__foxiesDeckNativeMediaDiagnostics || {};"
                + "window.__foxiesDeckNativeMediaDiagnostics["
                + quotedEventName
                + "]="
                + quotedLocalPath
                + ";window.dispatchEvent(new CustomEvent("
                + quotedEventName
                + ",{detail:{path:"
                + quotedLocalPath
                + "}}));";
        view.post(() -> {
            try {
                view.evaluateJavascript(script, null);
            } catch (RuntimeException ignored) {
                // Diagnostics must never interfere with media delivery.
            }
        });
    }

    private static boolean isMediaPath(String path) {
        String normalized = path.toLowerCase(Locale.ROOT);
        return normalized.endsWith(".avif")
                || normalized.endsWith(".gif")
                || normalized.endsWith(".jpeg")
                || normalized.endsWith(".jpg")
                || normalized.endsWith(".m4a")
                || normalized.endsWith(".m4v")
                || normalized.endsWith(".mp3")
                || normalized.endsWith(".mp4")
                || normalized.endsWith(".ogg")
                || normalized.endsWith(".png")
                || normalized.endsWith(".svg")
                || normalized.endsWith(".ttf")
                || normalized.endsWith(".wav")
                || normalized.endsWith(".webm")
                || normalized.endsWith(".webp")
                || normalized.endsWith(".woff")
                || normalized.endsWith(".woff2");
    }

    private static boolean isVisualMediaPath(String path) {
        String normalized = path.toLowerCase(Locale.ROOT);
        return normalized.endsWith(".avif")
                || normalized.endsWith(".gif")
                || normalized.endsWith(".jpeg")
                || normalized.endsWith(".jpg")
                || normalized.endsWith(".png")
                || normalized.endsWith(".svg")
                || normalized.endsWith(".webp");
    }

    private boolean handleNavigation(Uri uri) {
        if (isQaNetworkIsolatedBuild()) {
            if (uri == null || isInternalEventUrl(uri) || !isAppHost(uri.getHost())) {
                Log.i(TAG, "Blocked external navigation in isolated QA package.");
                return true;
            }
        }

        if (isInternalEventUrl(uri)) {
            dispatchInternalEvent(uri);
            return true;
        }

        if (uri != null && isAppHost(uri.getHost())) {
            if (isVitePocMode()) {
                String path = uri.getPath();
                if ("/~offline".equals(path) || "/~offline/".equals(path)) {
                    WebView currentWebView = webView;
                    if (currentWebView != null) {
                        Uri localLanding = uri.buildUpon().path("/_vite-poc/").build();
                        currentWebView.post(() -> currentWebView.loadUrl(localLanding.toString()));
                    }
                    return true;
                }
                if (isViteLocalDocumentPath(path)) return false;
                if (isViteServerAuthCallback(uri)) return false;

                // The privileged WebView bridge must never execute inside
                // remotely rendered Next.js UI in an Android Vite build.
                if (path != null && path.startsWith("/api/")) return true;
                String localPath = path == null || "/".equals(path)
                        ? "/_vite-poc/"
                        : "/_vite-poc" + (path.startsWith("/") ? path : "/" + path);
                WebView currentWebView = webView;
                if (currentWebView != null) {
                    Uri localUri = uri.buildUpon().path(localPath).build();
                    currentWebView.post(() -> currentWebView.loadUrl(localUri.toString()));
                }
                return true;
            }
            return maybeOpenGoogleAuth(uri);
        }

        // Keep the native JavaScript bridge scoped to the trusted FoxiesDeck
        // document. External pages must never be rendered in this WebView.
        return openExternalUrl(uri);
    }

    private static boolean isViteLocalDocumentPath(String path) {
        return path != null
                && (path.startsWith("/_vite-poc/")
                || "/_vite-poc".equals(path)
                || "/~offline".equals(path)
                || "/~offline/".equals(path)
                || path.startsWith("/offline-shell/"));
    }

    private static boolean isViteServerAuthCallback(Uri uri) {
        return uri != null && "/auth/callback".equals(uri.getPath());
    }

    private void dispatchInternalEvent(Uri uri) {
        String eventType = uri.getQueryParameter("type");
        if ("request_play_review".equals(eventType)) {
            try {
                Intent reviewIntent = new Intent(activity, EventReceiverActivity.class);
                reviewIntent.setData(uri);
                activity.startActivity(reviewIntent);
            } catch (Exception ignored) {
                // The Play review request is best-effort.
            }
            return;
        }

        try {
            Intent analyticsIntent = new Intent(activity, NativeAnalyticsReceiver.class);
            analyticsIntent.setData(uri);
            activity.sendBroadcast(analyticsIntent);
        } catch (Exception ignored) {
            // Analytics events are best-effort and must not interrupt WebView navigation.
        }
    }

    private static boolean isInternalEventUrl(Uri uri) {
        return uri != null
                && "foxiesdeck".equalsIgnoreCase(uri.getScheme())
                && "event".equalsIgnoreCase(uri.getHost());
    }

    private boolean maybeOpenGoogleAuth(Uri uri) {
        if (uri == null || !isGoogleAuthUrl(uri)) return false;
        return openExternalUrl(uri);
    }

    private boolean openExternalUrl(Uri uri) {
        if (uri == null) return true;
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
            return true;
        } catch (Exception ignored) {
            // Do not fall back to rendering an untrusted URL in the WebView.
            return true;
        }
    }

    private static boolean isGoogleAuthUrl(Uri uri) {
        String host = uri.getHost();
        if (host == null) return false;
        String normalizedHost = host.toLowerCase(Locale.ROOT);
        if ("accounts.google.com".equals(normalizedHost)
                || normalizedHost.endsWith(".google.com")) {
            return true;
        }
        return normalizedHost.endsWith(".supabase.co")
                && uri.getPath() != null
                && uri.getPath().startsWith("/auth/v1/authorize");
    }

    private static String resolveLocalPath(Uri uri) {
        String path = uri.getPath();
        if ("/_next/image".equals(path)) {
            String source = uri.getQueryParameter("url");
            if (source == null || source.isEmpty()) {
                return null;
            }
            Uri sourceUri = Uri.parse(source);
            if (sourceUri.getScheme() != null && !isAppHost(sourceUri.getHost())) {
                return null;
            }
            path = sourceUri.getPath();
        }
        if (path == null || !path.startsWith("/") || path.contains("..")) {
            return null;
        }
        return path;
    }

    private String resolveVitePocMediaPath(Uri uri) {
        if (!isVitePocMode() || uri == null) return null;
        String path = uri.getPath();
        String prefix = "/_vite-poc/";
        if (path == null || !path.startsWith(prefix)) return null;

        String relativePath = path.substring(prefix.length());
        if (relativePath.isEmpty() || relativePath.contains("..") || relativePath.contains("\\")) return null;
        String localPath = "/" + relativePath;
        return mediaStore.contains(localPath) ? localPath : null;
    }

    private static boolean isAppHost(String host) {
        return "www.foxiesdeck.com".equalsIgnoreCase(host)
                || "foxiesdeck.com".equalsIgnoreCase(host);
    }

    private static String getHeader(Map<String, String> headers, String name) {
        if (headers == null) return null;
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if (name.equalsIgnoreCase(entry.getKey())) return entry.getValue();
        }
        return null;
    }
}
