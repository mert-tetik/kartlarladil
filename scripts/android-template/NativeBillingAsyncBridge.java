package __PACKAGE__;

import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Callable;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Keeps potentially slow Play Billing calls off the WebView JavaScript thread.
 * The synchronous bridge remains for the legacy NativeEntryView consumer.
 */
public final class NativeBillingAsyncBridge {
    private final NativeBillingBridge billing;
    private final WebView callbackWebView;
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

    public NativeBillingAsyncBridge(NativeBillingBridge billing, WebView callbackWebView) {
        this.billing = billing;
        this.callbackWebView = callbackWebView;
    }

    @JavascriptInterface
    public void getDetailsAsync(String requestId, String itemIdsJson) {
        if (itemIdsJson == null || itemIdsJson.length() > 4_096) {
            complete(requestId, errorResponse("Google Play product request is invalid."));
            return;
        }
        submit(requestId, () -> billing.getDetails(itemIdsJson), null);
    }

    @JavascriptInterface
    public void listPurchasesAsync(String requestId) {
        submit(requestId, billing::listPurchases, null);
    }

    @JavascriptInterface
    public void purchaseAsync(String requestId, String itemId) {
        if (itemId == null || itemId.trim().isEmpty() || itemId.length() > 200) {
            complete(requestId, errorResponse("Google Play product id is invalid."));
            return;
        }
        if (!purchaseInFlight.compareAndSet(false, true)) {
            complete(requestId, errorResponse("Another Google Play purchase is already in progress."));
            return;
        }
        submit(requestId, () -> billing.purchase(itemId), () -> purchaseInFlight.set(false));
    }

    private void submit(String requestId, Callable<String> operation, Runnable onComplete) {
        if (!isValidRequestId(requestId)) {
            runCompletion(onComplete);
            return;
        }
        if (closed.get()) {
            runCompletion(onComplete);
            complete(requestId, errorResponse("Google Play Billing is unavailable."));
            return;
        }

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
                complete(requestId, response);
            });
        } catch (RejectedExecutionException error) {
            runCompletion(onComplete);
            complete(requestId, errorResponse("Google Play Billing is busy. Please try again."));
        }
    }

    private static void runCompletion(Runnable completion) {
        if (completion == null) return;
        try {
            completion.run();
        } catch (RuntimeException ignored) {
        }
    }

    private void complete(String requestId, String response) {
        if (!isValidRequestId(requestId) || closed.get()) return;
        String script = "if(window.FoxiesDeckNativeBillingAsyncResult){"
                + "window.FoxiesDeckNativeBillingAsyncResult("
                + JSONObject.quote(requestId) + "," + JSONObject.quote(response) + ");}";
        callbackWebView.post(() -> {
            if (closed.get() || !isLocalVitePage(callbackWebView.getUrl())) return;
            callbackWebView.evaluateJavascript(script, null);
        });
    }

    private static boolean isLocalVitePage(String url) {
        if (url == null) return false;
        try {
            Uri uri = Uri.parse(url);
            String host = uri.getHost();
            String path = uri.getPath();
            return "https".equalsIgnoreCase(uri.getScheme())
                    && ("www.foxiesdeck.com".equalsIgnoreCase(host)
                    || "foxiesdeck.com".equalsIgnoreCase(host))
                    && path != null
                    && ("/_vite-poc".equals(path) || path.startsWith("/_vite-poc/"));
        } catch (RuntimeException ignored) {
            return false;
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
        } catch (Exception ignored) {
            return "{\"status\":\"error\",\"message\":\"Google Play Billing request failed.\"}";
        }
        return response.toString();
    }

    public void close() {
        if (!closed.compareAndSet(false, true)) return;
        executor.shutdownNow();
    }
}
