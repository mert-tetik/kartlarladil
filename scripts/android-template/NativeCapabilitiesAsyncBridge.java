package __PACKAGE__;

import android.net.Uri;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Main-frame-only capability channel for Java APIs used by the packaged Vite app. */
public final class NativeCapabilitiesAsyncBridge implements WebViewCompat.WebMessageListener {
    private static final int MAX_MESSAGE_CHARS = 128_000;

    public interface LocalPageVerifier {
        boolean isVerifiedPackagedViteDocument(String url);
    }

    public interface CapabilityHandler {
        Object dispatch(String sourceUrl, String capability, String method, JSONArray args) throws Exception;
    }

    private final WebView webView;
    private final LocalPageVerifier localPageVerifier;
    private final CapabilityHandler capabilityHandler;
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(
            1,
            1,
            0L,
            TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(32),
            runnable -> {
                Thread thread = new Thread(runnable, "foxiesdeck-native-capabilities");
                thread.setDaemon(true);
                return thread;
            },
            new ThreadPoolExecutor.AbortPolicy()
    );

    public NativeCapabilitiesAsyncBridge(
            WebView webView,
            LocalPageVerifier localPageVerifier,
            CapabilityHandler capabilityHandler
    ) {
        this.webView = webView;
        this.localPageVerifier = localPageVerifier;
        this.capabilityHandler = capabilityHandler;
    }

    @Override
    public void onPostMessage(
            WebView view,
            WebMessageCompat message,
            Uri sourceOrigin,
            boolean isMainFrame,
            JavaScriptReplyProxy replyProxy
    ) {
        if (closed.get()
                || view != webView
                || replyProxy == null
                || !isAuthorizedMainFrame(view, sourceOrigin, isMainFrame)) return;

        String serialized = message == null ? null : message.getData();
        if (serialized == null || serialized.length() > MAX_MESSAGE_CHARS) return;

        final JSONObject request;
        try {
            request = new JSONObject(serialized);
        } catch (JSONException ignored) {
            return;
        }

        String id = request.optString("id", "");
        String capability = request.optString("capability", "");
        String method = request.optString("method", "");
        JSONArray args = request.optJSONArray("args");
        String sourceUrl = view.getUrl();
        if (!isValidIdentifier(id, 96)
                || !isValidIdentifier(capability, 24)
                || !isValidIdentifier(method, 64)
                || args == null
                || args.length() > 8) return;

        try {
            executor.execute(() -> dispatchAndReply(sourceUrl, id, capability, method, args, replyProxy));
        } catch (RejectedExecutionException overloaded) {
            reply(id, replyProxy, null, "Native capability channel is busy.");
        }
    }

    private void dispatchAndReply(
            String sourceUrl,
            String id,
            String capability,
            String method,
            JSONArray args,
            JavaScriptReplyProxy replyProxy
    ) {
        Object result = null;
        String error = null;
        try {
            result = capabilityHandler.dispatch(sourceUrl, capability, method, args);
        } catch (Exception rejected) {
            error = "Native capability request was rejected.";
        }
        reply(id, replyProxy, result, error);
    }

    private void reply(String id, JavaScriptReplyProxy replyProxy, Object result, String error) {
        JSONObject response = new JSONObject();
        try {
            response.put("id", id);
            if (error == null) response.put("result", result == null ? JSONObject.NULL : result);
            else response.put("error", error);
        } catch (JSONException ignored) {
            return;
        }

        webView.post(() -> {
            if (closed.get() || !localPageVerifier.isVerifiedPackagedViteDocument(webView.getUrl())) return;
            try {
                replyProxy.postMessage(response.toString());
            } catch (RuntimeException ignored) {
                // The originating WebView frame may have navigated or been destroyed.
            }
        });
    }

    private boolean isAuthorizedMainFrame(WebView view, Uri sourceOrigin, boolean isMainFrame) {
        if (!isMainFrame || sourceOrigin == null || localPageVerifier == null) return false;

        String scheme = sourceOrigin.getScheme();
        String host = sourceOrigin.getHost();
        int port = sourceOrigin.getPort();
        boolean trustedOrigin = "https".equalsIgnoreCase(scheme)
                && ("www.foxiesdeck.com".equalsIgnoreCase(host)
                || "foxiesdeck.com".equalsIgnoreCase(host))
                && (port == -1 || port == 443);

        return trustedOrigin && localPageVerifier.isVerifiedPackagedViteDocument(view.getUrl());
    }

    private static boolean isValidIdentifier(String value, int maximumLength) {
        return value != null && value.matches("[A-Za-z0-9_.-]{1," + maximumLength + "}");
    }

    public void close() {
        closed.set(true);
        executor.shutdownNow();
    }
}
