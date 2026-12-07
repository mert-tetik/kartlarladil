package __PACKAGE__;

import android.net.Uri;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Callable;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Origin/frame-scoped asynchronous Play Billing channel for the packaged Vite
 * app. Unlike addJavascriptInterface, WebMessageListener supplies the sender's
 * origin and main-frame bit for every request.
 */
public final class NativeBillingAsyncBridge implements WebViewCompat.WebMessageListener {
    private static final int MAX_MESSAGE_CHARS = 8_192;
    private static final int MAX_PRODUCT_IDS_JSON_CHARS = 4_096;

    public interface LocalPageVerifier {
        boolean isVerifiedPackagedVitePage(String url);
    }

    private final NativeBillingBridge billing;
    private final WebView callbackWebView;
    private final LocalPageVerifier localPageVerifier;
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final AtomicBoolean purchaseInFlight = new AtomicBoolean(false);
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(
            1,
            1,
            0L,
            TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(8),
            runnable -> {
                Thread thread = new Thread(runnable, "foxiesdeck-async-billing");
                thread.setDaemon(true);
                return thread;
            },
            new ThreadPoolExecutor.AbortPolicy()
    );

    public NativeBillingAsyncBridge(
            NativeBillingBridge billing,
            WebView callbackWebView,
            LocalPageVerifier localPageVerifier
    ) {
        this.billing = billing;
        this.callbackWebView = callbackWebView;
        this.localPageVerifier = localPageVerifier;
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
                || view != callbackWebView
                || replyProxy == null
                || !isAuthorizedMainFrame(view, sourceOrigin, isMainFrame)) {
            return;
        }

        String serializedRequest = message == null ? null : message.getData();
        if (serializedRequest == null || serializedRequest.length() > MAX_MESSAGE_CHARS) return;

        final JSONObject request;
        try {
            request = new JSONObject(serializedRequest);
        } catch (JSONException ignored) {
            return;
        }

        String requestId = request.optString("id", "");
        if (!isValidRequestId(requestId)) return;

        String action = request.optString("action", "");
        switch (action) {
            case "getDetails": {
                String itemIdsJson = request.optString("itemIdsJson", "");
                if (itemIdsJson.isEmpty() || itemIdsJson.length() > MAX_PRODUCT_IDS_JSON_CHARS) {
                    respond(requestId, replyProxy, errorResponse("Google Play product request is invalid."));
                    return;
                }
                submit(requestId, replyProxy, () -> billing.getDetails(itemIdsJson), null);
                return;
            }
            case "listPurchases":
                submit(requestId, replyProxy, billing::listPurchases, null);
                return;
            case "purchase": {
                String itemId = request.optString("itemId", "").trim();
                if (itemId.isEmpty() || itemId.length() > 200) {
                    respond(requestId, replyProxy, errorResponse("Google Play product id is invalid."));
                    return;
                }
                if (!purchaseInFlight.compareAndSet(false, true)) {
                    respond(requestId, replyProxy, errorResponse("Another Google Play purchase is already in progress."));
                    return;
                }
                submit(requestId, replyProxy, () -> billing.purchase(itemId), () -> purchaseInFlight.set(false));
                return;
            }
            default:
                respond(requestId, replyProxy, errorResponse("Google Play Billing request is not supported."));
        }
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

        return trustedOrigin && localPageVerifier.isVerifiedPackagedVitePage(view.getUrl());
    }

    private void submit(
            String requestId,
            JavaScriptReplyProxy replyProxy,
            Callable<String> operation,
            Runnable onComplete
    ) {
        if (closed.get()) return;

        try {
            executor.execute(() -> {
                String response;
                try {
                    response = operation.call();
                } catch (Exception error) {
                    response = errorResponse(error.getMessage());
                } finally {
                    runCompletion(onComplete);
                }
                respond(requestId, replyProxy, response);
            });
        } catch (RejectedExecutionException error) {
            runCompletion(onComplete);
            respond(requestId, replyProxy, errorResponse("Google Play Billing is busy. Please try again."));
        }
    }

    private void respond(String requestId, JavaScriptReplyProxy replyProxy, String response) {
        if (!isValidRequestId(requestId) || closed.get()) return;

        JSONObject envelope = new JSONObject();
        try {
            envelope.put("id", requestId);
            envelope.put("response", response);
        } catch (JSONException ignored) {
            return;
        }

        callbackWebView.post(() -> {
            if (closed.get() || !localPageVerifier.isVerifiedPackagedVitePage(callbackWebView.getUrl())) return;
            try {
                replyProxy.postMessage(envelope.toString());
            } catch (RuntimeException ignored) {
                // The originating frame may have navigated away or been destroyed.
            }
        });
    }

    private static void runCompletion(Runnable completion) {
        if (completion == null) return;
        try {
            completion.run();
        } catch (RuntimeException ignored) {
        }
    }

    private static boolean isValidRequestId(String requestId) {
        return requestId != null && requestId.matches("[A-Za-z0-9_-]{1,96}");
    }

    private static String errorResponse(String message) {
        JSONObject response = new JSONObject();
        try {
            response.put("status", "error");
            response.put("message", message == null || message.isEmpty()
                    ? "Google Play Billing request failed."
                    : message);
        } catch (JSONException ignored) {
            return "{\"status\":\"error\",\"message\":\"Google Play Billing request failed.\"}";
        }
        return response.toString();
    }

    public void close() {
        if (!closed.compareAndSet(false, true)) return;
        executor.shutdownNow();
    }
}
