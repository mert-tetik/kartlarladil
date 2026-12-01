/*
 * Copyright 2024 FoxiesDeck
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */
package __PACKAGE__;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebViewOutcomeReceiver;
import androidx.webkit.WebViewStartUpConfig;
import androidx.webkit.WebViewStartUpResult;
import androidx.webkit.WebViewStartupException;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

/**
 * Coordinates the production-safe two-phase WebView startup path. Background
 * work begins at process launch; UI-sensitive startup begins only after the
 * native loader has drawn. The real Activity WebView is created immediately
 * after that callback and stays below the native loading overlay.
 */
public final class NativeWebViewStartup {
    private static final String TAG = "FoxiesDeckStartup";
    private static final Object LOCK = new Object();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static final Executor STARTUP_EXECUTOR = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "FoxiesDeck-WebViewStartup");
        thread.setDaemon(true);
        return thread;
    });
    private static final List<ReadyCallback> PENDING_CALLBACKS = new ArrayList<>();

    private static Context applicationContext;
    private static boolean backgroundStartupRequested;
    private static boolean backgroundStartupReady;
    private static boolean uiStartupRequested;
    private static boolean uiStartupReady;
    private static boolean startupUnavailable;
    private static String pendingPreconnectUrl;
    private static boolean preconnectQueued;

    private NativeWebViewStartup() {}

    /**
     * Starts only background-capable WebView work as early as
     * Application.onCreate(). The UI-sensitive phase is deliberately deferred
     * until the Activity has drawn its native loading screen.
     */
    public static void initializeAtProcessStart(Context context) {
        if (context == null) return;

        boolean shouldStart;
        synchronized (LOCK) {
            if (applicationContext == null) {
                applicationContext = context.getApplicationContext();
            }
            shouldStart = !backgroundStartupRequested && !startupUnavailable;
            if (shouldStart) {
                backgroundStartupRequested = true;
            }
        }

        if (shouldStart) {
            startBackgroundStartup();
        }
    }

    /** Compatibility alias retained for older generated Android shells. */
    public static void initializeInBackground(Context context) {
        initializeAtProcessStart(context);
    }

    /**
     * Runs the UI-sensitive startup and then the actual WebView setup as soon
     * as the native loader is visible. Startup failures retain the existing
     * direct-WebView fallback so the loader cannot wait forever.
     */
    public static void runWhenReady(
            Context context,
            String preconnectUrl,
            Runnable readyCallback,
            Runnable fallbackCallback
    ) {
        if (context == null || readyCallback == null) return;

        boolean runReadyNow = false;
        boolean runFallbackNow = false;
        boolean shouldStartBackground = false;
        boolean shouldStartUi = false;

        synchronized (LOCK) {
            if (applicationContext == null) {
                applicationContext = context.getApplicationContext();
            }

            if (uiStartupReady) {
                runReadyNow = true;
            } else if (startupUnavailable) {
                runFallbackNow = true;
            } else {
                if (preconnectUrl != null) {
                    pendingPreconnectUrl = preconnectUrl;
                }
                PENDING_CALLBACKS.add(new ReadyCallback(context, readyCallback, fallbackCallback));
                if (!backgroundStartupRequested) {
                    backgroundStartupRequested = true;
                    shouldStartBackground = true;
                } else if (backgroundStartupReady && !uiStartupRequested) {
                    uiStartupRequested = true;
                    shouldStartUi = true;
                }
            }
        }

        if (shouldStartBackground) {
            startBackgroundStartup();
        }
        if (shouldStartUi) {
            startUiStartup();
        }
        if (runReadyNow) {
            MAIN_HANDLER.post(readyCallback);
        } else if (runFallbackNow) {
            dispatchFallback(fallbackCallback, readyCallback);
        }
    }

    /**
     * Removes callbacks belonging to an Activity that was destroyed before
     * provider startup completed. This prevents the process-wide coordinator
     * from retaining a dead Activity during rotation or task replacement.
     */
    public static void cancel(Context context) {
        if (context == null) return;

        synchronized (LOCK) {
            Iterator<ReadyCallback> iterator = PENDING_CALLBACKS.iterator();
            while (iterator.hasNext()) {
                ReadyCallback callback = iterator.next();
                Context owner = callback.owner.get();
                if (owner == null || owner == context) {
                    iterator.remove();
                }
            }
        }
    }

    /**
     * Uses the immediate preconnect API only after UI startup has completed.
     * Unsupported providers simply use the normal navigation path.
     */
    public static void preconnectAfterStartup(Context context, String url) {
        if (context == null || url == null || !isHttpsUrl(url)) return;

        synchronized (LOCK) {
            if (!uiStartupReady || preconnectQueued || startupUnavailable) return;
        }

        try {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
                    || !WebViewFeature.isFeatureSupported(WebViewFeature.PRECONNECT)) {
                return;
            }

            Profile profile = ProfileStore.getInstance()
                    .getOrCreateProfile(Profile.DEFAULT_PROFILE_NAME);
            profile.preconnect(url);
            Log.i(TAG, "stage=preconnect_started");
        } catch (Throwable ignored) {
            // Preconnect is optional. The normal page load remains the source
            // of truth when a provider declines this optimization.
        }
    }

    private static void startBackgroundStartup() {
        final Context context;
        synchronized (LOCK) {
            context = applicationContext;
        }
        if (context == null) {
            handleStartupFailure(new IllegalStateException("Missing application context"));
            return;
        }

        try {
            WebViewStartUpConfig config = new WebViewStartUpConfig.Builder(STARTUP_EXECUTOR)
                    .setShouldRunUiThreadStartUpTasks(false)
                    .build();
            WebViewCompat.startUpWebView(
                    context,
                    config,
                    new WebViewOutcomeReceiver<WebViewStartUpResult, WebViewStartupException>() {
                        @Override
                        public void onResult(WebViewStartUpResult result) {
                            Log.i(TAG, "stage=webview_background_startup_ready");
                            MAIN_HANDLER.post(NativeWebViewStartup::handleBackgroundReady);
                        }

                        @Override
                        public void onError(WebViewStartupException error) {
                            Log.w(TAG, "stage=webview_background_startup_failed");
                            MAIN_HANDLER.post(() -> handleStartupFailure(error));
                        }
                    }
            );
        } catch (Throwable error) {
            handleStartupFailure(error);
        }
    }

    private static void handleBackgroundReady() {
        boolean shouldStartUi = false;
        synchronized (LOCK) {
            backgroundStartupReady = true;
            if (!PENDING_CALLBACKS.isEmpty() && !uiStartupRequested) {
                uiStartupRequested = true;
                shouldStartUi = true;
            }
        }
        if (shouldStartUi) {
            startUiStartup();
        }
    }

    private static void startUiStartup() {
        final Context context;
        synchronized (LOCK) {
            context = applicationContext;
        }
        if (context == null) {
            handleStartupFailure(new IllegalStateException("Missing application context"));
            return;
        }

        try {
            WebViewStartUpConfig config = new WebViewStartUpConfig.Builder(STARTUP_EXECUTOR)
                    .setShouldRunUiThreadStartUpTasks(true)
                    .build();
            WebViewCompat.startUpWebView(
                    context,
                    config,
                    new WebViewOutcomeReceiver<WebViewStartUpResult, WebViewStartupException>() {
                        @Override
                        public void onResult(WebViewStartUpResult result) {
                            Log.i(TAG, "stage=webview_ui_startup_ready");
                            MAIN_HANDLER.post(NativeWebViewStartup::handleUiReady);
                        }

                        @Override
                        public void onError(WebViewStartupException error) {
                            Log.w(TAG, "stage=webview_ui_startup_failed");
                            MAIN_HANDLER.post(() -> handleStartupFailure(error));
                        }
                    }
            );
        } catch (Throwable error) {
            handleStartupFailure(error);
        }
    }

    private static void handleUiReady() {
        final Context context;
        final String preconnectUrl;
        final List<ReadyCallback> callbacks;

        synchronized (LOCK) {
            uiStartupReady = true;
            context = applicationContext;
            preconnectUrl = pendingPreconnectUrl;
            callbacks = drainCallbacksLocked();
        }

        // This callback is the first point where WebViewFeature/Profile calls
        // are allowed by AndroidX without forfeiting the startup optimization.
        enqueuePreconnect(context, preconnectUrl);

        for (ReadyCallback callback : callbacks) {
            MAIN_HANDLER.post(callback.readyCallback);
        }
    }

    /** Queues first-party preconnect only after the official UI callback. */
    private static void enqueuePreconnect(Context context, String url) {
        if (context == null || url == null || !isHttpsUrl(url)) return;

        synchronized (LOCK) {
            if (!uiStartupReady || startupUnavailable || preconnectQueued) return;
        }

        try {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
                    || !WebViewFeature.isFeatureSupported(WebViewFeature.ENQUEUE_PRECONNECT)) {
                return;
            }

            Profile profile = ProfileStore.getInstance()
                    .getOrCreateProfile(Profile.DEFAULT_PROFILE_NAME);
            profile.enqueuePreconnect(url);
            synchronized (LOCK) {
                preconnectQueued = true;
            }
            Log.i(TAG, "stage=preconnect_enqueued");
        } catch (Throwable ignored) {
            // Preconnect is optional. Unsupported or broken WebView providers
            // retain the normal navigation path without a user-visible error.
        }
    }

    private static void handleStartupFailure(Throwable error) {
        List<ReadyCallback> callbacks;
        synchronized (LOCK) {
            startupUnavailable = true;
            callbacks = drainCallbacksLocked();
        }
        for (ReadyCallback callback : callbacks) {
            dispatchFallback(callback.fallbackCallback, callback.readyCallback);
        }
    }

    private static List<ReadyCallback> drainCallbacksLocked() {
        List<ReadyCallback> callbacks = new ArrayList<>(PENDING_CALLBACKS);
        PENDING_CALLBACKS.clear();
        return callbacks;
    }

    private static void dispatchFallback(Runnable fallbackCallback, Runnable readyCallback) {
        MAIN_HANDLER.post(fallbackCallback != null ? fallbackCallback : readyCallback);
    }

    private static boolean isHttpsUrl(String url) {
        return url.regionMatches(true, 0, "https://", 0, "https://".length());
    }

    private static final class ReadyCallback {
        private final WeakReference<Context> owner;
        private final Runnable readyCallback;
        private final Runnable fallbackCallback;

        private ReadyCallback(Context owner, Runnable readyCallback, Runnable fallbackCallback) {
            this.owner = new WeakReference<>(owner);
            this.readyCallback = readyCallback;
            this.fallbackCallback = fallbackCallback;
        }
    }
}
