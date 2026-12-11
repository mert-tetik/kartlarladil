/*
 * Copyright 2024 FoxiesDeck
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */
package __PACKAGE__;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Trace;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;
import androidx.lifecycle.ProcessLifecycleOwner;
import com.google.firebase.FirebaseApp;
import com.google.firebase.analytics.FirebaseAnalytics;

public class Application extends android.app.Application {

    @Override
    public void onCreate() {
        super.onCreate();
        Trace.beginSection("FD:Application.onCreate");
        // Start the complete WebView provider startup before the launcher
        // Activity exists. The real Activity WebView is created immediately
        // after the callback and remains behind the native loading overlay.
        NativeWebViewStartup.initializeAtProcessStart(this, shouldPreloadWebViewProvider());
        // Firebase is ancillary to the first frame. Defer its setup until the
        // Activity launch message has returned so analytics cannot extend the
        // native launch window or delay the native loading handoff.
        new Handler(Looper.getMainLooper()).post(this::initializeAnalytics);
        Trace.endSection();
    }

    private void initializeAnalytics() {
        if (!isNativeAnalyticsEnabled()) return;
        Trace.beginSection("FD:FirebaseAnalytics.initialize");
        try {
            FirebaseApp.initializeApp(this);
            FirebaseAnalytics analytics = FirebaseAnalytics.getInstance(this);
            ProcessLifecycleOwner.get().getLifecycle().addObserver(new DefaultLifecycleObserver() {
                @Override
                public void onStart(LifecycleOwner owner) {
                    analytics.logEvent(FirebaseAnalytics.Event.APP_OPEN, new Bundle());
                }
            });
        } catch (Exception e) {
            // Ignore analytics initialization failures so the app does not crash on startup.
        }
        Trace.endSection();

    }

    private boolean isNativeAnalyticsEnabled() {
        int resourceId = getResources().getIdentifier(
                "native_analytics_enabled",
                "bool",
                getPackageName()
        );
        if (resourceId == 0) return true;
        try {
            return getResources().getBoolean(resourceId);
        } catch (RuntimeException ignored) {
            return true;
        }
    }

    private boolean shouldPreloadWebViewProvider() {
        int resourceId = getResources().getIdentifier(
                "vite_poc_skip_webview_preload",
                "bool",
                getPackageName()
        );
        if (resourceId == 0) return true;
        try {
            return !getResources().getBoolean(resourceId);
        } catch (RuntimeException ignored) {
            return true;
        }
    }
}
