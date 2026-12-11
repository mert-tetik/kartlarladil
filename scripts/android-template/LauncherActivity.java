package __PACKAGE__;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.IntentSender;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.Trace;
import android.provider.MediaStore;
import android.util.Log;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.View;
import android.view.ViewGroup;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.core.content.FileProvider;
import androidx.core.app.NotificationManagerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

import java.io.File;
import java.io.IOException;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

public class LauncherActivity extends Activity {
    private static final String NATIVE_STARTUP_LOG_TAG = "FoxiesDeckStartup";
    private static final String NATIVE_ENTRY_LOG_TAG = "FoxiesDeckNativeEntry";
    private static final String FILE_PICKER_LOG_TAG = "FoxiesDeckFilePicker";
    private static final int AUDIO_PERMISSION_REQUEST_CODE = 4101;
    private static final int PUSH_PERMISSION_REQUEST_CODE = 4102;
    private static final String NATIVE_PUSH_PREFERENCES = "foxiesdeck-native-push";
    private static final String NATIVE_PUSH_PERMISSION_REQUESTED = "permission-requested";
    private WebView webView;
    private FrameLayout contentRoot;
    private FrameLayout nativeLaunchOverlay;
    private FrameLayout nativeEntryHost;
    private ImageView nativeSplashView;
    private NativeLoadingIndicatorView nativeLoadingView;
    private NativeEntryView nativeEntryView;
    private NativeEntryCopy nativeEntryCopy;
    private NativeBillingBridge billingBridge;
    private NativeBillingAsyncBridge asyncBillingBridge;
    private NativeCapabilitiesAsyncBridge capabilitiesAsyncBridge;
    private NativeTextToSpeechBridge textToSpeechBridge;
    private NativeVibrationBridge vibrationBridge;
    private LocalMediaWebViewClient mediaWebViewClient;
    private PermissionRequest pendingAudioPermissionRequest;
    private volatile CompletableFuture<String> pendingNativePushPermissionResult;
    private ValueCallback<Uri[]> pendingFileChooserCallback;
    private Uri pendingCameraUri;
    private File pendingCameraFile;
    private AppUpdateManager appUpdateManager;
    private Intent pendingLaunchIntent;
    private boolean updateCheckInFlight;
    private boolean updateCheckCompleted;
    private boolean immediateUpdateFlowActive;
    private boolean startUrlLoaded;
    private boolean backPressInFlight;
    private boolean nativeLoadingTestMode;
    private boolean nativeLoadingDiagnosticsEnabled;
    private boolean vitePocMode;
    private boolean viteNativeBridgeReady;
    private boolean vitePocServiceWorkerPreflightInProgress;
    private boolean vitePocReinitializingWebViewAfterServiceWorkerPreflight;
    private boolean vitePocDetailedProfileEnabled;
    private boolean vitePocCdpEnabled;
    private boolean vitePocForceServiceWorkerPreflightForTesting;
    private boolean vitePocStartupFailureDialogVisible;
    private Uri vitePocPendingLaunchAfterServiceWorkerPreflight;
    private volatile String vitePocServiceWorkerPreflightScript;
    private volatile String vitePocServiceWorkerPreflightHtml;
    private String vitePocBaseline = "full";
    private int nativeLoadingTestStep;
    private boolean nativeLoadingPageCommitted;
    private boolean nativeLoadingCardsReceived;
    private boolean nativeLoadingBootstrapReady;
    private boolean nativeLoadingLocalDataReady;
    private boolean nativeLoadingEssentialDataReady;
    private boolean nativeEntryVisible;
    private boolean nativeEntryWebReady;
    private boolean nativeEntryWebBridgeReady;
    private boolean nativeEntryReleaseRequested;
    private boolean nativeEntryOriginalLandingRequested;
    private boolean nativeEntryOriginalLandingReady;
    private boolean nativeEntryTransitionInFlight;
    private String nativeEntryPendingRemotePath;
    private boolean nativeEntryPendingRelease;
    private boolean nativeEntryOffline;
    private boolean nativeEntryRegistrationAfterOnboarding;
    private boolean nativeEntryBootstrapInFlight;
    private boolean nativeEntryMutationInFlight;
    private String nativeEntryState = "intro";
    private String pendingNativeEntryScript;
    private String pendingNativeGoogleAuthScript;
    private String pendingNativeEntrySnapshotScript;
    private int nativeEntryPendingReleaseAttempts;
    private String nativeEntryLastContext;
    private boolean nativeStartupSnapshotSaved;
    private boolean nativeLoadingFirstDrawObserved;
    private boolean nativeLoadingFirstFrameObserved;
    private boolean vitePocStartupProfileLogged;
    private boolean vitePocHandoffCompleted;
    private boolean vitePocBaselineFirstDrawObserved;
    private long nativeLaunchStartedAtMs;
    private long nativeLoadingFirstDrawAtMs;
    private long nativeLoadingFirstFrameAtMs;
    private long vitePocWebViewStartupRequestedAtMs;
    private long vitePocBundleEntryAtMs;
    private long vitePocFirstContentfulPaintAtMs;
    private long vitePocReactDomCommittedAtMs;
    private long vitePocScreenFirstDrawAtMs;
    private long vitePocScreenInteractiveAtMs;
    private long vitePocOverlayHideRequestedAtMs;
    private long nativeWebViewInitStartedAtMs;
    private long nativeWebViewSetupFinishedAtMs;
    private long nativeDocumentLoadStartedAtMs;
    private long nativePageStartedAtMs;
    private long nativeFirstPageCommitAtMs;
    private long nativeBootstrapReadyAtMs;
    private long nativeProfileDataReadyAtMs;
    private long nativeEssentialDataReadyAtMs;
    private long nativeStartupCompletedAtMs;
    private JSONObject nativeWebNavigationTiming;
    private String[] nativeLoadingStatuses;
    private String nativeLoadingFallbackStatus = "Foxies are stretching their tails...";
    private int nativeLoadingProgressPercent = 8;
    private final Handler nativeLoadingTestHandler = new Handler(Looper.getMainLooper());
    private final Runnable nativeLoadingTestRunnable = this::advanceNativeLoadingTest;
    private final OnBackInvokedCallback androidBackCallback = this::handleBackPressed;
    private final NativeLoadingBridge nativeLoadingBridge = new NativeLoadingBridge();
    private final NativeEntryBridge nativeEntryBridge = new NativeEntryBridge();
    private static final int FILE_CHOOSER_REQUEST_CODE = 4102;
    private static final int IMMEDIATE_UPDATE_REQUEST_CODE = 4103;
    private static final long NATIVE_LOADING_TEST_STEP_DELAY_MS = 1200L;
    private static final String NATIVE_LOADING_TEST_PARAMETER = "native-loading-test";
    private static final String NATIVE_LOADING_DIAGNOSTICS_PARAMETER = "native-loading-diagnostics";
    private static final String NATIVE_LOADING_PREFERENCES = "native_loading_preferences";
    private static final String VITE_LEGACY_SW_PREFLIGHT_VERSION_KEY = "vite_legacy_sw_preflight_version";
    private static final int VITE_LEGACY_SW_PREFLIGHT_VERSION = 1;
    private static final String NATIVE_PERFORMANCE_PREFERENCES = "native_performance_diagnostics";
    private static final String NATIVE_PERFORMANCE_ENABLED = "enabled";
    private static final String NATIVE_PERFORMANCE_OWNER_HASH = "owner_hash";
    private static final String NATIVE_PERFORMANCE_PENDING = "pending_snapshots";
    private static final String NATIVE_LOADING_LEARNING_LANGUAGE = "learning_language";
    private static final String NATIVE_LOADING_UI_LOCALE = "ui_locale";
    private static final String NATIVE_ENTRY_PREFERENCES = "native_entry_preferences";
    private static final String NATIVE_ENTRY_STATE = "entry_state";
    private static final String NATIVE_ENTRY_CONTEXT = "entry_context";
    private static final String NATIVE_ENTRY_REGISTER_FLOW = "register_flow";
    private static final String NATIVE_ENTRY_PENDING_MUTATIONS = "pending_mutations";
    private static final int MAX_NATIVE_ENTRY_PENDING_MUTATIONS = 32;
    private static final AppUpdateOptions IMMEDIATE_UPDATE_OPTIONS =
            AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Trace.beginSection("FD:LauncherActivity.onCreate");

        nativeLaunchStartedAtMs = SystemClock.elapsedRealtime();
        pendingLaunchIntent = getIntent();
        vitePocMode = isVitePocModeEnabled();
        vitePocBaseline = resolveVitePocBaseline(pendingLaunchIntent);
        vitePocDetailedProfileEnabled = pendingLaunchIntent != null
                && pendingLaunchIntent.getBooleanExtra("vite-poc-detailed-profile", false);
        vitePocCdpEnabled = pendingLaunchIntent != null
                && pendingLaunchIntent.getBooleanExtra("vite-poc-enable-cdp", false);
        vitePocForceServiceWorkerPreflightForTesting = vitePocMode
                && (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
                && pendingLaunchIntent != null
                && pendingLaunchIntent.getBooleanExtra("vite-poc-force-service-worker-preflight", false);
        nativeLoadingTestMode = isNativeLoadingTestIntent(pendingLaunchIntent);
        nativeLoadingDiagnosticsEnabled = isNativeLoadingDiagnosticsIntent(pendingLaunchIntent);
        logNativeStartupStage("activity_created");
        contentRoot = new FrameLayout(this);
        // API 35+ enforces edge-to-edge for target API 36. Keep the native
        // root black so transparent system-bar regions never inherit the
        // orange launch surface; the orange overlay is inset into the app
        // content area by configureSystemBarInsets().
        contentRoot.setBackgroundColor(Color.BLACK);
        if (vitePocMode) {
            setContentView(contentRoot);
            configureWindow();
            registerAndroidBackCallback();
            if ("full".equals(vitePocBaseline)) {
                initializeVitePocNativeLoadingSurface();
                startVitePocWebViewAfterLoadingFrame();
            } else {
                startVitePocMinimalNativeBaseline();
            }
            Trace.endSection();
            return;
        }

        nativeLaunchOverlay = createNativeLaunchOverlay();
        contentRoot.addView(
                nativeLaunchOverlay,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        setContentView(contentRoot);
        configureWindow();
        registerAndroidBackCallback();

        // Let Android draw the local launch surface first. The native loader
        // then takes over before WebView and bridge setup begins, so the user
        // never depends on a WebView frame for the first loading indicator.
        contentRoot.post(nativeLoadingTestMode
                ? this::beginNativeLoadingVisualTest
                : this::beginWebViewStartup);
        Trace.endSection();
    }

    private static String resolveVitePocBaseline(Intent intent) {
        String requested = intent == null ? null : intent.getStringExtra("vite-poc-baseline");
        if (requested == null) return "full";
        String normalized = requested.trim().toLowerCase(Locale.ROOT);
        return Arrays.asList("full", "native", "blank", "html", "react").contains(normalized)
                ? normalized
                : "full";
    }

    private boolean isVitePocModeEnabled() {
        try {
            return getResources().getBoolean(R.bool.vite_poc_mode);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private void initializeVitePocNativeLoadingSurface() {
        nativeLaunchOverlay = new FrameLayout(this);
        nativeLaunchOverlay.setBackgroundColor(Color.WHITE);
        nativeLoadingView = new NativeLoadingIndicatorView(this);
        nativeLoadingView.setAlpha(1f);
        nativeLoadingView.setVisibility(View.VISIBLE);

        String learningLanguage = getNativeLoadingPreference(NATIVE_LOADING_LEARNING_LANGUAGE, "en");
        String uiLocale = getNativeLoadingPreference(NATIVE_LOADING_UI_LOCALE, "en");
        nativeLoadingView.setSuperWaterLocale(uiLocale);
        NativeLoadingCatalog.applyFallback(nativeLoadingView, learningLanguage, uiLocale);
        nativeLoadingView.setLoadingTitle(NativeLoadingCatalog.getTitle(uiLocale));
        nativeLoadingStatuses = NativeLoadingCatalog.getStatuses(uiLocale);

        nativeLaunchOverlay.addView(
                nativeLoadingView,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        contentRoot.addView(
                nativeLaunchOverlay,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        nativeLoadingView.startAnimating();
        setNativeLoadingState("Foxies are stretching their tails...", 8);
        logNativeStartupStage("vite_poc_native_loader_initialized");
    }

    private void startVitePocWebViewAfterLoadingFrame() {
        if (nativeLoadingView == null) return;

        android.view.ViewTreeObserver observer = nativeLoadingView.getViewTreeObserver();
        android.view.ViewTreeObserver.OnDrawListener listener = new android.view.ViewTreeObserver.OnDrawListener() {
            @Override
            public void onDraw() {
                if (nativeLoadingFirstDrawObserved) return;
                nativeLoadingFirstDrawObserved = true;
                nativeLoadingFirstDrawAtMs = SystemClock.elapsedRealtime();
                logNativeStartupStage("native_loading_first_draw");
                if (observer.isAlive()) observer.removeOnDrawListener(this);

                nativeLoadingView.postOnAnimation(() -> {
                    if (isFinishing() || nativeLoadingFirstFrameObserved) return;
                    nativeLoadingFirstFrameObserved = true;
                    nativeLoadingFirstFrameAtMs = SystemClock.elapsedRealtime();
                    logNativeStartupStage("native_loading_first_frame_presented");
                    if ("native".equals(vitePocBaseline)) {
                        logNativeStartupStage("baseline_native_ready");
                        return;
                    }
                    beginVitePocWebViewStartup();
                });
            }
        };
        observer.addOnDrawListener(listener);
    }

    /**
     * Controlled baseline used only by the isolated Vite PoC APK. It draws a
     * plain Android surface first; WebView/HTML/React baselines all begin from
     * this same frame, without the animated FoxiesDeck loader in their path.
     */
    private void startVitePocMinimalNativeBaseline() {
        contentRoot.setBackgroundColor(Color.WHITE);
        android.view.View baselineSurface = new android.view.View(this);
        baselineSurface.setBackgroundColor(Color.WHITE);
        contentRoot.addView(
                baselineSurface,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );

        android.view.ViewTreeObserver observer = baselineSurface.getViewTreeObserver();
        android.view.ViewTreeObserver.OnDrawListener listener = new android.view.ViewTreeObserver.OnDrawListener() {
            @Override
            public void onDraw() {
                if (vitePocBaselineFirstDrawObserved) return;
                vitePocBaselineFirstDrawObserved = true;
                logNativeStartupStage("baseline_native_first_draw");
                if (observer.isAlive()) observer.removeOnDrawListener(this);

                baselineSurface.postOnAnimation(() -> {
                    logNativeStartupStage("baseline_native_frame_callback");
                    if ("native".equals(vitePocBaseline)) {
                        logNativeStartupStage("baseline_native_ready");
                    } else {
                        beginVitePocWebViewStartup();
                    }
                });
            }
        };
        observer.addOnDrawListener(listener);
    }

    private void beginVitePocWebViewStartup() {
        if (isFinishing() || contentRoot == null) return;
        vitePocWebViewStartupRequestedAtMs = SystemClock.elapsedRealtime();
        logNativeStartupStage("vite_poc_webview_wait_started");
        setNativeLoadingState("Waking up the card cave...", 24);
        NativeWebViewStartup.runWhenReady(
                this,
                getString(R.string.launchUrl),
                this::initializeWebView,
                this::initializeWebViewWithoutAsyncStartup
        );
    }

    private FrameLayout createNativeLaunchOverlay() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(Color.rgb(254, 101, 7));

        nativeSplashView = createNativeSplashView();
        overlay.addView(
                nativeSplashView,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );

        nativeLoadingView = new NativeLoadingIndicatorView(this);
        nativeLoadingView.setAlpha(0f);
        nativeLoadingView.setVisibility(View.INVISIBLE);
        overlay.addView(
                nativeLoadingView,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        return overlay;
    }

    private ImageView createNativeSplashView() {
        ImageView splash = new ImageView(this);
        splash.setImageResource(R.drawable.native_splash);
        splash.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        splash.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        return splash;
    }

    private void beginWebViewStartup() {
        if (isFinishing() || nativeLoadingView == null) return;

        // Show real catalog cards immediately. The WebView bridge may arrive
        // later on a cold or offline launch and then replaces this fallback
        // with the user's actual inventory cards.
        String nativeLoadingLearningLanguage = getNativeLoadingPreference(NATIVE_LOADING_LEARNING_LANGUAGE, "en");
        String nativeLoadingUiLocale = getNativeLoadingPreference(NATIVE_LOADING_UI_LOCALE, "en");
        nativeLoadingView.setSuperWaterLocale(nativeLoadingUiLocale);
        NativeLoadingCatalog.applyFallback(
                nativeLoadingView,
                nativeLoadingLearningLanguage,
                nativeLoadingUiLocale
        );
        // Apply the localized Super Water title explicitly as part of the
        // first native frame. The bridge can refine cards/statuses later, but
        // the production loader must never briefly render a blank title.
        nativeLoadingView.setLoadingTitle(NativeLoadingCatalog.getTitle(nativeLoadingUiLocale));
        nativeLoadingStatuses = NativeLoadingCatalog.getStatuses(nativeLoadingUiLocale);

        // Give the local wordmark one rendered frame before the loader takes
        // over. This is a visual handoff only; it does not delay WebView work.
        setNativeLoadingState("Foxies are stretching their tails...", 8);
        showNativeLoadingScreen();
        contentRoot.post(() -> NativeWebViewStartup.runWhenReady(
                this,
                getString(R.string.launchUrl),
                this::initializeWebView,
                this::initializeWebViewWithoutAsyncStartup
        ));
    }

    private void beginNativeLoadingVisualTest() {
        if (isFinishing() || nativeLoadingView == null) return;

        String uiLocale = getNativeLoadingPreference(NATIVE_LOADING_UI_LOCALE, "en");
        nativeLoadingView.setSuperWaterLocale(uiLocale);
        nativeLoadingView.setLoadingTitle(NativeLoadingCatalog.getTitle(uiLocale));
        nativeLoadingStatuses = NativeLoadingCatalog.getStatuses(uiLocale);

        // The visual test runs without a WebView bridge, so provide realistic
        // sample cards instead of exposing the renderer's placeholder values.
        nativeLoadingView.setLoadingCards(
                new String[]{"bacteria", "card", "efficiency", "courtesy", "abandon", "ability", "able", "about"},
                new String[]{"bakteri", "kart", "verimlilik", "nezaket", "terk etmek", "yetenek", "yapabilen", "hakkında"},
                new String[]{"bak-teer-ee-uh", "kart", "ih-fish-uhn-see", "kur-tuh-see", "uh-ban-duhn", "uh-bil-uh-tee", "ay-buhl", "uh-bout"},
                new String[]{
                        "Soap helps kill bacteria on your hands.",
                        "I sent a birthday card to my friend.",
                        "The new machine improved efficiency in the workshop.",
                        "He held the door open as a courtesy.",
                        "I can't abandon my plan just because it's raining.",
                        "I have the ability to learn fast.",
                        "I'm able to meet you after work.",
                        "Tell me about your trip."
                },
                new String[]{"B2", "A1", "C1", "C1", "B2", "A2", "A2", "A1"}
        );
        nativeLoadingTestStep = 0;
        showNativeLoadingScreen();
        advanceNativeLoadingTest();
    }

    private void showNativeEntrySurface(WebView sharedWebView) {
        // Android now renders the entry flow from the packaged React/Vite app.
        // Keep this legacy call-site as a no-op so persisted state, intent
        // extras, build flags, or navigation callbacks can never show the
        // separately implemented native intro/onboarding/auth/landing UI.
    }

    /**
     * The first native entry surface lives in the launch overlay. After a
     * successful auth handoff that overlay may already have been removed, but
     * the same WebView still needs a native landing surface on top of it. Keep
     * that re-entry host separate so the launch overlay lifecycle stays
     * unchanged.
     */
    private FrameLayout ensureNativeEntryHost() {
        if (nativeEntryHost != null) return nativeEntryHost;
        if (nativeLaunchOverlay != null) {
            nativeEntryHost = nativeLaunchOverlay;
            return nativeEntryHost;
        }
        if (contentRoot == null) return null;

        FrameLayout host = new FrameLayout(this);
        host.setBackgroundColor(Color.TRANSPARENT);
        contentRoot.addView(
                host,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        nativeEntryHost = host;
        return host;
    }

    private boolean isNativeEntryEnabled() {
        // Deliberately unconditional: no runtime resource or intent flag may
        // re-enable the legacy native entry screens in this Android client.
        return false;
    }

    private void requestNativeEntryBootstrap() {
        if (nativeEntryBootstrapInFlight || nativeEntryView == null || nativeEntryOffline) return;
        nativeEntryBootstrapInFlight = true;
        Thread thread = new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                URL endpoint = new URL(getNativeEntryBootstrapUrl());
                connection = (HttpURLConnection) endpoint.openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(5_000);
                connection.setReadTimeout(8_000);
                connection.setUseCaches(false);
                connection.setRequestProperty("Accept", "application/json");
                String cookie = CookieManager.getInstance().getCookie(endpoint.getProtocol() + "://" + endpoint.getAuthority());
                if (cookie != null && !cookie.trim().isEmpty()) {
                    connection.setRequestProperty("Cookie", cookie);
                }

                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) return;

                StringBuilder body = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        body.append(line);
                        if (body.length() > 120_000) return;
                    }
                }

                JSONObject snapshot = new JSONObject(body.toString());
                runOnUiThread(() -> applyNativeEntryBootstrap(snapshot));
            } catch (Exception ignored) {
                // The local snapshot remains authoritative for the first frame.
            } finally {
                if (connection != null) connection.disconnect();
                runOnUiThread(() -> nativeEntryBootstrapInFlight = false);
            }
        }, "foxiesdeck-native-entry-bootstrap");
        thread.start();
    }

    private String getNativeEntryBootstrapUrl() {
        Uri launchUri = Uri.parse(getString(R.string.launchUrl));
        return new Uri.Builder()
                .scheme(launchUri.getScheme())
                .encodedAuthority(launchUri.getEncodedAuthority())
                .path("/api/native-entry/bootstrap")
                .build()
                .toString();
    }

    private boolean isNativeLaunchDocument() {
        if (webView == null || webView.getUrl() == null) return false;
        try {
            String path = Uri.parse(webView.getUrl()).getPath();
            return "/native-launch".equals(path) || "/native-launch/".equals(path);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private boolean isOriginalWebLandingDocument() {
        if (webView == null || webView.getUrl() == null) return false;
        try {
            Uri current = Uri.parse(webView.getUrl());
            return isTrustedOrigin(current) && "/".equals(current.getPath());
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private String getOriginalWebLandingUrl() {
        Uri launchUri = Uri.parse(getString(R.string.launchUrl));
        Uri.Builder builder = new Uri.Builder()
                .scheme(launchUri.getScheme())
                .encodedAuthority(launchUri.getEncodedAuthority())
                .path("/");
        if (nativeEntryView != null && nativeEntryView.isMobileTutorial()) {
            builder.appendQueryParameter("mobileTutorial", "1");
        }
        return builder.build().toString();
    }

    private void ensureOriginalWebLanding() {
        if (nativeLoadingTestMode
                || nativeEntryOffline
                || nativeEntryView == null
                || !nativeEntryView.isAuthenticated()
                || webView == null
                || !isNativeEntryEnabled()
                || nativeEntryOriginalLandingRequested
                || nativeEntryOriginalLandingReady) return;

        String currentUrl = webView.getUrl();
        if (currentUrl != null) {
            try {
                Uri current = Uri.parse(currentUrl);
                boolean nativeQuery = "1".equals(current.getQueryParameter("native"))
                        || "1".equals(current.getQueryParameter("twa"));
                if (isTrustedOrigin(current) && "/".equals(current.getPath()) && !nativeQuery) {
                    nativeEntryOriginalLandingRequested = true;
                    return;
                }
            } catch (RuntimeException ignored) {
                // Fall through to the explicit original landing navigation.
            }
        }

        nativeEntryOriginalLandingRequested = true;
        nativeEntryTransitionInFlight = true;
        nativeEntryPendingRemotePath = "/";
        webView.loadUrl(getOriginalWebLandingUrl());
    }

    private void dispatchOriginalLandingHandoff(NativeEntryView expectedView, JSONObject state) {
        if (expectedView == null
                || expectedView != nativeEntryView
                || !nativeEntryOriginalLandingReady
                || webView == null) return;

        JSONObject safeState = state == null ? new JSONObject() : state;
        JSONObject overlay = safeState.optJSONObject("overlay");
        String overlayType = overlay == null ? "" : overlay.optString("type", "");
        String intent = null;
        if ("custom-card".equals(overlayType)) intent = "openCustomCards";
        else if ("random-cards".equals(overlayType)) intent = "openRandomCards";
        else if ("card-groups".equals(overlayType)) intent = "openCardGroups";
        else if ("image-translate".equals(overlayType)) intent = "openImageTranslate";
        else if ("card-podium".equals(overlayType)) intent = "openCardPodium";
        else if (safeState.optJSONObject("cardCenter") != null
                && safeState.optJSONObject("cardCenter").optBoolean("open", false)) intent = "openCardCenter";

        JSONObject payload = new JSONObject();
        try {
            payload.put("language", expectedView.getLearningLanguage());
            if ("card-podium".equals(overlayType) && overlay != null) {
                payload.put("cardId", overlay.optString("cardId", ""));
            }
            payload.put("nativeHandoff", safeState);
        } catch (Exception ignored) {
            return;
        }

        String serializedPayload = payload.toString();
        if (serializedPayload.length() > 24_000) serializedPayload = "{}";
        String serializedIntent = intent == null ? "" : intent;
        String targetSelector = "";
        if ("openCustomCards".equals(intent)) targetSelector = "[data-tutorial-layer=\"custom-card\"]";
        else if ("openRandomCards".equals(intent)) targetSelector = "[data-card-swipe-phase]";
        else if ("openCardGroups".equals(intent)) targetSelector = "[data-tutorial-layer=\"card-groups\"]";
        else if ("openImageTranslate".equals(intent)) targetSelector = "[data-tutorial-layer=\"image-translate\"]";
        else if ("openCardCenter".equals(intent)) targetSelector = "[data-mobile-card-center]";

        nativeEntryReleaseRequested = true;
        nativeEntryTransitionInFlight = true;
        String script = "(function(){"
                + "var intent=" + quoteForJavaScript(serializedIntent)
                + ",payload=" + serializedPayload
                + ",selector=" + quoteForJavaScript(targetSelector)
                + ",started=Date.now();"
                + "function release(){try{if(window.FoxiesDeckNativeApp){window.FoxiesDeckNativeApp.postMessage(JSON.stringify({id:'handoff-'+Date.now(),capability:'entry',method:'releaseNativeEntryAfterHandoff',args:[]}));return;}if(window.FoxiesDeckNativeEntry&&window.FoxiesDeckNativeEntry.releaseNativeEntryAfterHandoff)window.FoxiesDeckNativeEntry.releaseNativeEntryAfterHandoff();}catch(_){}}"
                + "function deliver(){"
                + "var ready=typeof window.__foxiesDeckNativeOpenIntent==='function'&&window.__foxiesDeckNativeLandingReady===true;"
                + "if(ready){if(intent){window.__foxiesDeckNativeOpenIntent(intent,payload);}window.setTimeout(release,220);return;}"
                + "if(Date.now()-started<12000)window.setTimeout(deliver,50);else release();"
                + "}deliver();})();";
        evaluateNativeEntryScript(script, false);
        nativeLoadingTestHandler.postDelayed(() -> {
            if (expectedView == nativeEntryView && nativeEntryOriginalLandingReady) {
                releaseNativeEntryAfterHandoffFallback();
            }
        }, 12_500L);
    }

    private void releaseNativeEntryAfterHandoffFallback() {
        if (!nativeEntryOriginalLandingReady || nativeEntryView == null) return;
        nativeEntryReleaseRequested = true;
        releaseNativeEntryToWeb();
    }

    private String getNativeRemotePath(String intent, JSONObject payload) {
        if (intent == null) return null;
        if ("openLeaderboard".equals(intent)) return "/leaderboard";
        if ("openStreakLeaderboard".equals(intent)) return "/leaderboard?mode=streaks";
        if ("openDayStreak".equals(intent)) return "/daily-streak";
        if ("openPricing".equals(intent)) return "/pricing";
        if ("openSubscriptionDetails".equals(intent)) return "/account/subscription";
        if ("openLearn".equals(intent)) return buildNativeLanguagePath("/learn", "active", payload);
        if ("openLearnedReview".equals(intent)) return buildNativeLanguagePath("/learn", "learned", payload);
        if ("openAsk".equals(intent)) {
            String language = normalizeNativeLanguage(payload == null ? null : payload.optString("language", "en"));
            String term = payload == null ? "" : payload.optString("term", "");
            String path = "/ask/" + Uri.encode(language);
            return term == null || term.isEmpty() ? path : path + "?term=" + Uri.encode(term);
        }
        if ("openImageTranslate".equals(intent)) return "/image-translate";
        if ("openTerms".equals(intent)) return "/terms";
        if ("openPrivacy".equals(intent)) return "/privacy";
        if ("openResetPassword".equals(intent)) return "/reset-password";
        if ("navigate".equals(intent) && payload != null) {
            String path = payload.optString("path", "");
            return isAllowedNativeRemotePath(path) ? path : null;
        }
        return null;
    }

    private String buildNativeLanguagePath(String route, String mode, JSONObject payload) {
        String language = normalizeNativeLanguage(payload == null ? null : payload.optString("language", "en"));
        return route + "?mode=" + Uri.encode(mode) + "&language=" + Uri.encode(language);
    }

    private String normalizeNativeLanguage(String language) {
        if (language == null || !language.matches("[A-Za-z]{2,8}(?:-[A-Za-z]{2,8})?")) return "en";
        return language;
    }

    private boolean isAllowedNativeRemotePath(String path) {
        if (path == null || path.isEmpty() || !path.startsWith("/") || path.startsWith("//")
                || path.contains("\\") || path.contains("..")) return false;
        String cleanPath;
        try {
            cleanPath = Uri.parse(path).getPath();
        } catch (RuntimeException ignored) {
            return false;
        }
        if (cleanPath == null) return false;
        String[] allowedPrefixes = {
                "/", "/games", "/ai-practice", "/ask", "/pricing", "/profile",
                "/leaderboard", "/daily-streak", "/image-translate", "/account/subscription",
                "/learn", "/card-draw", "/my-cards", "/learned", "/terms", "/privacy",
                "/refund", "/cookies", "/subscriptions", "/reset-password"
        };
        for (String prefix : allowedPrefixes) {
            if (cleanPath.equals(prefix) || cleanPath.startsWith(prefix + "/")) return true;
        }
        return false;
    }

    private void navigateRemoteToPath(String path) {
        if (webView == null || nativeEntryView == null || !isAllowedNativeRemotePath(path)) return;
        Uri launchUri = Uri.parse(getString(R.string.launchUrl));
        Uri parsed = Uri.parse(path);
        Uri.Builder targetBuilder = new Uri.Builder()
                .scheme(launchUri.getScheme())
                .encodedAuthority(launchUri.getEncodedAuthority())
                .path(parsed.getPath());
        if (parsed.getEncodedQuery() != null) targetBuilder.encodedQuery(parsed.getEncodedQuery());
        String target = targetBuilder.build().toString();
        nativeEntryPendingRemotePath = parsed.getPath()
                + (parsed.getEncodedQuery() == null ? "" : "?" + parsed.getEncodedQuery());
        nativeEntryTransitionInFlight = true;
        nativeEntryReleaseRequested = true;
        webView.loadUrl(target);
    }

    private String currentWebPathWithQuery() {
        if (webView == null || webView.getUrl() == null) return null;
        try {
            Uri current = Uri.parse(webView.getUrl());
            if (!isTrustedOrigin(current)) return null;
            String path = current.getPath() == null ? "/" : current.getPath();
            return path + (current.getEncodedQuery() == null ? "" : "?" + current.getEncodedQuery());
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private void maybeReleasePendingRemoteNavigation() {
        if (!nativeEntryTransitionInFlight
                || nativeEntryPendingRemotePath == null
                || nativeEntryView == null
                || ("/".equals(nativeEntryPendingRemotePath) && !nativeEntryOriginalLandingReady)) return;
        String currentPath = currentWebPathWithQuery();
        if (!nativeEntryPendingRemotePath.equals(currentPath)) return;
        nativeEntryReleaseRequested = true;
        releaseNativeEntryToWeb();
    }

    private void applyNativeEntryBootstrap(JSONObject snapshot) {
        if (nativeEntryView == null) return;

        String serialized = snapshot.toString();
        getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                .edit()
                .putString(NATIVE_ENTRY_CONTEXT, serialized)
                .apply();
        nativeEntryLastContext = serialized;
        nativeEntryView.setContextSnapshot(serialized);

        boolean authenticated = snapshot.optBoolean("authenticated", false);
        boolean onboardingCompleted = snapshot.optBoolean("onboardingCompleted", false);
        if (authenticated && onboardingCompleted) {
            setNativeEntryState("landing");
            nativeEntryView.showLanding();
        } else if (authenticated) {
            setNativeEntryState("onboarding");
            setNativeEntryRegistrationFlow(true);
            nativeEntryView.showOnboarding();
        } else if (!authenticated) {
            setNativeEntryState("intro");
            nativeEntryView.showIntro();
        }
        logNativeStartupStage("native_entry_bootstrap_applied");
        dispatchNativeEntrySnapshotToWeb();
    }

    private void dispatchNativeEntrySnapshotToWeb() {
        if (nativeEntryLastContext == null || nativeEntryLastContext.length() > 120_000) return;
        String script = "(function(){if(typeof window.__foxiesDeckNativeApplySnapshot==='function')"
                + "window.__foxiesDeckNativeApplySnapshot(" + quoteForJavaScript(nativeEntryLastContext) + ");})();";
        if (webView == null || !nativeEntryWebReady || !nativeEntryWebBridgeReady) {
            pendingNativeEntrySnapshotScript = script;
            return;
        }
        evaluateNativeEntryScript(script, false);
    }

    private void enqueueNativeEntryMutation(JSONObject mutation) {
        if (mutation == null) return;
        try {
            JSONArray pending = new JSONArray(getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .getString(NATIVE_ENTRY_PENDING_MUTATIONS, "[]"));
            if (pending.length() >= MAX_NATIVE_ENTRY_PENDING_MUTATIONS) {
                JSONArray trimmed = new JSONArray();
                for (int index = Math.max(0, pending.length() - MAX_NATIVE_ENTRY_PENDING_MUTATIONS + 1); index < pending.length(); index++) {
                    trimmed.put(pending.opt(index));
                }
                pending = trimmed;
            }
            pending.put(mutation);
            getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .edit()
                    .putString(NATIVE_ENTRY_PENDING_MUTATIONS, pending.toString())
                    .apply();
            flushNativeEntryMutations();
        } catch (Exception ignored) {
            // Local entry interaction must remain usable if storage is unavailable.
        }
    }

    private void flushNativeEntryMutations() {
        if (nativeEntryMutationInFlight || nativeEntryOffline || nativeEntryView == null) return;
        final JSONArray pending;
        try {
            pending = new JSONArray(getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .getString(NATIVE_ENTRY_PENDING_MUTATIONS, "[]"));
        } catch (Exception ignored) {
            return;
        }
        if (pending.length() == 0) return;

        final JSONObject mutation = pending.optJSONObject(0);
        if (mutation == null) {
            removeFirstNativeEntryMutation();
            flushNativeEntryMutations();
            return;
        }
        nativeEntryMutationInFlight = true;
        Thread thread = new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                URL endpoint = new URL(getNativeEntryMutationUrl());
                connection = (HttpURLConnection) endpoint.openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(5_000);
                connection.setReadTimeout(12_000);
                connection.setUseCaches(false);
                connection.setDoOutput(true);
                connection.setRequestProperty("Accept", "application/json");
                connection.setRequestProperty("Content-Type", "application/json");
                String cookie = CookieManager.getInstance().getCookie(endpoint.getProtocol() + "://" + endpoint.getAuthority());
                if (cookie != null && !cookie.trim().isEmpty()) connection.setRequestProperty("Cookie", cookie);
                byte[] body = mutation.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(body);
                }
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) {
                    if (status == 401 || status == 409) {
                        StringBuilder errorBody = new StringBuilder();
                        try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getErrorStream() != null ? connection.getErrorStream() : connection.getInputStream()))) {
                            String line;
                            while ((line = reader.readLine()) != null) {
                                errorBody.append(line);
                                if (errorBody.length() > 12_000) break;
                            }
                        } catch (Exception ignored) { }
                        final JSONObject error = new JSONObject();
                        try {
                            JSONObject parsedError = errorBody.length() == 0 ? new JSONObject() : new JSONObject(errorBody.toString());
                            error.put("errorCode", parsedError.optString("errorCode", "mutation_failed"));
                            error.put("message", parsedError.optString("message", ""));
                        } catch (Exception ignored) {
                            error.put("errorCode", status == 401 ? "auth_required" : "mutation_failed");
                        }
                        error.put("operation", mutation.optString("operation", ""));
                        error.put("sourceKey", mutation.optString("sourceKey", ""));
                        JSONArray sourceKeys = mutation.optJSONArray("sourceKeys");
                        if (sourceKeys != null) error.put("sourceKeys", sourceKeys);
                        runOnUiThread(() -> {
                            removeFirstNativeEntryMutation();
                            if (nativeEntryView != null) nativeEntryView.applyNativeData("mutationError", error);
                            flushNativeEntryMutations();
                        });
                    }
                    return;
                }
                StringBuilder responseBody = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        responseBody.append(line);
                        if (responseBody.length() > 140_000) return;
                    }
                }
                JSONObject response = new JSONObject(responseBody.toString());
                JSONObject bootstrap = response.optJSONObject("bootstrap");
                runOnUiThread(() -> {
                    removeFirstNativeEntryMutation();
                    if (bootstrap != null) applyNativeEntryBootstrap(bootstrap);
                    flushNativeEntryMutations();
                });
            } catch (Exception ignored) {
                // Keep the mutation queued for the next lifecycle/network opportunity.
            } finally {
                if (connection != null) connection.disconnect();
                runOnUiThread(() -> nativeEntryMutationInFlight = false);
            }
        }, "foxiesdeck-native-entry-mutation");
        thread.start();
    }

    private void requestNativeEntryData(String type) {
        if (nativeEntryView == null || nativeEntryOffline || type == null) return;
        String endpointType = type;
        String leaderboardMode = null;
        if (type.startsWith("leaderboard:")) {
            endpointType = "leaderboard";
            leaderboardMode = type.substring("leaderboard:".length());
            if (!("points".equals(leaderboardMode) || "streaks".equals(leaderboardMode) || "medals".equals(leaderboardMode))) return;
        } else if (!("groups".equals(type) || "missions".equals(type))) {
            return;
        }
        final String requestType = endpointType;
        final String responseType = type;
        final String responseMode = leaderboardMode;
        Thread thread = new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                URL endpoint = new URL(getNativeEntryDataUrl(requestType, nativeEntryView.getLearningLanguage(), responseMode));
                connection = (HttpURLConnection) endpoint.openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(5_000);
                connection.setReadTimeout(12_000);
                connection.setUseCaches(false);
                connection.setRequestProperty("Accept", "application/json");
                String cookie = CookieManager.getInstance().getCookie(endpoint.getProtocol() + "://" + endpoint.getAuthority());
                if (cookie != null && !cookie.trim().isEmpty()) connection.setRequestProperty("Cookie", cookie);
                if (connection.getResponseCode() < 200 || connection.getResponseCode() >= 300) return;
                StringBuilder body = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        body.append(line);
                        if (body.length() > 220_000) return;
                    }
                }
                JSONObject data = new JSONObject(body.toString());
                 runOnUiThread(() -> nativeEntryView.applyNativeData(responseType, data));
            } catch (Exception ignored) {
                // The local group sheet keeps its cached/empty state offline.
            } finally {
                if (connection != null) connection.disconnect();
            }
        }, "foxiesdeck-native-entry-data");
        thread.start();
    }

    private void requestNativeMissionClaim(String missionId) {
        if (missionId == null || missionId.length() > 120 || nativeEntryOffline) return;
        Thread thread = new Thread(() -> {
            try {
                JSONObject payload = new JSONObject();
                payload.put("missionId", missionId);
                JSONObject result = postNativeJson(getNativeApiUrl("/api/native-entry/missions"), payload, 8_000, 12_000);
                if (!"success".equals(result.optString("status"))) throw new IOException("mission_claim_failed");
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("missionClaim", result);
                    if (nativeEntryView != null) {
                        nativeEntryView.postDelayed(this::requestNativeEntryBootstrap, 1_650L);
                    } else {
                        requestNativeEntryBootstrap();
                    }
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("missionClaimError", new JSONObject());
                    if (nativeEntryView != null) nativeEntryView.showAuthError("The mission reward could not be claimed.");
                });
            }
        }, "foxiesdeck-native-entry-mission");
        thread.start();
    }

    private void requestNativeProfileMutation(JSONObject payload) {
        if (payload == null || nativeEntryOffline) return;
        Thread thread = new Thread(() -> {
            try {
                postNativeJson(getNativeEntryDataUrl("profile", null), payload, 8_000, 8_000);
                runOnUiThread(this::requestNativeEntryBootstrap);
            } catch (Exception ignored) {
                // The local selection remains visible until the next source-of-truth refresh.
            }
        }, "foxiesdeck-native-entry-profile");
        thread.start();
    }

    private void requestNativeOnboarding(String uiLocale, String learningLanguage, int profilePictureIndex) {
        Thread thread = new Thread(() -> {
            try {
                JSONObject payload = new JSONObject();
                payload.put("uiLocale", uiLocale == null ? "en" : uiLocale);
                payload.put("learningLanguage", learningLanguage == null ? "en" : learningLanguage);
                payload.put("profilePictureIndex", profilePictureIndex);
                postNativeJson(getNativeApiUrl("/api/native-entry/onboarding"), payload, 8_000, 10_000);
                runOnUiThread(() -> {
                    setNativeEntryState("landing");
                    setNativeEntryRegistrationFlow(false);
                    requestNativeEntryBootstrap();
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.showAuthError("Your onboarding preferences could not be saved.");
                });
            }
        }, "foxiesdeck-native-entry-onboarding");
        thread.start();
    }

    private void requestNativeEmailAuth(JSONObject payload) {
        if (payload == null || nativeEntryOffline) return;
        Thread thread = new Thread(() -> {
            try {
                JSONObject result = postNativeAuthJson(getNativeApiUrl("/api/native-auth"), payload);
                int status = result.optInt("_httpStatus", 500);
                if (status < 200 || status >= 300) {
                    String message = result.optString("message", "Authentication failed.");
                    runOnUiThread(() -> {
                        if (nativeEntryView != null) nativeEntryView.showAuthError(message);
                    });
                    return;
                }
                if (result.optBoolean("needsConfirmation", false)) {
                    String message = result.optString("message", "Check your inbox to confirm your account.");
                    runOnUiThread(() -> {
                        if (nativeEntryView != null) nativeEntryView.showAuthError(message);
                    });
                    return;
                }
                runOnUiThread(() -> {
                    setNativeEntryState("landing");
                    setNativeEntryRegistrationFlow(false);
                    requestNativeEntryBootstrap();
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.showAuthError("Authentication failed. Please try again.");
                });
            }
        }, "foxiesdeck-native-entry-auth");
        thread.start();
    }

    private void requestNativeCustomCard(JSONObject payload) {
        if (payload == null || nativeEntryOffline || nativeEntryView == null) return;
        Thread thread = new Thread(() -> {
            try {
                JSONObject generated = postNativeJson(
                        getNativeApiUrl("/api/cards/generate"),
                        payload,
                        8_000,
                        30_000
                );
                if (generated == null || generated.has("errorCode")) throw new IOException("custom_card_generation_failed");
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("customCardPreview", generated);
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("customCardError", new JSONObject());
                });
            }
        }, "foxiesdeck-native-entry-custom-card");
        thread.start();
    }

    private void requestNativeCustomCardSave(JSONObject payload) {
        if (payload == null || nativeEntryOffline || nativeEntryView == null) return;
        JSONObject generated = payload.optJSONObject("generated");
        if (generated == null) return;
        Thread thread = new Thread(() -> {
            try {
                generated.put("idempotencyKey", "native-" + UUID.randomUUID());
                JSONObject saved = postNativeJson(
                        getNativeApiUrl("/api/cards/offline-create"),
                        generated,
                        8_000,
                        15_000
                );
                if (saved == null || !"success".equals(saved.optString("status"))) throw new IOException("custom_card_save_failed");
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("customCard", saved);
                    requestNativeEntryBootstrap();
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("customCardError", new JSONObject());
                });
            }
        }, "foxiesdeck-native-entry-custom-card-save");
        thread.start();
    }

    private void requestNativeGemConversion(JSONObject payload) {
        if (payload == null || nativeEntryOffline || nativeEntryView == null) return;
        final String type = payload.optString("type", "");
        if (!("blue".equals(type) || "green".equals(type) || "purple".equals(type))) return;
        Thread thread = new Thread(() -> {
            try {
                JSONObject request = new JSONObject();
                request.put("type", type);
                request.put("idempotencyKey", "native-" + UUID.randomUUID());
                JSONObject result = postNativeJson(
                        getNativeApiUrl("/api/native-entry/gem-convert"),
                        request,
                        8_000,
                        12_000
                );
                if (!"success".equals(result.optString("status"))) throw new IOException("gem_conversion_failed");
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("gemConversion", result);
                    requestNativeEntryBootstrap();
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.showAuthError("The gem could not be converted.");
                });
            }
        }, "foxiesdeck-native-gem-conversion");
        thread.start();
    }

    private void requestNativePurchaseVerification(String productId, JSONObject purchaseResult) {
        if (productId == null || purchaseResult == null || nativeEntryOffline || nativeEntryView == null) return;
        if (!("basic_monthly".equals(productId)
                || "basic_yearly".equals(productId)
                || "pro_monthly".equals(productId)
                || "pro_yearly".equals(productId))) return;

        if (!"success".equals(purchaseResult.optString("status"))) {
            JSONObject error = new JSONObject();
            try {
                error.put("status", "error");
                error.put("errorCode", "purchase_failed");
                error.put("message", purchaseResult.optString("message", "Google Play checkout failed."));
            } catch (Exception ignored) { }
            nativeEntryView.applyNativeData("purchaseError", error);
            return;
        }

        String purchaseToken = purchaseResult.optString("purchaseToken", "");
        if (purchaseToken.isEmpty() || purchaseToken.length() > 8_000) {
            nativeEntryView.applyNativeData("purchaseError", new JSONObject());
            return;
        }

        Thread thread = new Thread(() -> {
            try {
                JSONObject request = new JSONObject();
                request.put("purchaseToken", purchaseToken);
                request.put("productId", productId);
                JSONObject result = postNativeJson(
                        getNativeApiUrl("/api/native-entry/purchase"),
                        request,
                        8_000,
                        30_000
                );
                JSONObject safeResult = new JSONObject();
                safeResult.put("status", result.optString("status", "error"));
                safeResult.put("message", result.optString("message", ""));
                if (result.has("data")) safeResult.put("data", result.opt("data"));
                runOnUiThread(() -> {
                    if (nativeEntryView == null) return;
                    if ("success".equals(safeResult.optString("status"))) {
                        nativeEntryView.applyNativeData("purchase", safeResult);
                        requestNativeEntryBootstrap();
                    } else {
                        nativeEntryView.applyNativeData("purchaseError", safeResult);
                    }
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("purchaseError", new JSONObject());
                });
            }
        }, "foxiesdeck-native-purchase-verification");
        thread.start();
    }

    private void requestNativeImageTranslate(JSONObject payload) {
        if (payload == null || nativeEntryOffline || nativeEntryView == null) return;
        Thread thread = new Thread(() -> {
            try {
                JSONObject result = postNativeJson(
                        getNativeApiUrl("/api/cards/image-text-translate"),
                        payload,
                        8_000,
                        70_000
                );
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageTranslateResult", result);
                });
            } catch (NativeRequestException error) {
                JSONObject detail = new JSONObject();
                try {
                    detail.put("errorCode", error.errorCode);
                    detail.put("status", error.status);
                } catch (Exception ignored) { }
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageTranslateError", detail);
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageTranslateError", new JSONObject());
                });
            }
        }, "foxiesdeck-native-image-translate");
        thread.start();
    }

    private void requestNativeImageWordTranslate(JSONObject payload) {
        if (payload == null || nativeEntryOffline || nativeEntryView == null) return;
        String word = payload.optString("word", "").trim();
        String locale = payload.optString("locale", "en").trim();
        String sourceLanguage = payload.optString("sourceLanguage", "").trim();
        String clickedLanguage = payload.optString("clickedLanguage", "").trim();
        if (word.isEmpty() || word.length() > 160 || locale.isEmpty() || sourceLanguage.isEmpty()) return;
        if (!clickedLanguage.equals(sourceLanguage) && !clickedLanguage.equals(locale)) return;

        Thread thread = new Thread(() -> {
            try {
                JSONObject request = new JSONObject();
                request.put("locale", locale);
                request.put("term", word);
                request.put("targetLanguage", sourceLanguage);
                request.put("direction", clickedLanguage.equals(sourceLanguage)
                        ? "learning-to-native"
                        : "native-to-learning");
                JSONObject generated = postNativeJson(
                        getNativeApiUrl("/api/cards/generate"),
                        request,
                        8_000,
                        30_000
                );
                if (generated == null || generated.has("errorCode")) throw new IOException("image_word_translation_failed");
                JSONObject result = new JSONObject();
                result.put("generatedCard", generated);
                result.put("clickedWord", word);
                result.put("clickedLanguage", clickedLanguage);
                result.put("sentenceSource", payload.optString("sourceText", ""));
                result.put("sentenceTranslation", payload.optString("translatedText", ""));
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageWordDetail", result);
                });
            } catch (NativeRequestException error) {
                JSONObject detail = new JSONObject();
                try {
                    detail.put("errorCode", error.errorCode);
                    detail.put("status", error.status);
                } catch (Exception ignored) { }
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageWordDetailError", detail);
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageWordDetailError", new JSONObject());
                });
            }
        }, "foxiesdeck-native-image-word-translate");
        thread.start();
    }

    private void requestNativeImageWordAction(JSONObject payload) {
        if (payload == null || nativeEntryOffline || nativeEntryView == null) return;
        if (!"add".equals(payload.optString("action", ""))) return;
        JSONObject generated = payload.optJSONObject("generatedCard");
        if (generated == null) return;
        Thread thread = new Thread(() -> {
            try {
                generated.put("idempotencyKey", "native-image-word-" + UUID.randomUUID());
                JSONObject saved = postNativeJson(
                        getNativeApiUrl("/api/cards/offline-create"),
                        generated,
                        8_000,
                        15_000
                );
                if (saved == null || !"success".equals(saved.optString("status"))) {
                    throw new IOException("image_word_add_failed");
                }
                runOnUiThread(() -> {
                    if (nativeEntryView != null) {
                        nativeEntryView.applyNativeData("imageWordAdded", saved);
                        requestNativeEntryBootstrap();
                    }
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageWordActionError", new JSONObject());
                });
            }
        }, "foxiesdeck-native-image-word-action");
        thread.start();
    }

    private void requestNativeImageTranslationAction(JSONObject payload) {
        if (payload == null || nativeEntryOffline || nativeEntryView == null) return;
        String action = payload.optString("action", "");
        if (!("list".equals(action) || "save".equals(action) || "delete".equals(action))) return;
        Thread thread = new Thread(() -> {
            try {
                JSONObject result = postNativeJson(
                        getNativeApiUrl("/api/native-entry/image-translations"),
                        payload,
                        8_000,
                        20_000
                );
                String responseType = "list".equals(action)
                        ? "imageTranslationsList"
                        : "save".equals(action) ? "imageTranslationSaved" : "imageTranslationDeleted";
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData(responseType, result);
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    if (nativeEntryView != null) nativeEntryView.applyNativeData("imageTranslationActionError", new JSONObject());
                });
            }
        }, "foxiesdeck-native-image-translation-action");
        thread.start();
    }

    private static final class NativeRequestException extends IOException {
        final int status;
        final String errorCode;

        NativeRequestException(int status, String errorCode) {
            super("native_request_" + status + (errorCode == null || errorCode.isEmpty() ? "" : "_" + errorCode));
            this.status = status;
            this.errorCode = errorCode == null ? "" : errorCode;
        }
    }

    private JSONObject postNativeJson(String endpointUrl, JSONObject payload, int connectTimeout, int readTimeout) throws Exception {
        HttpURLConnection connection = null;
        try {
            URL endpoint = new URL(resolveNativeEntryPath(endpointUrl));
            connection = (HttpURLConnection) endpoint.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(connectTimeout);
            connection.setReadTimeout(readTimeout);
            connection.setUseCaches(false);
            connection.setDoOutput(true);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "application/json");
            String cookie = CookieManager.getInstance().getCookie(endpoint.getProtocol() + "://" + endpoint.getAuthority());
            Log.d(NATIVE_ENTRY_LOG_TAG, "Native POST " + endpoint.getPath()
                    + " cookiePresent=" + (cookie != null && !cookie.trim().isEmpty())
                    + " cookieLength=" + (cookie == null ? 0 : cookie.length()));
            if (cookie != null && !cookie.trim().isEmpty()) connection.setRequestProperty("Cookie", cookie);
            byte[] body = payload.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(body);
            }
            int status = connection.getResponseCode();
            StringBuilder responseBody = new StringBuilder();
            java.io.InputStream input = status >= 200 && status < 400
                    ? connection.getInputStream()
                    : connection.getErrorStream();
            if (input != null) {
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(input))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        responseBody.append(line);
                        if (responseBody.length() > 140_000) break;
                    }
                }
            }
            String responsePreview = responseBody.toString();
            String errorCode = "";
            try {
                errorCode = new JSONObject(responsePreview).optString("errorCode", "");
            } catch (Exception ignored) { }
            Log.d(NATIVE_ENTRY_LOG_TAG, "Native POST response " + endpoint.getPath()
                    + " status=" + status
                    + " bodyLength=" + responsePreview.length()
                    + (errorCode.isEmpty() ? "" : " errorCode=" + errorCode));
            if (status < 200 || status >= 300) throw new NativeRequestException(status, errorCode);
            return new JSONObject(responseBody.toString());
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private JSONObject postNativeAuthJson(String endpointUrl, JSONObject payload) throws Exception {
        HttpURLConnection connection = null;
        URL endpoint = new URL(endpointUrl);
        try {
            connection = (HttpURLConnection) endpoint.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(8_000);
            connection.setReadTimeout(15_000);
            connection.setUseCaches(false);
            connection.setDoOutput(true);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "application/json");
            String cookie = CookieManager.getInstance().getCookie(endpoint.getProtocol() + "://" + endpoint.getAuthority());
            if (cookie != null && !cookie.trim().isEmpty()) connection.setRequestProperty("Cookie", cookie);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            persistNativeResponseCookies(endpoint, connection);
            java.io.InputStream input = status >= 200 && status < 400
                    ? connection.getInputStream()
                    : connection.getErrorStream();
            StringBuilder responseBody = new StringBuilder();
            if (input != null) {
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(input))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        responseBody.append(line);
                        if (responseBody.length() > 30_000) break;
                    }
                }
            }
            JSONObject result = new JSONObject(responseBody.length() == 0 ? "{}" : responseBody.toString());
            result.put("_httpStatus", status);
            return result;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void persistNativeResponseCookies(URL endpoint, HttpURLConnection connection) {
        try {
            java.util.List<String> cookies = connection.getHeaderFields().get("Set-Cookie");
            if (cookies == null) return;
            String origin = endpoint.getProtocol() + "://" + endpoint.getAuthority();
            CookieManager cookieManager = CookieManager.getInstance();
            for (String setCookie : cookies) {
                if (setCookie == null || setCookie.trim().isEmpty()) continue;
                cookieManager.setCookie(origin, setCookie.split(";", 2)[0]);
            }
            cookieManager.flush();
        } catch (Exception ignored) {
            // Auth cookies are best-effort here; the WebView can still refresh its session.
        }
    }

    private String resolveNativeEntryPath(String endpointUrl) {
        if (endpointUrl.startsWith("http://") || endpointUrl.startsWith("https://")) return endpointUrl;
        Uri launchUri = Uri.parse(getString(R.string.launchUrl));
        return new Uri.Builder()
                .scheme(launchUri.getScheme())
                .encodedAuthority(launchUri.getEncodedAuthority())
                .path(endpointUrl.startsWith("/") ? endpointUrl : "/" + endpointUrl)
                .build()
                .toString();
    }

    private String getNativeApiUrl(String path) {
        Uri launchUri = Uri.parse(getString(R.string.launchUrl));
        return new Uri.Builder()
                .scheme(launchUri.getScheme())
                .encodedAuthority(launchUri.getEncodedAuthority())
                .path(path)
                .build()
                .toString();
    }

    private void removeFirstNativeEntryMutation() {
        try {
            JSONArray pending = new JSONArray(getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .getString(NATIVE_ENTRY_PENDING_MUTATIONS, "[]"));
            JSONArray remaining = new JSONArray();
            for (int index = 1; index < pending.length(); index++) remaining.put(pending.opt(index));
            getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .edit()
                    .putString(NATIVE_ENTRY_PENDING_MUTATIONS, remaining.toString())
                    .apply();
        } catch (Exception ignored) {
            // Leave the queue untouched when it cannot be decoded.
        }
    }

    private String getNativeEntryMutationUrl() {
        Uri launchUri = Uri.parse(getString(R.string.launchUrl));
        return new Uri.Builder()
                .scheme(launchUri.getScheme())
                .encodedAuthority(launchUri.getEncodedAuthority())
                .path("/api/native-entry/mutate")
                .build()
                .toString();
    }

    private String getNativeEntryDataUrl(String type, String language) {
        return getNativeEntryDataUrl(type, language, null);
    }

    private String getNativeEntryDataUrl(String type, String language, String mode) {
        Uri launchUri = Uri.parse(getString(R.string.launchUrl));
        Uri.Builder builder = new Uri.Builder()
                .scheme(launchUri.getScheme())
                .encodedAuthority(launchUri.getEncodedAuthority())
                .path("/api/native-entry/" + type)
                .appendQueryParameter("language", language == null ? "en" : language);
        if (mode != null) builder.appendQueryParameter("mode", mode);
        return builder.build().toString();
    }

    private String resolveNativeEntryInitialState() {
        if (nativeEntryView != null && nativeEntryView.isAuthenticated()
                && !nativeEntryView.isMobileTutorial()) {
            return "landing";
        }
        if ("onboarding".equals(nativeEntryState) || "auth".equals(nativeEntryState)) {
            return nativeEntryState;
        }
        return "intro";
    }

    private NativeEntryView.Listener createNativeEntryListener() {
        return new NativeEntryView.Listener() {
            @Override
            public void onIntroStart() {
                nativeEntryRegistrationAfterOnboarding = false;
                setNativeEntryState("onboarding");
                if (nativeEntryView != null) {
                    nativeEntryView.setOnboardingStep(0);
                    setNativeEntryRegistrationFlow(true);
                    nativeEntryView.showOnboarding(true);
                }
            }

            @Override
            public void onIntroLogin() {
                setNativeEntryState("auth");
                if (nativeEntryView != null) {
                    setNativeEntryRegistrationFlow(false);
                    nativeEntryView.showAuth();
                }
            }

            @Override
            public void onOnboardingComplete(String uiLocale, String learningLanguage, int profilePictureIndex) {
                if (nativeEntryView != null && nativeEntryView.isAuthenticated()) {
                    requestNativeOnboarding(uiLocale, learningLanguage, profilePictureIndex);
                    return;
                }
                setNativeEntryState("auth");
                if (nativeEntryView != null) {
                    nativeEntryView.setOnboardingStep(2);
                    nativeEntryView.setOnboardingPreferences(uiLocale, learningLanguage, profilePictureIndex);
                    nativeEntryView.setEmailMode(nativeEntryRegistrationAfterOnboarding);
                    setNativeEntryRegistrationFlow(nativeEntryRegistrationAfterOnboarding);
                    nativeEntryRegistrationAfterOnboarding = false;
                    nativeEntryView.showAuth();
                }
            }

            @Override
            public void onAuthModeChanged(boolean register) {
                setNativeEntryState("auth");
                setNativeEntryRegistrationFlow(register);
            }

            @Override
            public void onRegistrationRequested() {
                nativeEntryRegistrationAfterOnboarding = true;
                setNativeEntryState("onboarding");
                setNativeEntryRegistrationFlow(true);
                if (nativeEntryView != null) {
                    nativeEntryView.setOnboardingStep(0);
                    nativeEntryView.showOnboarding();
                }
            }

            @Override
            public void onGoogleAuth(boolean register, String nextPath) {
                setNativeEntryState("auth");
                String script = "(function(){if(typeof window.__foxiesDeckNativeStartGoogleAuth==='function')"
                        + "window.__foxiesDeckNativeStartGoogleAuth("
                        + (register ? "true" : "false") + ","
                        + quoteForJavaScript(nextPath) + ");})();";
                // Keep intro/onboarding/auth native while the browser handles
                // Google. The trusted remote WebView stays hidden underneath
                // and receives the callback without exposing its WebView auth
                // gateway or intro screen.
                dispatchNativeGoogleAuthScript(script);
            }

            @Override
            public void onEmailAuth(
                    boolean register,
                    String displayName,
                    String email,
                    String password,
                    String nextPath,
                    boolean consentAccepted
            ) {
                setNativeEntryState("auth");
                if (register && !consentAccepted) {
                    if (nativeEntryView != null) {
                        nativeEntryView.showAuthError(
                                nativeEntryCopy == null
                                        ? "Please accept the Terms of Service and Privacy Policy to register."
                                        : nativeEntryCopy.get(
                                                getNativeEntryLocale(),
                                                "register.consentRequired"
                                        )
                        );
                    }
                    return;
                }

                try {
                    JSONObject payload = new JSONObject();
                    payload.put("mode", register ? "register" : "login");
                    payload.put("displayName", displayName == null ? "" : displayName);
                    payload.put("email", email == null ? "" : email);
                    payload.put("password", password == null ? "" : password);
                    payload.put("consent", consentAccepted ? "on" : "");
                    payload.put("next", nextPath == null ? "/" : nextPath);
                    if (register && nativeEntryView != null && nativeEntryView.hasOnboardingPreferences()) {
                        payload.put("onboardingUi", nativeEntryView.getSelectedNativeLanguage());
                        payload.put("learningLanguage", nativeEntryView.getSelectedLearningLanguage());
                        payload.put("profilePictureIndex", nativeEntryView.getSelectedProfilePicture());
                    }
                    requestNativeEmailAuth(payload);
                } catch (Exception ignored) {
                    if (nativeEntryView != null) nativeEntryView.showAuthError("Authentication failed.");
                }
            }

            @Override
            public void onNativeIntent(String intent, JSONObject payload) {
                if (intent == null || !intent.matches("[A-Za-z][A-Za-z0-9_-]{1,48}")) return;
                if (nativeEntryView != null && nativeEntryView.handleLocalIntent(intent, payload)) return;

                String remotePath = getNativeRemotePath(intent, payload);
                if (remotePath != null) {
                    navigateRemoteToPath(remotePath);
                }
            }

            @Override
            public void onNativeMutation(JSONObject payload) {
                if (payload == null || !payload.has("operation")) return;
                try {
                    payload.put("mutationId", UUID.randomUUID().toString());
                    if (nativeEntryView != null) {
                        nativeEntryView.applyOptimisticMutation(payload);
                        nativeEntryLastContext = nativeEntryView.getContextSnapshot();
                        getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                                .edit()
                                .putString(NATIVE_ENTRY_CONTEXT, nativeEntryLastContext)
                                .apply();
                    }
                    enqueueNativeEntryMutation(payload);
                } catch (Exception ignored) {
                    // A failed local queue write must not interrupt the native flow.
                }
            }

            @Override
            public void onNativeDataRequest(String type) {
                requestNativeEntryData(type);
            }

            @Override
            public void onNativeCustomCard(JSONObject payload) {
                if (payload != null && "save".equals(payload.optString("action"))) {
                    requestNativeCustomCardSave(payload);
                } else {
                    requestNativeCustomCard(payload);
                }
            }

            @Override
            public void onNativeGemConversion(JSONObject payload) {
                requestNativeGemConversion(payload);
            }

            @Override
            public void onNativeProfileMutation(JSONObject payload) {
                requestNativeProfileMutation(payload);
            }

            @Override
            public void onNativePurchase(String productId, JSONObject purchaseResult) {
                requestNativePurchaseVerification(productId, purchaseResult);
            }

            @Override
            public void onNativeImageTranslate(JSONObject payload) {
                requestNativeImageTranslate(payload);
            }

            @Override
            public void onNativeImageWordTranslate(JSONObject payload) {
                requestNativeImageWordTranslate(payload);
            }

            @Override
            public void onNativeImageWordAction(JSONObject payload) {
                requestNativeImageWordAction(payload);
            }

            @Override
            public void onNativeImageTranslationAction(JSONObject payload) {
                requestNativeImageTranslationAction(payload);
            }

            @Override
            public void onNativeMissionClaim(String missionId) {
                requestNativeMissionClaim(missionId);
            }

            @Override
            public void onBackRequested() {
                if (nativeEntryView != null && nativeEntryRegistrationAfterOnboarding
                        && "onboarding".equals(nativeEntryState)) {
                    nativeEntryRegistrationAfterOnboarding = false;
                    setNativeEntryState("auth");
                    setNativeEntryRegistrationFlow(false);
                    nativeEntryView.showAuth(true);
                    return;
                }

                if (nativeEntryView != null && (nativeEntryView.isRegistrationFlow()
                        || nativeEntryView.hasOnboardingPreferences())
                        && "auth".equals(nativeEntryState)) {
                    setNativeEntryState("onboarding");
                    setNativeEntryRegistrationFlow(true);
                    nativeEntryView.showOnboarding(false, true);
                    return;
                }

                setNativeEntryState("intro");
                if (nativeEntryView != null) nativeEntryView.showIntro(true);
            }

            @Override
            public void onForgotPassword() {
                dispatchNativeEntryScript(
                        "(function(){if(typeof window.__foxiesDeckNativeOpenIntent==='function')"
                                + "window.__foxiesDeckNativeOpenIntent('openResetPassword',null);})();",
                        true
                );
            }

            @Override
            public void onNativeEvent(String eventName) {
                if (eventName == null || !eventName.matches("[a-z0-9_]{1,64}")) return;
                if (!nativeEntryWebReady) return;
                dispatchNativeEntryScript(
                        "(function(){if(typeof window.__foxiesDeckNativeTrack==='function')"
                                + "window.__foxiesDeckNativeTrack("
                                + quoteForJavaScript(eventName) + ");})();",
                        false
                );
            }
        };
    }

    private String getNativeEntryLocale() {
        return getSharedPreferences(NATIVE_LOADING_PREFERENCES, MODE_PRIVATE)
                .getString(NATIVE_LOADING_UI_LOCALE, "en");
    }

    private void setNativeEntryState(String state) {
        if (state == null || !state.matches("intro|onboarding|auth|landing")) return;
        nativeEntryState = state;
        getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                .edit()
                .putString(NATIVE_ENTRY_STATE, state)
                .apply();
    }

    private void setNativeEntryRegistrationFlow(boolean register) {
        getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                .edit()
                .putBoolean(NATIVE_ENTRY_REGISTER_FLOW, register)
                .apply();
        if (nativeEntryView != null) nativeEntryView.setRegistrationMode(register);
    }

    private void advanceNativeLoadingTest() {
        if (!nativeLoadingTestMode || isFinishing() || nativeLoadingView == null) return;

        String[] statuses = {
                "Foxies are stretching their tails...",
                "Waking up the card cave...",
                "Shuffling the word deck...",
                "Checking the foxie guest list...",
                "Opening the word door...",
                "Taking the cozy offline path...",
                "Opening the welcome gate!",
                "Cards are ready to play!"
        };
        int[] progress = {8, 24, 48, 60, 68, 76, 88, 100};
        int lastStep = statuses.length - 1;
        setNativeLoadingState(statuses[nativeLoadingTestStep], progress[nativeLoadingTestStep]);
        if (nativeLoadingTestStep < lastStep) {
            nativeLoadingTestStep += 1;
            nativeLoadingTestHandler.postDelayed(
                    nativeLoadingTestRunnable,
                    NATIVE_LOADING_TEST_STEP_DELAY_MS
            );
        }
    }

    private void showNativeLoadingScreen() {
        if (nativeLoadingView == null || nativeLaunchOverlay == null) return;

        nativeLoadingView.setVisibility(View.VISIBLE);
        nativeLoadingView.startAnimating();
        nativeLoadingView.animate()
                .alpha(1f)
                .setDuration(180L)
                .start();

        if (nativeSplashView != null) {
            ImageView splash = nativeSplashView;
            splash.animate()
                    .alpha(0f)
                    .setDuration(180L)
                    .withEndAction(() -> splash.setVisibility(View.GONE))
                    .start();
        }
    }

    private void initializeWebView() {
        initializeWebView(true);
    }

    private void initializeWebView(boolean asyncStartupReady) {
        if (webView != null || isFinishing()) return;

        boolean isServiceWorkerCleanupRestart = vitePocReinitializingWebViewAfterServiceWorkerPreflight;

        Trace.beginSection("FD:LauncherActivity.initializeWebView");
        if (!isServiceWorkerCleanupRestart) {
            nativeWebViewInitStartedAtMs = SystemClock.elapsedRealtime();
            logNativeStartupStage(asyncStartupReady
                    ? "webview_startup_ready"
                    : "webview_startup_direct_fallback");
            setNativeLoadingState("Waking up the card cave...", 24);
            logNativeStartupStage("webview_init_started");
            logNativeStartupStage("webview_instance_preheat_started");
        } else {
            logNativeStartupStage("vite_webview_recreated_after_service_worker_cleanup");
        }

        Trace.beginSection("FD:WebView.preconnectAndClient");
        if (!isServiceWorkerCleanupRestart) {
            if (!isQaNetworkIsolatedBuild()) {
                NativeWebViewStartup.preconnectAfterStartup(this, getString(R.string.launchUrl));
            }
            NativeMediaStore mediaStore = new NativeMediaStore(this);
            mediaWebViewClient = new LocalMediaWebViewClient(
                    this,
                    mediaStore,
                    this::handleNativePageStarted,
                    this::handleNativePageCommitVisible,
                    this::handleNativePageFinished
            );
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            // Workbox requests run through WebView's ServiceWorkerController,
            // not only the page's WebViewClient. Install this before creating
            // the WebView so bundled media works on a cold per-device cache.
            ServiceWorkerController.getInstance().setServiceWorkerClient(
                    mediaWebViewClient.createServiceWorkerClient()
            );
        }
        Trace.endSection();

        Trace.beginSection("FD:new WebView");
        if (vitePocMode && vitePocCdpEnabled) {
            // The profiling APK has a separate application ID and never ships
            // to production. Remote debugging is deliberately enabled only
            // for explicitly requested PoC diagnostic launches.
            WebView.setWebContentsDebuggingEnabled(true);
        }
        webView = new WebView(this);
        Trace.endSection();
        Trace.beginSection("FD:WebView.settingsAndClients");
        mediaWebViewClient.attachWebView(webView);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        // The app owns its responsive typography. Do not let the Android
        // system font-scale preference resize WebView text and destabilize
        // the mobile layout.
        settings.setTextZoom(100);
        settings.setAllowFileAccess(isNativeEntryEnabled());
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        }

        CookieManager.getInstance().setAcceptCookie(true);
        // Keep the native launch overlay above the WebView until the first
        // committed web frame. This avoids a black intermediate surface and
        // keeps the native three-dot loader independent of WebView startup.
        webView.setBackgroundColor(Color.TRANSPARENT);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (LauncherActivity.this.isQaNetworkIsolatedBuild()) {
                    filePathCallback.onReceiveValue(null);
                    Log.i(FILE_PICKER_LOG_TAG, "Blocked file/camera picker in isolated QA package.");
                    return true;
                }
                if (LauncherActivity.this.isDebuggableBuild()) {
                    Log.i(FILE_PICKER_LOG_TAG, "onShowFileChooser entered; capture="
                            + fileChooserParams.isCaptureEnabled()
                            + " acceptTypeCount=" + fileChooserParams.getAcceptTypes().length);
                }
                if (pendingFileChooserCallback != null) {
                    pendingFileChooserCallback.onReceiveValue(null);
                }
                deletePendingCameraCapture();

                pendingFileChooserCallback = filePathCallback;
                Intent chooserIntent;
                try {
                    chooserIntent = fileChooserParams.isCaptureEnabled() && acceptsImage(fileChooserParams)
                            ? createCameraCaptureIntent()
                            : fileChooserParams.createIntent();
                    if (LauncherActivity.this.isDebuggableBuild()) {
                        Log.i(FILE_PICKER_LOG_TAG, "launch action=" + chooserIntent.getAction()
                                + " type=" + chooserIntent.getType()
                                + " capture=" + fileChooserParams.isCaptureEnabled());
                    }
                    startActivityForResult(chooserIntent, FILE_CHOOSER_REQUEST_CODE);
                    if (LauncherActivity.this.isDebuggableBuild()) {
                        Log.i(FILE_PICKER_LOG_TAG, "launch accepted by ActivityManager");
                    }
                } catch (Exception launchError) {
                    if (LauncherActivity.this.isDebuggableBuild()) {
                        Log.e(FILE_PICKER_LOG_TAG, "launch failed; chooser activity unavailable or rejected", launchError);
                    }
                    deletePendingCameraCapture();
                    pendingFileChooserCallback = null;
                    filePathCallback.onReceiveValue(null);
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (LauncherActivity.this.isQaNetworkIsolatedBuild()) {
                    request.deny();
                    Log.i(NATIVE_STARTUP_LOG_TAG, "Blocked WebView permission request in isolated QA package.");
                    return;
                }
                if (!isTrustedOrigin(request.getOrigin()) || !requestsAudioOnly(request)) {
                    request.deny();
                    return;
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                        && checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                        != PackageManager.PERMISSION_GRANTED) {
                    pendingAudioPermissionRequest = request;
                    requestPermissions(
                            new String[]{Manifest.permission.RECORD_AUDIO},
                            AUDIO_PERMISSION_REQUEST_CODE
                    );
                    return;
                }

                request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingAudioPermissionRequest == request) {
                    pendingAudioPermissionRequest = null;
                }
            }
        });

        webView.setWebViewClient(mediaWebViewClient);

        Trace.endSection();
        Trace.beginSection("FD:WebView.javascriptBridges");
        if (!isQaNetworkIsolatedBuild()) {
            billingBridge = new NativeBillingBridge(this);
        }
        if (vitePocMode) {
            boolean webMessageListenerSupported = WebViewFeature.isFeatureSupported(
                    WebViewFeature.WEB_MESSAGE_LISTENER
            );
            if (webMessageListenerSupported) {
                Set<String> nativeMessageOrigins = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
                        "https://www.foxiesdeck.com",
                        "https://foxiesdeck.com"
                )));
                try {
                    capabilitiesAsyncBridge = new NativeCapabilitiesAsyncBridge(
                            webView,
                            mediaWebViewClient::isVerifiedPackagedViteCapabilityDocument,
                            LauncherActivity.this::dispatchViteNativeCapability
                    );
                    WebViewCompat.addWebMessageListener(
                            webView,
                            "FoxiesDeckNativeApp",
                            nativeMessageOrigins,
                            capabilitiesAsyncBridge
                    );
                    if (billingBridge != null) {
                        asyncBillingBridge = new NativeBillingAsyncBridge(
                                billingBridge,
                                webView,
                                mediaWebViewClient::isVerifiedPackagedVitePage
                        );
                        WebViewCompat.addWebMessageListener(
                                webView,
                                "FoxiesDeckNativeBillingAsync",
                                nativeMessageOrigins,
                                asyncBillingBridge
                        );
                    }
                    viteNativeBridgeReady = true;
                } catch (RuntimeException bridgeSetupError) {
                    Log.e(NATIVE_STARTUP_LOG_TAG, "Secure Vite WebMessageListener setup failed", bridgeSetupError);
                    showViteBridgeCompatibilityError();
                }
            } else {
                showViteBridgeCompatibilityError();
            }
            textToSpeechBridge = new NativeTextToSpeechBridge(
                    this,
                    webView,
                    mediaWebViewClient::isVerifiedPackagedVitePage,
                    true
            );
            vibrationBridge = new NativeVibrationBridge(this);
        } else {
            // Existing installed Next.js shells retain their legacy bridge
            // contract. New Vite APKs never install a JavaScript interface.
            webView.addJavascriptInterface(billingBridge, "FoxiesDeckNativeBilling");
            textToSpeechBridge = new NativeTextToSpeechBridge(this, webView, null, false);
            webView.addJavascriptInterface(textToSpeechBridge, "FoxiesDeckNativeSpeech");
            vibrationBridge = new NativeVibrationBridge(this);
            webView.addJavascriptInterface(vibrationBridge, "FoxiesDeckNativeVibration");
            webView.addJavascriptInterface(nativeLoadingBridge, "FoxiesDeckNativeLoading");
            webView.addJavascriptInterface(nativeEntryBridge, "FoxiesDeckNativeEntry");
        }
        Trace.endSection();

        Trace.beginSection("FD:WebView.attachToWindow");
        contentRoot.addView(
                webView,
                0,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        if (!isServiceWorkerCleanupRestart) {
            nativeWebViewSetupFinishedAtMs = SystemClock.elapsedRealtime();
            logNativeStartupStage("webview_setup_finished");
        }
        Trace.endSection();

        // The native entry surface owns a small local WebView while this
        // trusted WebView remains alive underneath it. This is required for
        // OAuth PKCE state and the native callback bridge to survive the
        // native intro/auth surface.
        showNativeEntrySurface(webView);

        // The app must never wait for Play Core. The native loader can remain
        // visible while the update check runs independently in the background.
        if (isServiceWorkerCleanupRestart) {
            vitePocReinitializingWebViewAfterServiceWorkerPreflight = false;
            Uri localLaunch = vitePocPendingLaunchAfterServiceWorkerPreflight;
            vitePocPendingLaunchAfterServiceWorkerPreflight = null;
            if (localLaunch == null) {
                logNativeStartupStage("legacy_sw_preflight_restart_missing_launch");
                setNativeLoadingState("The local app could not be reopened safely.", 48);
            } else {
                logNativeStartupStage("legacy_sw_preflight_fresh_webview_navigation");
                webView.loadUrl(localLaunch.toString());
            }
        } else {
            setNativeLoadingState("Shuffling the word deck...", 48);
            continueLaunch();
            // Meta is deliberately initialized after WebView setup and after the
            // first navigation has been scheduled. Its events remain explicit and
            // allowlisted; a slow analytics SDK cannot extend the loader window.
            contentRoot.post(() -> NativeMetaAnalytics.initialize(getApplication()));
            contentRoot.post(this::checkForImmediateUpdate);
        }
        Trace.endSection();
    }

    private void initializeWebViewWithoutAsyncStartup() {
        if (webView != null || isFinishing()) return;

        logNativeStartupStage("webview_startup_fallback");
        initializeWebView(false);
    }

    private void setNativeLoadingState(String status, int progressPercent) {
        nativeLoadingFallbackStatus = status;
        nativeLoadingProgressPercent = progressPercent;
        logNativeStartupStage("loading_state_" + progressPercent);
        String displayStatus = status;
        if (nativeLoadingStatuses != null) {
            int statusIndex = nativeLoadingStatusIndex(progressPercent);
            if (statusIndex >= 0 && statusIndex < nativeLoadingStatuses.length
                    && nativeLoadingStatuses[statusIndex] != null
                    && !nativeLoadingStatuses[statusIndex].isEmpty()) {
                displayStatus = nativeLoadingStatuses[statusIndex];
            }
        }
        if (nativeLoadingView != null) {
            nativeLoadingView.setLoadingState(displayStatus, progressPercent);
            if (vitePocMode) {
                nativeLoadingView.setLoadingDetail(getVitePocLoadingDetail(progressPercent));
            } else {
                nativeLoadingView.setLoadingDetail("");
            }
        }
    }

    private String getVitePocLoadingDetail(int progressPercent) {
        switch (progressPercent) {
            case 8:
                return "Android uygulaması ve yerel açılış ekranı hazırlanıyor.\n"
                        + "Vite/React henüz başlamadı.";
            case 24:
                if (nativeWebViewInitStartedAtMs > 0L) {
                    return "WebView sağlayıcısı hazır; WebView örneği, ayarlar ve yerel dosya köprüsü kuruluyor.";
                }
                return "Android WebView sağlayıcısının arka plan ve UI başlangıcı bekleniyor.\n"
                        + "Hazır olmadan WebView oluşturulamıyor.";
            case 48:
                return "WebView ve yerel dosya köprüsü kuruldu.\n"
                        + "Vite arayüzü APK'den açılacak; Vercel Next ekranı indirilmiyor.";
            case 60:
                return "APK'deki index.html ve CSS/JavaScript WebView'e veriliyor.\n"
                        + "Yerel React bundle'ının okunup çalıştırılması bekleniyor.";
            case 68:
                return "React root ile Auth, Theme ve Subscription provider'ları kuruluyor.\n"
                        + "Supabase Auth oturum durumu kontrol ediliyor.";
            case 88:
                return "React ekranının etkileşime hazır sinyali bekleniyor.\n"
                        + "Sinyal gelir gelmez loader kapanacak.";
            case 100:
                return "React ekranı etkileşime hazır.\n"
                        + "Native loader hemen kapatılıyor.";
            default:
                return "Yerel React/Vite ekranının hazırlanması bekleniyor.";
        }
    }

    private static int nativeLoadingStatusIndex(int progressPercent) {
        switch (progressPercent) {
            case 8: return 0;
            case 24: return 1;
            case 48: return 2;
            case 60: return 3;
            case 68: return 4;
            case 76: return 5;
            case 88: return 6;
            case 100: return 7;
            default: return -1;
        }
    }

    private void handleNativePageCommitVisible(String url, long callbackElapsedRealtimeMs) {
        logNativeWebViewCallback("on_page_commit_visible", url, callbackElapsedRealtimeMs);
        if (vitePocServiceWorkerPreflightInProgress
                && url != null
                && url.startsWith("https://www.foxiesdeck.com/_vite-poc/__native_preflight__.html")) {
            logNativeStartupStage("legacy_sw_preflight_document_committed");
            runVitePocServiceWorkerPreflight();
            return;
        }
        // A history back navigation can commit a cached root document without
        // producing a useful page-finished callback. Check here as well so the
        // native landing is restored before the remote root can remain visible.
        maybeRestoreNativeEntryForRoot();
        maybeReleasePendingRemoteNavigation();
        nativeLoadingPageCommitted = true;
        if (nativeFirstPageCommitAtMs == 0L) {
            nativeFirstPageCommitAtMs = callbackElapsedRealtimeMs;
        }
        logNativeStartupStage("first_page_commit");
        captureNativeWebNavigationTiming();
        if (isOfflineScreenVisible()) {
            // The bundled offline shell does not boot the remote React app, so
            // it cannot send the regular bootstrap/cards/essential-data
            // bridge signals. Its first committed frame is the ready screen.
            nativeLoadingCardsReceived = true;
            nativeLoadingBootstrapReady = true;
            nativeLoadingEssentialDataReady = true;
            nativeBootstrapReadyAtMs = nativeFirstPageCommitAtMs;
            nativeEssentialDataReadyAtMs = nativeFirstPageCommitAtMs;
            maybeHideNativeLaunchOverlay();
            return;
        }

        setNativeLoadingState("Checking the foxie guest list...", 68);
        maybeHideNativeLaunchOverlay();
        suppressWebBootstrapOverlay();
        if (webView != null) {
            nativeLoadingTestHandler.postDelayed(this::flushNativeEntryScriptAfterRelease, 250L);
            webView.postDelayed(() -> {
                if (nativeLoadingPageCommitted && !nativeLoadingCardsReceived) {
                    nativeLoadingCardsReceived = true;
                    maybeHideNativeLaunchOverlay();
                }
            }, 220L);
        }
    }

    private void handleNativePageStarted(String url, long callbackElapsedRealtimeMs) {
        logNativeWebViewCallback("on_page_started", url, callbackElapsedRealtimeMs);
        if (nativePageStartedAtMs == 0L) {
            nativePageStartedAtMs = callbackElapsedRealtimeMs;
        }
        logNativeStartupStage("page_started");
        maybeRestoreNativeEntryForRoot();
    }

    private void handleNativePageFinished(String url, long callbackElapsedRealtimeMs) {
        logNativeWebViewCallback("on_page_finished", url, callbackElapsedRealtimeMs);
        maybeRestoreNativeEntryForRoot();
        maybeReleasePendingRemoteNavigation();
    }

    private void logNativeWebViewCallback(
            String callback,
            String url,
            long callbackElapsedRealtimeMs
    ) {
        if (!nativeLoadingDiagnosticsEnabled) return;

        long handlerElapsedRealtimeMs = SystemClock.elapsedRealtime();
        Uri parsedUrl = Uri.parse(url == null ? "" : url);
        String scheme = parsedUrl.getScheme();
        String host = parsedUrl.getAuthority();
        String path = parsedUrl.getPath();
        String safeUrl;
        if ("about".equalsIgnoreCase(scheme)) {
            safeUrl = "about:" + (path == null ? "" : path);
        } else {
            safeUrl = (scheme == null ? "" : scheme + ":")
                    + (host == null ? "" : "//" + host)
                    + (path == null ? "" : path);
        }
        Log.i(
                NATIVE_STARTUP_LOG_TAG,
                "stage=webview_" + callback + "_callback"
                        + " callback_elapsed_ms=" + Math.max(0L, callbackElapsedRealtimeMs - nativeLaunchStartedAtMs)
                        + " handler_elapsed_ms=" + Math.max(0L, handlerElapsedRealtimeMs - nativeLaunchStartedAtMs)
                        + " post_dispatch_delay_ms=" + Math.max(0L, handlerElapsedRealtimeMs - callbackElapsedRealtimeMs)
                        + " process_elapsed_ms=" + Math.max(
                                0L,
                                callbackElapsedRealtimeMs - NativeWebViewStartup.getProcessStartedAtElapsedRealtimeMs()
                        )
                        + " url=" + safeUrl
        );
    }

    /**
     * The remote WebView is kept alive underneath the local landing surface.
     * When a remote page navigates back to the root route (for example through
     * Android Back), restore the local landing as soon as the root navigation
     * is committed instead of waiting for the remote root React tree to paint.
     * This also keeps a stale remote landing frame from becoming visible.
     */
    private void maybeRestoreNativeEntryForRoot() {
        if (nativeLoadingTestMode
                || nativeEntryOffline
                || nativeEntryVisible
                || webView == null
                || !isNativeEntryEnabled()
                || nativeEntryOriginalLandingRequested
                || nativeEntryOriginalLandingReady
                || nativeEntryTransitionInFlight) return;

        String url = webView.getUrl();
        if (url == null) return;

        Uri parsed;
        try {
            parsed = Uri.parse(url);
        } catch (RuntimeException ignored) {
            return;
        }

        if (!isTrustedOrigin(parsed) || !"/".equals(parsed.getPath())) return;
        if (nativeEntryLastContext != null) {
            try {
                if (new JSONObject(nativeEntryLastContext).optBoolean("authenticated", false)) return;
            } catch (Exception ignored) {
                // The next bridge context update remains authoritative.
            }
        }
        showNativeEntrySurface(webView);
    }

    private void captureNativeWebNavigationTiming() {
        if (!nativeLoadingDiagnosticsEnabled || webView == null || isOfflineScreenVisible()) return;

        String script = "(function(){"
                + "var n=performance.getEntriesByType('navigation')[0];"
                + "if(!n)return '';"
                + "var p=performance.getEntriesByType('paint');"
                + "var fp=p.find(function(e){return e.name==='first-paint';});"
                + "var fcp=p.find(function(e){return e.name==='first-contentful-paint';});"
                + "return JSON.stringify({"
                + "request_start_ms:n.requestStart,response_start_ms:n.responseStart,"
                + "response_end_ms:n.responseEnd,dom_interactive_ms:n.domInteractive,"
                + "dom_content_loaded_ms:n.domContentLoadedEventEnd,load_event_end_ms:n.loadEventEnd,"
                + "first_paint_ms:fp?fp.startTime:null,"
                + "first_contentful_paint_ms:fcp?fcp.startTime:null,"
                + "navigation_type:n.type"
                + "});"
                + "})()";
        webView.evaluateJavascript(script, rawResult -> {
            if (rawResult == null || "null".equals(rawResult)) return;
            try {
                Object decoded = new JSONTokener(rawResult).nextValue();
                if (decoded instanceof String) {
                    recordNativeWebNavigationTiming((String) decoded);
                }
            } catch (Exception ignored) {
                // Diagnostics must never affect the launch flow.
            }
        });
    }

    private void suppressWebBootstrapOverlay() {
        if (webView == null) {
            markNativeLoadingBootstrapReady();
            return;
        }

        String script = "(function(){"
                + "var styleId='foxiesdeck-native-bootstrap-suppression';"
                + "var style=document.getElementById(styleId);"
                + "if(!style){"
                + "style=document.createElement('style');"
                + "style.id=styleId;"
                + "style.textContent='[data-mobile-gateway-bootstrap]{display:none!important;visibility:hidden!important;pointer-events:none!important;}';"
                + "(document.head||document.documentElement).appendChild(style);"
                + "}"
                + "function hideBootstrap(){"
                + "document.querySelectorAll('[data-mobile-gateway-bootstrap]').forEach(function(node){node.style.setProperty('display','none','important');});"
                + "}"
                + "hideBootstrap();"
                + "if(!window.__foxiesdeckNativeBootstrapObserver){"
                + "var observer=new MutationObserver(hideBootstrap);"
                + "observer.observe(document.documentElement,{childList:true,subtree:true});"
                + "window.__foxiesdeckNativeBootstrapObserver=observer;"
                + "}"
                + "return 'suppressed';"
                + "})()";
        try {
            webView.evaluateJavascript(script, ignored -> markNativeLoadingBootstrapReady());
        } catch (RuntimeException ignored) {
            markNativeLoadingBootstrapReady();
        }
    }

    private void markNativeLoadingBootstrapReady() {
        runOnUiThread(() -> {
            nativeLoadingBootstrapReady = true;
            if (nativeBootstrapReadyAtMs == 0L) {
                nativeBootstrapReadyAtMs = SystemClock.elapsedRealtime();
            }
            logNativeStartupStage("bootstrap_ready");
            setNativeLoadingState("Opening the welcome gate!", 88);
            maybeHideNativeLaunchOverlay();
        });
    }

    private void showViteBridgeCompatibilityError() {
        Log.e(NATIVE_STARTUP_LOG_TAG,
                "Packaged Vite UI blocked: secure main-frame WebMessageListener is unavailable.");
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) return;
            new AlertDialog.Builder(LauncherActivity.this)
                    .setTitle("Android component update required")
                    .setMessage("FoxiesDeck needs an updated Android System WebView to open securely. "
                            + "Update Android System WebView or Chrome, then open the app again.")
                    .setCancelable(false)
                    .setPositiveButton("Close", (dialog, which) -> finish())
                    .show();
        });
    }

    void showVitePocStartupFailure(String failedPath, int statusOrErrorCode) {
        runOnUiThread(() -> {
            if (!vitePocMode || vitePocHandoffCompleted || vitePocStartupFailureDialogVisible
                    || isFinishing() || isDestroyed() || webView == null) return;

            vitePocStartupFailureDialogVisible = true;
            String safePath = failedPath == null || failedPath.isEmpty() ? "/<unknown>" : failedPath;
            Log.e(NATIVE_STARTUP_LOG_TAG,
                    "Packaged Vite startup resource failed; no remote UI fallback will be attempted."
                            + " path=" + safePath + " status_or_error=" + statusOrErrorCode);
            logNativeStartupStage("vite_bundle_startup_resource_failed");
            if (nativeLoadingView != null) {
                nativeLoadingView.stopAnimating();
                nativeLoadingView.setLoadingState("The local app could not start.", 0);
                nativeLoadingView.setLoadingDetail("A required on-device file could not be loaded. Your saved data is unchanged.");
            }

            new AlertDialog.Builder(this)
                    .setTitle("FoxiesDeck could not start")
                    .setMessage("A required file from the installed app could not be loaded. Your saved data has not been changed.")
                    .setCancelable(false)
                    .setPositiveButton("Retry", (dialog, which) -> {
                        vitePocStartupFailureDialogVisible = false;
                        if (nativeLoadingView != null) {
                            setNativeLoadingState("Opening the word door...", 60);
                            nativeLoadingView.startAnimating();
                        }
                        webView.stopLoading();
                        webView.reload();
                    })
                    .setNegativeButton("Close", (dialog, which) -> finish())
                    .setOnDismissListener(dialog -> vitePocStartupFailureDialogVisible = false)
                    .show();
        });
    }

    private void maybeHideNativeLaunchOverlay() {
        // In the Vite PoC, only the real React screen's measured interactive
        // milestone may release the native loader. Legacy remote-shell signals
        // must not cause an early handoff or hide part of the Vite startup.
        if (vitePocMode) return;
        if (nativeEntryVisible) return;
        if (nativeLoadingPageCommitted
                && nativeLoadingCardsReceived
                && nativeLoadingBootstrapReady
                && (nativeLoadingLocalDataReady || nativeLoadingEssentialDataReady)) {
            hideNativeLaunchOverlay();
        }
    }

    private String getNativeLoadingPreference(String key, String fallback) {
        return getSharedPreferences(NATIVE_LOADING_PREFERENCES, MODE_PRIVATE)
                .getString(key, fallback);
    }

    private JSONObject getPerformanceDeviceInfo() {
        JSONObject device = new JSONObject();
        try {
            PackageInfo appInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? appInfo.getLongVersionCode()
                    : appInfo.versionCode;
            device.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
            device.put("model", Build.MODEL == null ? "" : Build.MODEL);
            device.put("android_release", Build.VERSION.RELEASE == null ? "" : Build.VERSION.RELEASE);
            device.put("android_api_level", Build.VERSION.SDK_INT);
            device.put("app_version", (appInfo.versionName == null ? "" : appInfo.versionName)
                    + " (" + versionCode + ")");

            String webViewPackage = "";
            String webViewVersion = "";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                PackageInfo webViewInfo = WebView.getCurrentWebViewPackage();
                if (webViewInfo != null) {
                    webViewPackage = webViewInfo.packageName == null ? "" : webViewInfo.packageName;
                    webViewVersion = webViewInfo.versionName == null ? "" : webViewInfo.versionName;
                }
            }
            device.put("webview_package", webViewPackage);
            device.put("webview_version", webViewVersion);
        } catch (Exception ignored) {
            // Incomplete device metadata must not affect app launch.
        }
        return device;
    }

    private void persistNativeStartupSnapshot() {
        if (nativeStartupSnapshotSaved
                || nativeLoadingTestMode
                || nativeStartupCompletedAtMs == 0L) {
            return;
        }

        android.content.SharedPreferences preferences = getSharedPreferences(
                NATIVE_PERFORMANCE_PREFERENCES,
                MODE_PRIVATE
        );
        String ownerHash = preferences.getString(NATIVE_PERFORMANCE_OWNER_HASH, "");
        if (!preferences.getBoolean(NATIVE_PERFORMANCE_ENABLED, false)
                || ownerHash == null
                || !ownerHash.matches("[a-f0-9]{64}")) {
            return;
        }

        try {
            JSONObject event = new JSONObject();
            JSONObject stages = new JSONObject();
            long totalStartupMs = Math.min(
                    300_000L,
                    Math.max(0L, nativeStartupCompletedAtMs - nativeLaunchStartedAtMs)
            );
            putDuration(stages, "activity_to_webview_ms", nativeWebViewInitStartedAtMs, nativeLaunchStartedAtMs);
            putDuration(stages, "webview_setup_ms", nativeWebViewSetupFinishedAtMs, nativeWebViewInitStartedAtMs);
            putDuration(stages, "document_start_to_page_started_ms", nativePageStartedAtMs, nativeDocumentLoadStartedAtMs);
            putDuration(stages, "page_started_to_commit_ms", nativeFirstPageCommitAtMs, nativePageStartedAtMs);
            putDuration(stages, "document_commit_ms", nativeFirstPageCommitAtMs, nativeDocumentLoadStartedAtMs);
            putDuration(stages, "page_commit_to_shell_handoff_ms", nativeBootstrapReadyAtMs, nativeFirstPageCommitAtMs);
            putDuration(stages, "profile_bootstrap_ms", nativeProfileDataReadyAtMs, nativeDocumentLoadStartedAtMs);
            putDuration(stages, "essential_data_ms", nativeEssentialDataReadyAtMs, nativeFirstPageCommitAtMs);

            event.put("event_id", UUID.randomUUID().toString());
            event.put("captured_at", newUtcTimestamp());
            event.put("owner_hash", ownerHash);
            event.put("device", getPerformanceDeviceInfo());
            event.put("startup_ms", totalStartupMs);
            event.put("startup_stage_ms", stages);
            if (nativeWebNavigationTiming != null) {
                event.put("web_navigation_timing", nativeWebNavigationTiming);
            }

            JSONArray pending = new JSONArray(preferences.getString(NATIVE_PERFORMANCE_PENDING, "[]"));
            JSONArray updated = new JSONArray();
            for (int index = Math.max(0, pending.length() - 7); index < pending.length(); index++) {
                JSONObject previous = pending.optJSONObject(index);
                if (previous != null) updated.put(previous);
            }
            updated.put(event);
            preferences.edit().putString(NATIVE_PERFORMANCE_PENDING, updated.toString()).apply();
            nativeStartupSnapshotSaved = true;
        } catch (Exception ignored) {
            // Startup diagnostics are optional and must never affect launch.
        }
    }

    private void recordNativeWebNavigationTiming(String payload) {
        if (!nativeLoadingDiagnosticsEnabled || payload == null || payload.length() > 4000) return;

        try {
            JSONObject input = new JSONObject(payload);
            JSONObject sanitized = new JSONObject();
            String[] numericKeys = {
                    "request_start_ms",
                    "response_start_ms",
                    "response_end_ms",
                    "dom_interactive_ms",
                    "dom_content_loaded_ms",
                    "load_event_end_ms",
                    "first_paint_ms",
                    "first_contentful_paint_ms"
            };
            for (String key : numericKeys) {
                if (!input.has(key) || input.isNull(key)) continue;
                double value = input.optDouble(key, Double.NaN);
                if (Double.isFinite(value) && value >= 0d && value <= 300_000d) {
                    sanitized.put(key, value);
                }
            }
            String navigationType = input.optString("navigation_type", "");
            if (navigationType.matches("[a-zA-Z-]{1,32}")) {
                sanitized.put("navigation_type", navigationType);
            }
            nativeWebNavigationTiming = sanitized;
            Log.i(
                    NATIVE_STARTUP_LOG_TAG,
                    "stage=web_navigation_timing"
                            + " elapsed_ms=" + Math.max(0L, SystemClock.elapsedRealtime() - nativeLaunchStartedAtMs)
                            + " progress=" + nativeLoadingProgressPercent
                            + " timing=" + sanitized
            );
        } catch (Exception ignored) {
            // Diagnostics must never affect the launch flow.
        }
    }

    private static void putDuration(JSONObject target, String key, long end, long start) throws Exception {
        if (end > 0L && start > 0L && end >= start) {
            target.put(key, Math.min(300_000L, end - start));
        }
    }

    private static String startupSpan(String name, long startAtMs, long endAtMs) {
        if (startAtMs <= 0L || endAtMs < startAtMs) return name + "_ms=unavailable";
        return name + "_ms=" + (endAtMs - startAtMs);
    }

    private void logVitePocStartupProfile() {
        if (!vitePocMode || !nativeLoadingDiagnosticsEnabled || vitePocStartupProfileLogged) return;
        if (nativeStartupCompletedAtMs <= 0L) return;
        vitePocStartupProfileLogged = true;

        long firstContentFrameAtMs = vitePocScreenFirstDrawAtMs > 0L
                ? vitePocScreenFirstDrawAtMs
                : vitePocFirstContentfulPaintAtMs;
        long processStartedAtMs = NativeWebViewStartup.getProcessStartedAtElapsedRealtimeMs();
        long applicationCreatedAtMs = NativeWebViewStartup.getApplicationCreatedAtElapsedRealtimeMs();
        long backgroundStartupReadyAtMs = NativeWebViewStartup.getBackgroundStartupReadyAtElapsedRealtimeMs();
        long uiStartupReadyAtMs = NativeWebViewStartup.getUiStartupReadyAtElapsedRealtimeMs();
        String profile = "stage=vite_poc_startup_profile"
                + " elapsed_ms=" + Math.max(0L, nativeStartupCompletedAtMs - nativeLaunchStartedAtMs)
                + " " + startupSpan("process_to_application_create", processStartedAtMs, applicationCreatedAtMs)
                + " " + startupSpan("application_create_to_activity", applicationCreatedAtMs, nativeLaunchStartedAtMs)
                + " " + startupSpan("process_to_activity", processStartedAtMs, nativeLaunchStartedAtMs)
                + " " + startupSpan("activity_to_native_loader_draw", nativeLaunchStartedAtMs, nativeLoadingFirstDrawAtMs)
                + " " + startupSpan("activity_to_native_loader_frame", nativeLaunchStartedAtMs, nativeLoadingFirstFrameAtMs)
                + " " + startupSpan("process_to_native_loader_frame", processStartedAtMs, nativeLoadingFirstFrameAtMs)
                + " " + startupSpan("process_to_background_webview_ready", processStartedAtMs, backgroundStartupReadyAtMs)
                + " " + startupSpan("process_to_webview_ui_ready", processStartedAtMs, uiStartupReadyAtMs)
                + " " + startupSpan("loader_frame_to_webview_init_request", nativeLoadingFirstFrameAtMs, vitePocWebViewStartupRequestedAtMs)
                + " " + startupSpan("loader_frame_to_webview_init", nativeLoadingFirstFrameAtMs, nativeWebViewInitStartedAtMs)
                + " " + startupSpan("webview_create_and_setup", nativeWebViewInitStartedAtMs, nativeWebViewSetupFinishedAtMs)
                + " " + startupSpan("document_start_to_page_started", nativeDocumentLoadStartedAtMs, nativePageStartedAtMs)
                + " " + startupSpan("page_started_to_commit", nativePageStartedAtMs, nativeFirstPageCommitAtMs)
                + " " + startupSpan("page_commit_to_vite_bundle", nativeFirstPageCommitAtMs, vitePocBundleEntryAtMs)
                + " " + startupSpan("bundle_to_first_contentful_paint", vitePocBundleEntryAtMs, vitePocFirstContentfulPaintAtMs)
                + " " + startupSpan("first_contentful_paint_to_react_commit", vitePocFirstContentfulPaintAtMs, vitePocReactDomCommittedAtMs)
                + " " + startupSpan("react_dom_commit_to_screen_draw", vitePocReactDomCommittedAtMs, vitePocScreenFirstDrawAtMs)
                + " " + startupSpan("screen_draw_to_interactive", vitePocScreenFirstDrawAtMs, vitePocScreenInteractiveAtMs)
                + " " + startupSpan("activity_to_react_first_draw", nativeLaunchStartedAtMs, firstContentFrameAtMs)
                + " " + startupSpan("activity_to_react_interactive", nativeLaunchStartedAtMs, vitePocScreenInteractiveAtMs)
                + " " + startupSpan("process_to_react_interactive", processStartedAtMs, vitePocScreenInteractiveAtMs)
                + " " + startupSpan("interactive_to_loader_handoff", vitePocScreenInteractiveAtMs, vitePocOverlayHideRequestedAtMs)
                + " " + startupSpan("loader_handoff_fade", vitePocOverlayHideRequestedAtMs, nativeStartupCompletedAtMs)
                + " " + startupSpan("activity_to_react_visible", nativeLaunchStartedAtMs, nativeStartupCompletedAtMs);
        Log.i(NATIVE_STARTUP_LOG_TAG, profile);
    }

    private void finishVitePocHandoffOnReactReady() {
        if (!vitePocMode || vitePocHandoffCompleted || webView == null
                || nativeLaunchOverlay == null || nativeLoadingView == null || isFinishing()) return;

        // The React interactive milestone is the PoC handoff condition.
        // Do not gate the native loader on a later WebView compositor callback.
        vitePocHandoffCompleted = true;
        logNativeStartupStage("vite_poc_react_ready_handoff");
        setNativeLoadingState("Cards are ready to play!", 100);
        hideNativeLaunchOverlay();
    }

    private static String newUtcTimestamp() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date());
    }

    private synchronized void acknowledgeNativePerformanceSnapshot(String eventId) {
        android.content.SharedPreferences preferences = getSharedPreferences(
                NATIVE_PERFORMANCE_PREFERENCES,
                MODE_PRIVATE
        );
        try {
            JSONArray pending = new JSONArray(preferences.getString(NATIVE_PERFORMANCE_PENDING, "[]"));
            JSONArray remaining = new JSONArray();
            for (int index = 0; index < pending.length(); index++) {
                JSONObject event = pending.optJSONObject(index);
                if (event != null && !eventId.equals(event.optString("event_id"))) {
                    remaining.put(event);
                }
            }
            preferences.edit().putString(NATIVE_PERFORMANCE_PENDING, remaining.toString()).apply();
        } catch (Exception ignored) {
            preferences.edit().remove(NATIVE_PERFORMANCE_PENDING).apply();
        }
    }

    private final class NativeLoadingBridge {
        @JavascriptInterface
        public void setPreferences(String learningLanguage, String uiLocale) {
            logNativeStartupStage("bridge_preferences");
            getSharedPreferences(NATIVE_LOADING_PREFERENCES, MODE_PRIVATE)
                    .edit()
                    .putString(NATIVE_LOADING_LEARNING_LANGUAGE, learningLanguage)
                    .putString(NATIVE_LOADING_UI_LOCALE, uiLocale)
                    .apply();
        }

        @JavascriptInterface
        public void logStage(String stage) {
            if (stage == null || !stage.matches("[a-z0-9_.-]{1,80}")) return;
            logNativeStartupStage("web_" + stage);
        }

        @JavascriptInterface
        public void completeVitePocServiceWorkerPreflight() {
            if (!vitePocMode) return;
            boolean saved = getSharedPreferences(NATIVE_LOADING_PREFERENCES, MODE_PRIVATE)
                    .edit()
                    .putInt(VITE_LEGACY_SW_PREFLIGHT_VERSION_KEY, VITE_LEGACY_SW_PREFLIGHT_VERSION)
                    .commit();
            logNativeStartupStage(saved
                    ? "legacy_sw_preflight_success_persisted"
                    : "legacy_sw_preflight_success_not_persisted");
            WebView current = webView;
            if (current != null) current.post(LauncherActivity.this::restartWebViewAfterViteServiceWorkerCleanup);
        }

        @JavascriptInterface
        public void reportVitePocMilestone(String name, int javascriptElapsedMs) {
            if (!vitePocMode || name == null || !name.matches("[a-z0-9_.-]{1,64}")) return;
            long elapsed = Math.max(0L, SystemClock.elapsedRealtime() - nativeLaunchStartedAtMs);
            if (nativeLoadingDiagnosticsEnabled) {
                Log.i(
                        NATIVE_STARTUP_LOG_TAG,
                        "stage=vite_poc_milestone name=" + name
                                + " elapsed_ms=" + elapsed
                                + " javascript_elapsed_ms=" + Math.max(0, javascriptElapsedMs)
                );
            }

            if ("bundle_entry".equals(name)) vitePocBundleEntryAtMs = nativeLaunchStartedAtMs + elapsed;
            else if ("first_contentful_paint".equals(name)) vitePocFirstContentfulPaintAtMs = nativeLaunchStartedAtMs + elapsed;
            else if ("react_dom_committed".equals(name)) vitePocReactDomCommittedAtMs = nativeLaunchStartedAtMs + elapsed;
            else if ("screen_first_draw".equals(name)) {
                vitePocScreenFirstDrawAtMs = nativeLaunchStartedAtMs + elapsed;
                runOnUiThread(() -> setNativeLoadingState("Opening the welcome gate!", 88));
            } else if ("screen_interactive".equals(name)) {
                vitePocScreenInteractiveAtMs = nativeLaunchStartedAtMs + elapsed;
                runOnUiThread(() -> {
                    if (nativeLoadingView != null) {
                        nativeLoadingView.setLoadingDetail(
                                "React ekranı etkileşime hazır.\n"
                                        + "Native loader hemen kapatılıyor."
                        );
                    }
                    finishVitePocHandoffOnReactReady();
                });
            }
        }

        @JavascriptInterface
        public void reportVitePocDiagnostics(String payload) {
            if (!vitePocMode || !nativeLoadingDiagnosticsEnabled || !vitePocDetailedProfileEnabled
                    || payload == null || payload.length() > 16_000) return;
            try {
                JSONObject input = new JSONObject(payload);
                JSONObject safe = new JSONObject();
                copyNumericFields(input.optJSONObject("navigation"), safe, "navigation",
                        new String[]{"domInteractive", "domContentLoaded", "loadEventEnd", "responseStart", "responseEnd"});
                copyNumericFields(input.optJSONObject("paint"), safe, "paint",
                        new String[]{"firstPaint", "firstContentfulPaint"});

                JSONArray resources = input.optJSONArray("resources");
                JSONArray safeResources = new JSONArray();
                if (resources != null) {
                    for (int index = 0; index < Math.min(resources.length(), 40); index++) {
                        JSONObject resource = resources.optJSONObject(index);
                        if (resource == null) continue;
                        String path = resource.optString("path", "");
                        if (!path.matches("/[a-zA-Z0-9_./-]{1,180}")) path = "[redacted]";
                        JSONObject safeResource = new JSONObject();
                        safeResource.put("path", path);
                        copyNumber(resource, safeResource, "duration");
                        copyNumber(resource, safeResource, "transferSize");
                        copyNumber(resource, safeResource, "encodedBodySize");
                        copyNumber(resource, safeResource, "decodedBodySize");
                        safeResource.put("initiatorType", resource.optString("initiatorType", "").replaceAll("[^a-zA-Z0-9_-]", ""));
                        safeResources.put(safeResource);
                    }
                }
                safe.put("resources", safeResources);

                JSONArray longTasks = input.optJSONArray("longTasks");
                JSONArray safeLongTasks = new JSONArray();
                if (longTasks != null) {
                    for (int index = 0; index < Math.min(longTasks.length(), 30); index++) {
                        JSONObject task = longTasks.optJSONObject(index);
                        if (task == null) continue;
                        JSONObject safeTask = new JSONObject();
                        copyNumber(task, safeTask, "startTime");
                        copyNumber(task, safeTask, "duration");
                        safeLongTasks.put(safeTask);
                    }
                }
                safe.put("longTasks", safeLongTasks);

                JSONArray profiles = input.optJSONArray("reactProfiles");
                JSONArray safeProfiles = new JSONArray();
                if (profiles != null) {
                    for (int index = 0; index < Math.min(profiles.length(), 40); index++) {
                        JSONObject profile = profiles.optJSONObject(index);
                        if (profile == null) continue;
                        JSONObject safeProfile = new JSONObject();
                        safeProfile.put("id", profile.optString("id", "").replaceAll("[^a-zA-Z0-9_.-]", ""));
                        safeProfile.put("phase", profile.optString("phase", "").replaceAll("[^a-zA-Z0-9_-]", ""));
                        copyNumber(profile, safeProfile, "actualDuration");
                        copyNumber(profile, safeProfile, "baseDuration");
                        copyNumber(profile, safeProfile, "startTime");
                        copyNumber(profile, safeProfile, "commitTime");
                        safeProfiles.put(safeProfile);
                    }
                }
                safe.put("reactProfiles", safeProfiles);
                Log.i(NATIVE_STARTUP_LOG_TAG, "stage=vite_poc_diagnostics elapsed_ms="
                        + Math.max(0L, SystemClock.elapsedRealtime() - nativeLaunchStartedAtMs)
                        + " data=" + safe);
            } catch (Exception ignored) {
                Log.w(NATIVE_STARTUP_LOG_TAG, "stage=vite_poc_diagnostics_invalid");
            }
        }

        private void copyNumericFields(JSONObject source, JSONObject target, String targetKey, String[] keys) throws Exception {
            if (source == null) return;
            JSONObject safe = new JSONObject();
            for (String key : keys) copyNumber(source, safe, key);
            target.put(targetKey, safe);
        }

        private void copyNumber(JSONObject source, JSONObject target, String key) throws Exception {
            if (source == null || !source.has(key) || source.isNull(key)) return;
            double value = source.optDouble(key, Double.NaN);
            if (Double.isFinite(value) && value >= 0d && value <= 300_000d) {
                target.put(key, value);
            }
        }

        @JavascriptInterface
        public void setWebNavigationTiming(String payload) {
            recordNativeWebNavigationTiming(payload);
        }

        @JavascriptInterface
        public void setTitle(String title) {
            runOnUiThread(() -> {
                if (nativeLoadingView != null) {
                    nativeLoadingView.setLoadingTitle(title);
                }
            });
        }

        @JavascriptInterface
        public void setStatusTexts(String statusesJson) {
            try {
                JSONArray statuses = new JSONArray(statusesJson);
                int count = Math.min(8, statuses.length());
                String[] localizedStatuses = new String[count];
                for (int index = 0; index < count; index++) {
                    localizedStatuses[index] = statuses.optString(index, "");
                }
                runOnUiThread(() -> {
                    nativeLoadingStatuses = localizedStatuses;
                    setNativeLoadingState(nativeLoadingFallbackStatus, nativeLoadingProgressPercent);
                });
            } catch (Exception ignored) {
                // Keep the native English fallback until a valid localized copy arrives.
            }
        }

        @JavascriptInterface
        public void setCards(String cardsJson) {
            logNativeStartupStage("bridge_cards_received");
            try {
                JSONArray cards = new JSONArray(cardsJson);
                int count = Math.min(8, cards.length());
                String[] terms = new String[count];
                String[] translations = new String[count];
                String[] pronunciations = new String[count];
                String[] examples = new String[count];
                String[] tiers = new String[count];
                for (int index = 0; index < count; index++) {
                    JSONObject card = cards.optJSONObject(index);
                    if (card == null) return;
                    terms[index] = card.optString("term", "");
                    translations[index] = card.optString("translation", "");
                    pronunciations[index] = card.optString("pronunciation", terms[index]);
                    examples[index] = card.optString("example", "");
                    tiers[index] = card.optString("tier", "A1");
                }
                runOnUiThread(() -> {
                    if (nativeLoadingView != null) {
                        nativeLoadingView.setLoadingCards(terms, translations, pronunciations, examples, tiers);
                    }
                    nativeLoadingCardsReceived = true;
                    logNativeStartupStage("cards_received");
                    maybeHideNativeLaunchOverlay();
                });
            } catch (Exception ignored) {
                runOnUiThread(() -> {
                    nativeLoadingCardsReceived = true;
                    logNativeStartupStage("cards_received_with_parse_fallback");
                    maybeHideNativeLaunchOverlay();
                });
            }
        }

        @JavascriptInterface
        public void setBootstrapReady() {
            markNativeLoadingBootstrapReady();
        }

        @JavascriptInterface
        public void setEssentialDataReady() {
            logNativeStartupStage("bridge_essential_data_ready");
            runOnUiThread(() -> {
                nativeLoadingEssentialDataReady = true;
                if (nativeEssentialDataReadyAtMs == 0L) {
                    nativeEssentialDataReadyAtMs = SystemClock.elapsedRealtime();
                }
                logNativeStartupStage("essential_data_ready");
                maybeHideNativeLaunchOverlay();
            });
        }

        @JavascriptInterface
        public void setLocalDataReady() {
            logNativeStartupStage("bridge_local_data_ready");
            runOnUiThread(() -> {
                nativeLoadingLocalDataReady = true;
                maybeHideNativeLaunchOverlay();
            });
        }

        @JavascriptInterface
        public void setProfileDataReady() {
            logNativeStartupStage("bridge_profile_data_ready");
            runOnUiThread(() -> {
                if (nativeProfileDataReadyAtMs == 0L) {
                    nativeProfileDataReadyAtMs = SystemClock.elapsedRealtime();
                }
                logNativeStartupStage("profile_data_ready");
            });
        }

        @JavascriptInterface
        public void setPerformanceDiagnosticsContext(boolean enabled, String ownerHash) {
            android.content.SharedPreferences preferences = getSharedPreferences(
                    NATIVE_PERFORMANCE_PREFERENCES,
                    MODE_PRIVATE
            );
            if (!enabled || ownerHash == null || !ownerHash.matches("[a-f0-9]{64}")) {
                preferences.edit()
                        .putBoolean(NATIVE_PERFORMANCE_ENABLED, false)
                        .remove(NATIVE_PERFORMANCE_OWNER_HASH)
                        .remove(NATIVE_PERFORMANCE_PENDING)
                        .apply();
                return;
            }
            preferences.edit()
                    .putBoolean(NATIVE_PERFORMANCE_ENABLED, true)
                    .putString(NATIVE_PERFORMANCE_OWNER_HASH, ownerHash)
                    .apply();
            // Auth/profile restoration can finish after the native overlay.
            // Capture that first launch as soon as the account context becomes
            // available instead of losing the measurement forever.
            runOnUiThread(LauncherActivity.this::persistNativeStartupSnapshot);
        }

        @JavascriptInterface
        public String getPerformanceDeviceInfo() {
            return LauncherActivity.this.getPerformanceDeviceInfo().toString();
        }

        @JavascriptInterface
        public String getPendingPerformanceSnapshots() {
            return getSharedPreferences(NATIVE_PERFORMANCE_PREFERENCES, MODE_PRIVATE)
                    .getString(NATIVE_PERFORMANCE_PENDING, "[]");
        }

        @JavascriptInterface
        public void acknowledgePerformanceSnapshot(String eventId) {
            if (eventId != null && eventId.matches("[a-f0-9-]{36}")) {
                acknowledgeNativePerformanceSnapshot(eventId);
            }
        }
    }

    private Object dispatchViteNativeCapability(String sourceUrl, String capability, String method, JSONArray args)
            throws Exception {
        boolean startupPreflight = false;
        try {
            Uri current = sourceUrl == null ? null : Uri.parse(sourceUrl);
            startupPreflight = current != null
                    && "/_vite-poc/__native_preflight__.html".equals(current.getPath());
        } catch (RuntimeException ignored) {
            // A malformed URL is rejected below by the page verifier.
        }
        if (startupPreflight && (!"loading".equals(capability)
                || !("logStage".equals(method) || "completeVitePocServiceWorkerPreflight".equals(method)))) {
            throw new IllegalArgumentException("Capability is not available to the startup preflight.");
        }

        switch (capability) {
            case "loading":
                switch (method) {
                    case "setPreferences": requireArgCount(args, 2); nativeLoadingBridge.setPreferences(stringArg(args, 0, 40), stringArg(args, 1, 40)); return null;
                    case "logStage": requireArgCount(args, 1); nativeLoadingBridge.logStage(stringArg(args, 0, 80)); return null;
                    case "completeVitePocServiceWorkerPreflight": requireArgCount(args, 0); nativeLoadingBridge.completeVitePocServiceWorkerPreflight(); return null;
                    case "reportVitePocMilestone": requireArgCount(args, 2); nativeLoadingBridge.reportVitePocMilestone(stringArg(args, 0, 64), integerArg(args, 1)); return null;
                    case "reportVitePocDiagnostics": requireArgCount(args, 1); nativeLoadingBridge.reportVitePocDiagnostics(stringArg(args, 0, 16_000)); return null;
                    case "setWebNavigationTiming": requireArgCount(args, 1); nativeLoadingBridge.setWebNavigationTiming(stringArg(args, 0, 16_000)); return null;
                    case "setTitle": requireArgCount(args, 1); nativeLoadingBridge.setTitle(stringArg(args, 0, 300)); return null;
                    case "setStatusTexts": requireArgCount(args, 1); nativeLoadingBridge.setStatusTexts(stringArg(args, 0, 8_000)); return null;
                    case "setCards": requireArgCount(args, 1); nativeLoadingBridge.setCards(stringArg(args, 0, 16_000)); return null;
                    case "setBootstrapReady": requireArgCount(args, 0); nativeLoadingBridge.setBootstrapReady(); return null;
                    case "setEssentialDataReady": requireArgCount(args, 0); nativeLoadingBridge.setEssentialDataReady(); return null;
                    case "setLocalDataReady": requireArgCount(args, 0); nativeLoadingBridge.setLocalDataReady(); return null;
                    case "setProfileDataReady": requireArgCount(args, 0); nativeLoadingBridge.setProfileDataReady(); return null;
                    case "setPerformanceDiagnosticsContext": requireArgCount(args, 2); nativeLoadingBridge.setPerformanceDiagnosticsContext(booleanArg(args, 0), stringArg(args, 1, 64)); return null;
                    case "getPerformanceDeviceInfo": requireArgCount(args, 0); return nativeLoadingBridge.getPerformanceDeviceInfo();
                    case "getPendingPerformanceSnapshots": requireArgCount(args, 0); return nativeLoadingBridge.getPendingPerformanceSnapshots();
                    case "acknowledgePerformanceSnapshot": requireArgCount(args, 1); nativeLoadingBridge.acknowledgePerformanceSnapshot(stringArg(args, 0, 36)); return null;
                    default: throw new IllegalArgumentException("Unsupported loading method.");
                }
            case "entry":
                switch (method) {
                    case "setEntryContext": requireArgCount(args, 1); nativeEntryBridge.setEntryContext(stringArg(args, 0, 120_000)); return null;
                    case "setEntryReady": requireArgCount(args, 0); nativeEntryBridge.setEntryReady(); return null;
                    case "openGoogleAuthUrl":
                        if (isQaNetworkIsolatedBuild()) throw new IllegalStateException("Google OAuth is disabled in isolated QA builds.");
                        requireArgCount(args, 1);
                        return nativeEntryBridge.openGoogleAuthUrl(stringArg(args, 0, 8_000));
                    case "reportWebBridgeReady": requireArgCount(args, 0); nativeEntryBridge.reportWebBridgeReady(); return null;
                    case "reportWebLandingReady": requireArgCount(args, 0); nativeEntryBridge.reportWebLandingReady(); return null;
                    case "releaseNativeEntryAfterHandoff": requireArgCount(args, 0); nativeEntryBridge.releaseNativeEntryAfterHandoff(); return null;
                    case "reportAuthError": requireArgCount(args, 1); nativeEntryBridge.reportAuthError(stringArg(args, 0, 500)); return null;
                    case "reportAuthConfirmation": requireArgCount(args, 1); nativeEntryBridge.reportAuthConfirmation(stringArg(args, 0, 500)); return null;
                    case "onNativeMutation": requireArgCount(args, 1); nativeEntryBridge.onNativeMutation(stringArg(args, 0, 16_000)); return null;
                    default: throw new IllegalArgumentException("Unsupported entry method.");
                }
            case "speech":
                if (textToSpeechBridge == null) throw new IllegalStateException("Speech is unavailable.");
                switch (method) {
                    case "speak": requireArgCount(args, 3); return textToSpeechBridge.speak(stringArg(args, 0, 2_000), stringArg(args, 1, 40), numberArg(args, 2));
                    case "speakWithLifecycle": requireArgCount(args, 4); return textToSpeechBridge.speakWithLifecycle(stringArg(args, 0, 2_000), stringArg(args, 1, 40), numberArg(args, 2), stringArg(args, 3, 96));
                    case "speakWithProfile": requireArgCount(args, 5); return textToSpeechBridge.speakWithProfile(stringArg(args, 0, 2_000), stringArg(args, 1, 40), numberArg(args, 2), optionalStringArg(args, 3, 20), optionalStringArg(args, 4, 20));
                    case "stop": requireArgCount(args, 0); textToSpeechBridge.stop(); return null;
                    default: throw new IllegalArgumentException("Unsupported speech method.");
                }
            case "vibration":
                if (vibrationBridge == null) throw new IllegalStateException("Vibration is unavailable.");
                switch (method) {
                    case "vibrate": requireArgCount(args, 1); return vibrationBridge.vibrate(stringArg(args, 0, 2_000));
                    case "cancel": requireArgCount(args, 0); vibrationBridge.cancel(); return null;
                    default: throw new IllegalArgumentException("Unsupported vibration method.");
                }
            case "push":
                if (isQaNetworkIsolatedBuild()) throw new IllegalStateException("Push notifications are disabled in isolated QA builds.");
                switch (method) {
                    case "getPermission": requireArgCount(args, 0); return getNativePushPermissionState();
                    case "requestPermission": requireArgCount(args, 0); return requestNativePushPermission();
                    case "getToken": requireArgCount(args, 0); return getNativeFcmToken();
                    case "disable": requireArgCount(args, 0); return disableNativeFcmPush();
                    default: throw new IllegalArgumentException("Unsupported push method.");
                }
            default:
                throw new IllegalArgumentException("Unsupported native capability.");
        }
    }

    private static void requireArgCount(JSONArray args, int expected) {
        if (args == null || args.length() != expected) throw new IllegalArgumentException("Invalid argument count.");
    }

    private String getNativePushPermissionState() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            SharedPreferences preferences = getSharedPreferences(NATIVE_PUSH_PREFERENCES, MODE_PRIVATE);
            return preferences.getBoolean(NATIVE_PUSH_PERMISSION_REQUESTED, false) ? "denied" : "default";
        }
        return NotificationManagerCompat.from(this).areNotificationsEnabled() ? "granted" : "denied";
    }

    private String requestNativePushPermission() throws Exception {
        String current = getNativePushPermissionState();
        if (!"default".equals(current) || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return current;

        CompletableFuture<String> result = new CompletableFuture<>();
        synchronized (this) {
            if (pendingNativePushPermissionResult != null && !pendingNativePushPermissionResult.isDone()) {
                throw new IllegalStateException("A notification permission request is already active.");
            }
            pendingNativePushPermissionResult = result;
            getSharedPreferences(NATIVE_PUSH_PREFERENCES, MODE_PRIVATE)
                    .edit().putBoolean(NATIVE_PUSH_PERMISSION_REQUESTED, true).apply();
        }

        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                result.complete("denied");
                return;
            }
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, PUSH_PERMISSION_REQUEST_CODE);
        });

        try {
            return result.get(110, TimeUnit.SECONDS);
        } catch (TimeoutException timeout) {
            return getNativePushPermissionState();
        } finally {
            synchronized (this) {
                if (pendingNativePushPermissionResult == result) pendingNativePushPermissionResult = null;
            }
        }
    }

    private String getNativeFcmToken() throws Exception {
        if (!"granted".equals(getNativePushPermissionState())) {
            throw new IllegalStateException("Notification permission is not granted.");
        }
        if (FirebaseApp.getApps(getApplicationContext()).isEmpty()) {
            FirebaseApp.initializeApp(getApplicationContext());
        }
        FirebaseMessaging messaging = FirebaseMessaging.getInstance();
        messaging.setAutoInitEnabled(true);
        String token = Tasks.await(messaging.getToken(), 20, TimeUnit.SECONDS);
        if (token == null || !token.matches("[A-Za-z0-9:_-]{20,4096}")) {
            throw new IllegalStateException("Firebase registration token is unavailable.");
        }
        return token;
    }

    private boolean disableNativeFcmPush() throws Exception {
        if (FirebaseApp.getApps(getApplicationContext()).isEmpty()) {
            FirebaseApp.initializeApp(getApplicationContext());
        }
        FirebaseMessaging messaging = FirebaseMessaging.getInstance();
        messaging.setAutoInitEnabled(false);
        Tasks.await(messaging.deleteToken(), 15, TimeUnit.SECONDS);
        return true;
    }

    private static String stringArg(JSONArray args, int index, int maximumLength) throws Exception {
        Object value = args.opt(index);
        if (!(value instanceof String) || ((String) value).length() > maximumLength) {
            throw new IllegalArgumentException("Invalid string argument.");
        }
        return (String) value;
    }

    private static String optionalStringArg(JSONArray args, int index, int maximumLength) {
        Object value = args.opt(index);
        if (value == null || value == JSONObject.NULL) return null;
        if (!(value instanceof String) || ((String) value).length() > maximumLength) {
            throw new IllegalArgumentException("Invalid optional string argument.");
        }
        return (String) value;
    }

    private static double numberArg(JSONArray args, int index) {
        Object value = args.opt(index);
        if (!(value instanceof Number)) throw new IllegalArgumentException("Invalid number argument.");
        double number = ((Number) value).doubleValue();
        if (!Double.isFinite(number)) throw new IllegalArgumentException("Invalid number argument.");
        return number;
    }

    private static int integerArg(JSONArray args, int index) {
        double number = numberArg(args, index);
        if (number < 0 || number > 300_000 || number != Math.rint(number)) {
            throw new IllegalArgumentException("Invalid integer argument.");
        }
        return (int) number;
    }

    private static boolean booleanArg(JSONArray args, int index) {
        Object value = args.opt(index);
        if (!(value instanceof Boolean)) throw new IllegalArgumentException("Invalid boolean argument.");
        return (Boolean) value;
    }

    private void restartWebViewAfterViteServiceWorkerCleanup() {
        if (!vitePocMode || !vitePocServiceWorkerPreflightInProgress || webView == null || isFinishing()) return;

        Uri currentUrl = webView.getUrl() == null ? null : Uri.parse(webView.getUrl());
        if (currentUrl == null
                || !isAppUrl(currentUrl)
                || !"/_vite-poc/__native_preflight__.html".equals(currentUrl.getPath())) {
            logNativeStartupStage("legacy_sw_preflight_callback_rejected");
            return;
        }

        Uri launch = vitePocPendingLaunchAfterServiceWorkerPreflight;
        if (launch == null || !isAppUrl(launch) || launch.getPath() == null
                || !launch.getPath().startsWith("/_vite-poc/")) {
            vitePocServiceWorkerPreflightInProgress = false;
            vitePocPendingLaunchAfterServiceWorkerPreflight = null;
            logNativeStartupStage("legacy_sw_preflight_invalid_local_launch");
            return;
        }

        logNativeStartupStage("legacy_sw_preflight_fresh_webview_requested");
        vitePocServiceWorkerPreflightInProgress = false;
        vitePocReinitializingWebViewAfterServiceWorkerPreflight = true;
        releaseCurrentWebViewAndBridges();
        initializeWebView(false);
    }

    private void releaseCurrentWebViewAndBridges() {
        if (asyncBillingBridge != null) {
            asyncBillingBridge.close();
        }
        if (capabilitiesAsyncBridge != null) {
            capabilitiesAsyncBridge.close();
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            ServiceWorkerController.getInstance().setServiceWorkerClient(null);
        }

        WebView current = webView;
        if (current != null) {
            if (asyncBillingBridge != null
                    && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                WebViewCompat.removeWebMessageListener(current, "FoxiesDeckNativeBillingAsync");
            }
            if (capabilitiesAsyncBridge != null
                    && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                WebViewCompat.removeWebMessageListener(current, "FoxiesDeckNativeApp");
            }
            current.removeJavascriptInterface("FoxiesDeckNativeBilling");
            current.removeJavascriptInterface("FoxiesDeckNativeBillingAsync");
            current.removeJavascriptInterface("FoxiesDeckNativeSpeech");
            current.removeJavascriptInterface("FoxiesDeckNativeVibration");
            current.removeJavascriptInterface("FoxiesDeckNativeLoading");
            current.removeJavascriptInterface("FoxiesDeckNativeEntry");
            current.stopLoading();
            android.view.ViewParent parent = current.getParent();
            if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(current);
            current.destroy();
            webView = null;
        }

        asyncBillingBridge = null;
        capabilitiesAsyncBridge = null;
        viteNativeBridgeReady = false;
        if (billingBridge != null) {
            billingBridge.close();
            billingBridge = null;
        }
        if (textToSpeechBridge != null) {
            textToSpeechBridge.close();
            textToSpeechBridge = null;
        }
        if (vibrationBridge != null) {
            vibrationBridge.close();
            vibrationBridge = null;
        }
    }

    private final class NativeEntryBridge {
        @JavascriptInterface
        public void setEntryContext(String payload) {
            if (payload == null || payload.length() > 120_000) return;

            final JSONObject snapshot;
            try {
                snapshot = new JSONObject(payload);
            } catch (Exception ignored) {
                return;
            }

            getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .edit()
                    .putString(NATIVE_ENTRY_CONTEXT, payload)
                    .apply();

            runOnUiThread(() -> {
                boolean contextChanged = !payload.equals(nativeEntryLastContext);
                if (contextChanged) nativeEntryLastContext = payload;
                if (nativeEntryView != null && contextChanged) {
                    nativeEntryView.setContextSnapshot(payload);
                }

                boolean authenticated = snapshot.optBoolean("authenticated", false);
                boolean mobileTutorial = snapshot.optBoolean("mobileTutorial", false);
                boolean onboardingCompleted = snapshot.optBoolean("onboardingCompleted", false);
                boolean nativeSurfaceAllowed = snapshot.optBoolean("nativeSurfaceAllowed", true);
                if (!nativeSurfaceAllowed) {
                    if (nativeEntryView != null) {
                        nativeEntryReleaseRequested = true;
                        releaseNativeEntryToWeb();
                    }
                    return;
                }
                if (authenticated && !onboardingCompleted) {
                    nativeEntryOriginalLandingRequested = false;
                    nativeEntryOriginalLandingReady = false;
                    nativeEntryTransitionInFlight = false;
                    nativeEntryPendingRemotePath = null;
                    if (nativeEntryView != null) {
                        setNativeEntryState("onboarding");
                        setNativeEntryRegistrationFlow(true);
                        nativeEntryView.showOnboarding();
                    }
                    return;
                }

                if (authenticated) {
                    if (nativeEntryOriginalLandingReady || nativeEntryReleaseRequested) {
                        // The authoritative WebView landing is already ready
                        // (or is in the handoff). Do not repaint the temporary
                        // native surface from a late leaderboard/inventory
                        // context update and lose the captured handoff state.
                        return;
                    }
                    setNativeEntryState("landing");
                    if (nativeEntryView != null) {
                        nativeEntryView.showLanding();
                    } else if (isNativeLaunchDocument()
                            && isNativeEntryEnabled() && webView != null && contentRoot != null
                            && !nativeEntryOffline) {
                        showNativeEntrySurface(webView);
                    }
                    ensureOriginalWebLanding();
                } else if ("landing".equals(nativeEntryState)) {
                    nativeEntryOriginalLandingRequested = false;
                    nativeEntryOriginalLandingReady = false;
                    nativeEntryTransitionInFlight = false;
                    nativeEntryPendingRemotePath = null;
                    setNativeEntryState("intro");
                    setNativeEntryRegistrationFlow(false);
                    if (nativeEntryView != null) {
                        nativeEntryView.showIntro();
                    } else if (isNativeEntryEnabled()
                            && webView != null
                            && contentRoot != null
                            && !nativeEntryOffline
                            && (isOriginalWebLandingDocument() || isNativeLaunchDocument())) {
                        showNativeEntrySurface(webView);
                        if (nativeEntryView != null) nativeEntryView.showIntro();
                    }
                }
            });
        }

        @JavascriptInterface
        public void setEntryReady() {
            runOnUiThread(() -> {
                nativeEntryWebReady = true;
                logNativeStartupStage("native_entry_ready");
                flushNativeEntryScript();
            });
        }

        @JavascriptInterface
        public boolean openGoogleAuthUrl(String serializedUrl) {
            if (serializedUrl == null || serializedUrl.length() > 8_000) return false;

            final Uri authUrl;
            try {
                authUrl = Uri.parse(serializedUrl);
            } catch (RuntimeException ignored) {
                return false;
            }

            if (!isTrustedGoogleAuthUrl(authUrl)) return false;

            Intent intent = new Intent(Intent.ACTION_VIEW, authUrl);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            if (intent.resolveActivity(getPackageManager()) == null) return false;

            runOnUiThread(() -> {
                try {
                    startActivity(intent);
                } catch (RuntimeException ignored) {
                    // The JavaScript fallback can still try the WebView
                    // navigation if Android rejects this handoff.
                }
            });
            return true;
        }

        @JavascriptInterface
        public void reportWebBridgeReady() {
            runOnUiThread(() -> {
                nativeEntryWebBridgeReady = true;
                flushNativeGoogleAuthScript();
                flushNativeEntryScript();
            });
        }

        @JavascriptInterface
        public void reportWebLandingReady() {
            runOnUiThread(() -> {
                if (!isOriginalWebLandingDocument()
                        || nativeEntryOffline
                        || nativeEntryView == null
                        || !nativeEntryView.isAuthenticated()
                        || !"landing".equals(nativeEntryState)
                        || nativeEntryReleaseRequested
                        || (nativeEntryOriginalLandingReady && nativeEntryTransitionInFlight)) return;

                nativeEntryOriginalLandingRequested = true;
                nativeEntryOriginalLandingReady = true;
                nativeEntryTransitionInFlight = true;
                nativeEntryPendingRemotePath = null;
                NativeEntryView view = nativeEntryView;
                view.getHandoffState(state -> dispatchOriginalLandingHandoff(view, state));
            });
        }

        @JavascriptInterface
        public void releaseNativeEntryAfterHandoff() {
            runOnUiThread(() -> {
                if (!nativeEntryOriginalLandingReady || nativeEntryView == null) return;
                nativeEntryReleaseRequested = true;
                releaseNativeEntryToWeb();
            });
        }

        @JavascriptInterface
        public void reportAuthError(String message) {
            final String safeMessage = sanitizeNativeEntryMessage(message);
            runOnUiThread(() -> {
                if (nativeEntryView != null && safeMessage != null) {
                    nativeEntryView.showAuthError(safeMessage);
                }
            });
        }

        @JavascriptInterface
        public void reportAuthConfirmation(String message) {
            final String safeMessage = sanitizeNativeEntryMessage(message);
            runOnUiThread(() -> {
                if (nativeEntryView != null && safeMessage != null) {
                    nativeEntryView.showAuthError(safeMessage);
                }
            });
        }

        @JavascriptInterface
        public void onNativeMutation(String serializedPayload) {
            if (serializedPayload == null || serializedPayload.length() > 16_000) return;
            try {
                JSONObject payload = new JSONObject(serializedPayload);
                runOnUiThread(() -> createNativeEntryListener().onNativeMutation(payload));
            } catch (Exception ignored) {
                // Invalid local payloads are ignored at the bridge boundary.
            }
        }
    }

    private String sanitizeNativeEntryMessage(String message) {
        if (message == null) return null;
        String trimmed = message.trim();
        if (trimmed.isEmpty()) return null;
        return trimmed.length() > 500 ? trimmed.substring(0, 500) : trimmed;
    }

    private void dispatchNativeEntryScript(String script, boolean releaseAfter) {
        if (script == null || script.length() > 130_000) return;
        if (releaseAfter) nativeEntryReleaseRequested = true;

        if (releaseAfter && nativeEntryView != null) {
            pendingNativeEntryScript = script;
            nativeEntryPendingRelease = releaseAfter;
            nativeEntryPendingReleaseAttempts = 0;
            releaseNativeEntryToWeb();
            // The remote page can already be loaded while one of the
            // readiness callbacks is still pending. In that window the
            // normal queue flush intentionally waits, so give a handoff
            // script one bounded direct attempt after the native surface is
            // removed. The script itself retries until the React bridge is
            // installed and is safe to evaluate more than once.
            nativeLoadingTestHandler.postDelayed(this::flushNativeEntryScriptAfterRelease, 300L);
            return;
        }

        if (webView == null || !nativeEntryWebReady || !nativeEntryWebBridgeReady) {
            pendingNativeEntryScript = script;
            nativeEntryPendingRelease = releaseAfter;
            return;
        }

        evaluateNativeEntryScript(script, releaseAfter);
    }

    private void dispatchNativeGoogleAuthScript(String script) {
        if (script == null || script.length() > 130_000) return;
        if (webView == null || !nativeEntryWebBridgeReady) {
            pendingNativeGoogleAuthScript = script;
            return;
        }
        evaluateNativeEntryScript(script, false);
    }

    private void flushNativeEntryScript() {
        if (!nativeLoadingPageCommitted || !nativeEntryWebReady || !nativeEntryWebBridgeReady) return;
        if (pendingNativeEntrySnapshotScript != null) {
            String snapshotScript = pendingNativeEntrySnapshotScript;
            pendingNativeEntrySnapshotScript = null;
            evaluateNativeEntryScript(snapshotScript, false);
        }
        if (pendingNativeEntryScript == null) return;
        String script = pendingNativeEntryScript;
        boolean releaseAfter = nativeEntryPendingRelease;
        pendingNativeEntryScript = null;
        nativeEntryPendingRelease = false;
        if (releaseAfter) {
            nativeEntryPendingReleaseAttempts = 0;
            evaluateNativeEntryHandoffScript(script);
        } else {
            evaluateNativeEntryScript(script, false);
        }
    }

    private void flushNativeEntryScriptAfterRelease() {
        if (pendingNativeEntryScript == null) return;
        if (!nativeLoadingPageCommitted || webView == null || nativeEntryView != null) {
            if (++nativeEntryPendingReleaseAttempts <= 80) {
                nativeLoadingTestHandler.postDelayed(this::flushNativeEntryScriptAfterRelease, 100L);
            } else {
                pendingNativeEntryScript = null;
                nativeEntryPendingRelease = false;
                nativeEntryPendingReleaseAttempts = 0;
            }
            return;
        }
        String script = pendingNativeEntryScript;
        pendingNativeEntryScript = null;
        nativeEntryPendingRelease = false;
        nativeEntryPendingReleaseAttempts = 0;
        evaluateNativeEntryHandoffScript(script);
    }

    private void evaluateNativeEntryHandoffScript(String script) {
        if (script == null) return;
        long[] retryDelays = {0L, 500L, 1_500L, 3_000L, 6_000L, 10_000L, 15_000L};
        for (long delay : retryDelays) {
            nativeLoadingTestHandler.postDelayed(() -> evaluateNativeEntryScript(script, false), delay);
        }
    }

    private void flushNativeGoogleAuthScript() {
        if (!nativeEntryWebBridgeReady || pendingNativeGoogleAuthScript == null) return;
        String script = pendingNativeGoogleAuthScript;
        pendingNativeGoogleAuthScript = null;
        evaluateNativeEntryScript(script, false);
    }

    private void evaluateNativeEntryScript(String script, boolean releaseAfter) {
        if (webView == null) return;
        webView.post(() -> {
            if (webView == null) return;
            try {
                webView.evaluateJavascript(script, ignored -> {
                    if (releaseAfter) {
                        runOnUiThread(() -> nativeLoadingTestHandler.postDelayed(
                                this::releaseNativeEntryToWeb,
                                220L
                        ));
                    }
                });
            } catch (RuntimeException ignored) {
                // The native surface remains visible if the WebView is being
                // replaced or destroyed during a navigation.
            }
        });
    }

    private void releaseNativeEntryToWeb() {
        if (!nativeEntryReleaseRequested || nativeEntryOffline) return;
        if (nativeEntryHost == null || nativeEntryView == null || webView == null) return;

        nativeEntryReleaseRequested = false;
        nativeEntryTransitionInFlight = false;
        nativeEntryPendingRemotePath = null;
        nativeEntryVisible = false;
        FrameLayout host = nativeEntryHost;
        if (host == nativeLaunchOverlay && nativeLaunchOverlay != null) {
            // The remote landing is already underneath this host. Removing
            // the native view must not expose the old orange launch surface.
            nativeLaunchOverlay.setBackgroundColor(Color.TRANSPARENT);
        }
        host.removeView(nativeEntryView);
        nativeEntryHost = null;
        if (host != nativeLaunchOverlay && contentRoot != null) {
            contentRoot.removeView(host);
        }
        nativeEntryView = null;
        logNativeStartupStage("native_entry_released");
        flushNativeEntryScript();
        if (!nativeEntryWebReady) {
            startUrlLoaded = false;
            continueLaunch();
        }
        maybeHideNativeLaunchOverlay();
    }

    private void hideNativeLaunchOverlay() {
        if (nativeLaunchOverlay == null || contentRoot == null) return;

        if (vitePocMode && vitePocOverlayHideRequestedAtMs == 0L) {
            vitePocOverlayHideRequestedAtMs = SystemClock.elapsedRealtime();
        }

        if (nativeLoadingView != null) {
            setNativeLoadingState("Cards are ready to play!", 100);
            nativeLoadingView.stopAnimating();
        }
        logNativeStartupStage("overlay_hide_requested");

        FrameLayout overlay = nativeLaunchOverlay;
        nativeLaunchOverlay = null;
        if (nativeEntryHost == overlay) nativeEntryHost = null;
        nativeSplashView = null;
        nativeLoadingView = null;
        overlay.animate()
                .alpha(0f)
                .setDuration(120L)
                .withEndAction(() -> {
                    nativeStartupCompletedAtMs = SystemClock.elapsedRealtime();
                    logNativeStartupStage("startup_completed");
                    logVitePocStartupProfile();
                    persistNativeStartupSnapshot();
                    contentRoot.removeView(overlay);
                })
                .start();
    }

    /**
     * Check Google Play's native immediate update flow without blocking the
     * first WebView load. Sideloaded/debug builds simply continue when Play
     * cannot provide update information.
     */
    private void checkForImmediateUpdate() {
        if (webView == null
                || updateCheckCompleted
                || updateCheckInFlight
                || immediateUpdateFlowActive) return;
        updateCheckInFlight = true;
        try {
            appUpdateManager = AppUpdateManagerFactory.create(this);
            appUpdateManager.getAppUpdateInfo()
                    .addOnSuccessListener(appUpdateInfo -> {
                        updateCheckInFlight = false;
                        updateCheckCompleted = true;
                        handleAppUpdateInfo(appUpdateInfo);
                    })
                    .addOnFailureListener(error -> {
                        updateCheckInFlight = false;
                        updateCheckCompleted = true;
                        continueLaunch();
                    });
        } catch (RuntimeException ignored) {
            updateCheckInFlight = false;
            updateCheckCompleted = true;
            continueLaunch();
        }
    }

    private void removeNativeEntrySurface() {
        if (nativeEntryHost == null || nativeEntryView == null) return;
        nativeEntryVisible = false;
        FrameLayout host = nativeEntryHost;
        host.removeView(nativeEntryView);
        nativeEntryHost = null;
        if (host != nativeLaunchOverlay && contentRoot != null) {
            contentRoot.removeView(host);
        }
        nativeEntryView = null;
        if (nativeLoadingView != null) showNativeLoadingScreen();
    }

    private void handleAppUpdateInfo(AppUpdateInfo appUpdateInfo) {
        boolean updateAvailable = appUpdateInfo.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE;
        boolean updateAlreadyInProgress = appUpdateInfo.updateAvailability()
                == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS;

        if ((updateAvailable || updateAlreadyInProgress)
                && appUpdateInfo.isUpdateTypeAllowed(IMMEDIATE_UPDATE_OPTIONS)) {
            immediateUpdateFlowActive = true;
            try {
                boolean started = appUpdateManager.startUpdateFlowForResult(
                        appUpdateInfo,
                        this,
                        IMMEDIATE_UPDATE_OPTIONS,
                        IMMEDIATE_UPDATE_REQUEST_CODE
                );
                if (!started) {
                    immediateUpdateFlowActive = false;
                    finish();
                }
            } catch (IntentSender.SendIntentException | RuntimeException ignored) {
                // A broken/unavailable Play flow must not leave a blank shell.
                immediateUpdateFlowActive = false;
                finish();
            }
            return;
        }

        continueLaunch();
    }

    private void continueLaunch() {
        // The native intro/auth surface is an overlay. The local Vite WebView
        // must be ready underneath it before the launch flow can continue.
        if (webView == null || startUrlLoaded || isFinishing()
                || (vitePocMode && !viteNativeBridgeReady)) return;
        startUrlLoaded = true;
        loadStartUrl(pendingLaunchIntent != null ? pendingLaunchIntent : getIntent());
    }

    @Override
    protected void onResume() {
        super.onResume();
        // If Android recreated/resumed the shell while Play had an update in
        // progress, ask Play for a fresh AppUpdateInfo and resume the flow.
        if (webView != null) {
            checkForImmediateUpdate();
        }
    }

    private Intent createCameraCaptureIntent() throws IOException {
        File cameraDirectory = new File(getCacheDir(), "camera");
        if (!cameraDirectory.exists() && !cameraDirectory.mkdirs()) {
            throw new IOException("Unable to create camera cache directory");
        }

        File outputFile = File.createTempFile("foxiesdeck-camera-", ".jpg", cameraDirectory);
        Uri outputUri = FileProvider.getUriForFile(
                this,
                getPackageName() + ".fileprovider",
                outputFile
        );
        pendingCameraFile = outputFile;
        pendingCameraUri = outputUri;

        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        intent.putExtra(MediaStore.EXTRA_OUTPUT, outputUri);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri("output", outputUri));
        return intent;
    }

    private static boolean acceptsImage(WebChromeClient.FileChooserParams params) {
        String[] acceptTypes = params.getAcceptTypes();
        if (acceptTypes == null || acceptTypes.length == 0) return true;

        for (String acceptType : acceptTypes) {
            if (acceptType == null || acceptType.isEmpty() || acceptType.startsWith("image/")) {
                return true;
            }
        }
        return false;
    }

    private boolean isQaNetworkIsolatedBuild() {
        try {
            return getResources().getBoolean(R.bool.qa_network_isolated);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private boolean isDebuggableBuild() {
        return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private void deletePendingCameraCapture() {
        if (pendingCameraFile != null && pendingCameraFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            pendingCameraFile.delete();
        }
        pendingCameraFile = null;
        pendingCameraUri = null;
    }

    private void configureWindow() {
        Window window = getWindow();
        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.setNavigationBarDividerColor(Color.BLACK);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getDecorView().getWindowInsetsController();
            if (controller != null) {
                int lightSystemBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(0, lightSystemBars);
            }
        }
        configureSystemBarInsets();
        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT);
    }

    /**
     * Keep the remote WebView clear of the top and bottom system bars. Android
     * 15+ forces edge-to-edge for apps targeting API 35+, so relying on legacy
     * decor-fit behavior leaves fixed web UI behind the status/navigation bars.
     *
     * Do not apply system-gesture insets to the whole root. Those insets mark
     * horizontal touch areas reserved for OS edge gestures; using them as root
     * padding shrinks every web page and exposes the black native background as
     * unwanted side bars on some devices. The web UI owns its horizontal
     * responsive padding, while the native root only reserves vertical system
     * bars. The root consumes the system-bar dimensions before dispatching
     * insets to WebView to avoid applying them twice.
     */
    private void configureSystemBarInsets() {
        contentRoot.setOnApplyWindowInsetsListener((view, insets) -> {
            int top;
            int bottom;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                int systemTypes = WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout();
                android.graphics.Insets system = insets.getInsets(systemTypes);
                top = system.top;
                bottom = system.bottom;
            } else {
                top = insets.getSystemWindowInsetTop();
                bottom = insets.getSystemWindowInsetBottom();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        && insets.getDisplayCutout() != null) {
                    android.view.DisplayCutout cutout = insets.getDisplayCutout();
                    top = Math.max(top, cutout.getSafeInsetTop());
                    bottom = Math.max(bottom, cutout.getSafeInsetBottom());
                }
            }

            view.setPadding(0, top, 0, bottom);
            return consumeSystemBarInsets(insets);
        });
        contentRoot.requestApplyInsets();
    }

    private WindowInsets consumeSystemBarInsets(WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            int systemTypes = WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout();
            return new WindowInsets.Builder(insets)
                    .setInsets(systemTypes, android.graphics.Insets.NONE)
                    .build();
        }

        WindowInsets consumed = insets.consumeSystemWindowInsets();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            consumed = consumed.consumeDisplayCutout();
        }
        return consumed;
    }

    private void loadStartUrl(Intent intent) {
        setNativeLoadingState("Opening the word door...", 60);
        if (nativeDocumentLoadStartedAtMs == 0L) {
            nativeDocumentLoadStartedAtMs = SystemClock.elapsedRealtime();
        }
        logNativeStartupStage("document_load_started");
        Uri requested = intent == null ? null : intent.getData();
        Uri base = requested != null && isNativeAuthCallbackUrl(requested)
                ? toWebNativeAuthLandingUrl(requested)
                : requested != null && isAppUrl(requested)
                ? requested
                : Uri.parse(getString(R.string.launchUrl));
        if (vitePocMode && base != null && isAppUrl(base)) {
            String path = base.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/_vite-poc/";
            } else if (!path.startsWith("/_vite-poc/")) {
                path = "/_vite-poc" + path;
            }
            base = base.buildUpon().path(path).build();
        }
        Uri launch = base.buildUpon()
                .appendQueryParameter("twa", "1")
                .appendQueryParameter("native", "1")
                .build();

        if (vitePocMode && nativeLoadingDiagnosticsEnabled) {
            if ("blank".equals(vitePocBaseline)) {
                logNativeStartupStage("baseline_blank_navigation_started");
                webView.loadUrl("about:blank");
                webView.postVisualStateCallback(
                        100L,
                        new WebView.VisualStateCallback() {
                            @Override
                            public void onComplete(long requestId) {
                                logNativeStartupStage("baseline_blank_visual_state_ready");
                                long now = SystemClock.elapsedRealtime();
                                vitePocScreenFirstDrawAtMs = now;
                                vitePocScreenInteractiveAtMs = now;
                                finishVitePocHandoffOnReactReady();
                            }
                        }
                );
                return;
            }
            if ("html".equals(vitePocBaseline) || "react".equals(vitePocBaseline)) {
                String baselineFile = "react".equals(vitePocBaseline)
                        ? "baseline-react.html"
                        : "baseline-html.html";
                launch = launch.buildUpon()
                        .path("/_vite-poc/" + baselineFile)
                        .build();
            }
            if (vitePocDetailedProfileEnabled) {
                launch = launch.buildUpon().appendQueryParameter("__poc_profile", "1").build();
            }
        }

        if (!vitePocMode && !hasValidatedInternet()) {
            nativeEntryOffline = true;
            removeNativeEntrySurface();
            setNativeLoadingState("Taking the cozy offline path...", 76);
            Uri offline = new Uri.Builder()
                    .scheme("https")
                    .authority("www.foxiesdeck.com")
                    .path("/~offline")
                    .appendQueryParameter("returnTo", launch.toString())
                    .build();
            webView.loadUrl(offline.toString());
            return;
        }

        nativeEntryOffline = false;
        Trace.beginSection("FD:WebView.loadUrl");
        if (vitePocMode) {
            loadViteBundleAfterServiceWorkerPreflight(launch);
        } else {
            webView.loadUrl(launch.toString());
        }
        Trace.endSection();
    }

    /**
     * A previously installed root-scope Workbox worker can intercept the first
     * Vite navigation before local JavaScript gets a chance to unregister it.
     * This packaged inline bootstrap has the app's HTTPS origin but is not a
     * network navigation, so it can retire old registrations before loading
     * the local bundle. It never clears user storage or Cache Storage.
     */
    private void loadViteBundleAfterServiceWorkerPreflight(Uri launch) {
        if (webView == null || launch == null) return;
        if (!vitePocForceServiceWorkerPreflightForTesting
                && getSharedPreferences(NATIVE_LOADING_PREFERENCES, MODE_PRIVATE)
                .getInt(VITE_LEGACY_SW_PREFLIGHT_VERSION_KEY, 0) >= VITE_LEGACY_SW_PREFLIGHT_VERSION) {
            logNativeStartupStage("legacy_sw_preflight_skipped_after_verified_cleanup");
            webView.loadUrl(launch.toString());
            return;
        }
        if (vitePocForceServiceWorkerPreflightForTesting) {
            logNativeStartupStage("legacy_sw_preflight_forced_for_debug_qa");
        }

        String appOrigin = "https://www.foxiesdeck.com";
        String localScope = JSONObject.quote(appOrigin + "/_vite-poc/");
        String script = "(function(){"
                + "var localScope=" + localScope + ";"
                + "var bridge=window.FoxiesDeckNativeApp;"
                + "var send=function(method,args){try{if(!bridge||typeof bridge.postMessage!=='function')return false;"
                + "bridge.postMessage(JSON.stringify({id:'preflight-'+Date.now(),capability:'loading',method:method,args:args}));return true;}catch(_){return false;}};"
                + "var log=function(value){send('logStage',[value]);};"
                + "var fail=function(){log('legacy_sw_preflight_failed');"
                + "document.body.innerHTML='<main style=\"font:16px sans-serif;padding:24px;color:#222\">"
                + "<h2>FoxiesDeck could not safely start</h2>"
                + "<p>The packaged app could not retire an old offline worker. Your saved data was not changed.</p>"
                + "<button id=\"retry\" style=\"padding:12px 18px\">Retry</button></main>';"
                + "document.getElementById('retry').onclick=function(){location.reload();};};"
                + "var complete=function(){log('legacy_sw_preflight_complete');"
                + "if(!send('completeVitePocServiceWorkerPreflight',[]))fail();};"
                + "var workers=navigator.serviceWorker;"
                + "if(!workers||typeof workers.getRegistrations!=='function'){complete();return;}"
                + "log('legacy_sw_preflight_started');"
                + "workers.getRegistrations().then(function(registrations){"
                + "return Promise.all(registrations.filter(function(registration){return registration.scope!==localScope;})"
                + ".map(function(registration){return registration.unregister();}));"
                + "}).then(function(){return workers.getRegistrations();})"
                + ".then(function(remaining){if(remaining.some(function(registration){return registration.scope!==localScope;})){throw Error('legacy_worker_remains');}complete();})"
                + ".catch(fail);"
                + "})();";
        String html = "<!doctype html><html><head><meta charset=\"utf-8\">"
                + "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'none'; base-uri 'none'; form-action 'none'\">"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"></head><body></body></html>";
        vitePocServiceWorkerPreflightScript = script;
        vitePocServiceWorkerPreflightHtml = html;
        vitePocPendingLaunchAfterServiceWorkerPreflight = launch;
        vitePocServiceWorkerPreflightInProgress = true;
        // loadDataWithBaseURL gives the page an HTTPS-looking URL, but
        // Android WebView treats its ServiceWorkerContainer as invalid.
        // Serve the bootstrap from an actual same-origin URL instead.
        webView.loadUrl(appOrigin + "/_vite-poc/__native_preflight__.html");
    }

    String getVitePocServiceWorkerPreflightHtml() {
        return vitePocServiceWorkerPreflightHtml;
    }

    String getVitePocServiceWorkerPreflightScript() {
        return vitePocServiceWorkerPreflightScript;
    }

    boolean isVitePocCdpEnabled() {
        return vitePocMode && vitePocCdpEnabled;
    }

    private void runVitePocServiceWorkerPreflight() {
        if (!vitePocServiceWorkerPreflightInProgress || webView == null) return;
        String script = vitePocServiceWorkerPreflightScript;
        if (script == null || script.isEmpty()) {
            setNativeLoadingState("The local app could not verify its saved data safely.", 48);
            logNativeStartupStage("legacy_sw_preflight_script_missing");
            return;
        }
        logNativeStartupStage("legacy_sw_preflight_script_injected");
        webView.evaluateJavascript(script, null);
    }

    private boolean hasValidatedInternet() {
        ConnectivityManager manager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (manager == null) return false;

        Network activeNetwork = manager.getActiveNetwork();
        if (activeNetwork == null) return false;

        NetworkCapabilities capabilities = manager.getNetworkCapabilities(activeNetwork);
        return capabilities != null
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private boolean isAppUrl(Uri uri) {
        String host = uri.getHost();
        return "www.foxiesdeck.com".equalsIgnoreCase(host)
                || "foxiesdeck.com".equalsIgnoreCase(host);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (!startUrlLoaded) {
            pendingLaunchIntent = intent;
            return;
        }
        if (intent != null && isNativeAuthCallbackUrl(intent.getData())) {
            dispatchNativeGoogleAuthCallback(intent.getData());
            return;
        }
        if (intent != null && intent.getData() != null && isAppUrl(intent.getData())) {
            loadStartUrl(intent);
        }
    }

    private static boolean isNativeAuthCallbackUrl(Uri uri) {
        return uri != null
                && "foxiesdeck".equalsIgnoreCase(uri.getScheme())
                && "auth".equalsIgnoreCase(uri.getHost())
                && "/callback".equals(uri.getPath());
    }

    private static boolean isNativeLoadingTestIntent(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        return data != null
                && ("www.foxiesdeck.com".equalsIgnoreCase(data.getHost())
                || "foxiesdeck.com".equalsIgnoreCase(data.getHost()))
                && ("1".equals(data.getQueryParameter(NATIVE_LOADING_TEST_PARAMETER))
                || "true".equalsIgnoreCase(data.getQueryParameter(NATIVE_LOADING_TEST_PARAMETER)));
    }

    private static boolean isNativeLoadingDiagnosticsIntent(Intent intent) {
        if (intent != null && intent.getBooleanExtra(NATIVE_LOADING_DIAGNOSTICS_PARAMETER, false)) {
            return true;
        }
        Uri data = intent == null ? null : intent.getData();
        return data != null
                && ("www.foxiesdeck.com".equalsIgnoreCase(data.getHost())
                || "foxiesdeck.com".equalsIgnoreCase(data.getHost()))
                && ("1".equals(data.getQueryParameter(NATIVE_LOADING_DIAGNOSTICS_PARAMETER))
                || "true".equalsIgnoreCase(data.getQueryParameter(NATIVE_LOADING_DIAGNOSTICS_PARAMETER)));
    }

    private void logNativeStartupStage(String stage) {
        if (!nativeLoadingDiagnosticsEnabled) return;

        long now = SystemClock.elapsedRealtime();
        long elapsed = nativeLaunchStartedAtMs > 0L
                ? Math.max(0L, now - nativeLaunchStartedAtMs)
                : -1L;
        Log.i(
                NATIVE_STARTUP_LOG_TAG,
                "stage=" + stage
                        + " elapsed_ms=" + elapsed
                        + " process_elapsed_ms=" + Math.max(
                                0L,
                                now - NativeWebViewStartup.getProcessStartedAtElapsedRealtimeMs()
                        )
                        + " progress=" + nativeLoadingProgressPercent
        );
    }

    private void dispatchNativeGoogleAuthCallback(Uri nativeCallback) {
        if (webView == null || nativeCallback == null) return;

        String code = nativeCallback.getQueryParameter("code");
        String next = nativeCallback.getQueryParameter("next");
        String error = nativeCallback.getQueryParameter("error");
        String errorDescription = nativeCallback.getQueryParameter("error_description");
        String payload = "{"
                + "code:" + quoteForJavaScript(code) + ","
                + "next:" + quoteForJavaScript(next) + ","
                + "error:" + quoteForJavaScript(error) + ","
                + "errorDescription:" + quoteForJavaScript(errorDescription)
                + "}";
        String script = "(function(){"
                + "var payload=" + payload + ";"
                + "window.__foxiesdeckNativeGoogleAuthQueue="
                + "window.__foxiesdeckNativeGoogleAuthQueue||[];"
                + "window.__foxiesdeckNativeGoogleAuthQueue.push(payload);"
                + "if(typeof window.FoxiesDeckNativeGoogleAuthCallback==='function')"
                + "{window.FoxiesDeckNativeGoogleAuthCallback();}"
                + "window.dispatchEvent(new CustomEvent('foxiesdeck:native-google-auth-callback'));"
                + "})();";
        webView.post(() -> webView.evaluateJavascript(script, null));
    }

    private static String quoteForJavaScript(String value) {
        return JSONObject.quote(value == null ? "" : value);
    }

    private static Uri toWebNativeAuthLandingUrl(Uri nativeCallback) {
        Uri.Builder webCallback = new Uri.Builder()
                .scheme("https")
                .authority("www.foxiesdeck.com")
                .path("/");

        appendQueryParameterIfPresent(webCallback, "nativeAuthCode", nativeCallback.getQueryParameter("code"));
        appendQueryParameterIfPresent(webCallback, "nativeAuthNext", nativeCallback.getQueryParameter("next"));
        appendQueryParameterIfPresent(webCallback, "nativeAuthError", nativeCallback.getQueryParameter("error"));
        appendQueryParameterIfPresent(
                webCallback,
                "nativeAuthErrorDescription",
                nativeCallback.getQueryParameter("error_description")
        );

        return webCallback.build();
    }

    private static void appendQueryParameterIfPresent(Uri.Builder builder, String key, String value) {
        if (value != null && !value.isEmpty()) {
            builder.appendQueryParameter(key, value);
        }
    }

    private static boolean isTrustedGoogleAuthUrl(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        String path = uri.getPath();
        String provider = uri.getQueryParameter("provider");
        if (host == null || path == null || provider == null
                || !"google".equalsIgnoreCase(provider)
                || !path.startsWith("/auth/v1/authorize")) {
            return false;
        }

        String normalizedHost = host.toLowerCase(Locale.ROOT);
        return normalizedHost.endsWith(".supabase.co") || "supabase.co".equals(normalizedHost);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == IMMEDIATE_UPDATE_REQUEST_CODE) {
            immediateUpdateFlowActive = false;
            if (resultCode == RESULT_OK) {
                continueLaunch();
            } else {
                // Immediate updates are mandatory for this release. Do not
                // allow the old version to continue after an explicit cancel.
                finish();
            }
            return;
        }
        if (nativeEntryView != null && nativeEntryView.handleActivityResult(requestCode, resultCode, data)) {
            return;
        }
        if (requestCode != FILE_CHOOSER_REQUEST_CODE) return;

        ValueCallback<Uri[]> callback = pendingFileChooserCallback;
        pendingFileChooserCallback = null;
        if (callback != null) {
            Uri[] results = pendingCameraUri != null
                    ? (resultCode == RESULT_OK && pendingCameraFile != null && pendingCameraFile.length() > 0
                    ? new Uri[]{pendingCameraUri}
                    : null)
                    : WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            callback.onReceiveValue(results);
        }
        deletePendingCameraCapture();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PUSH_PERMISSION_REQUEST_CODE) {
            CompletableFuture<String> result = pendingNativePushPermissionResult;
            pendingNativePushPermissionResult = null;
            if (result != null) result.complete(getNativePushPermissionState());
            return;
        }
        if (requestCode != AUDIO_PERMISSION_REQUEST_CODE) return;

        PermissionRequest request = pendingAudioPermissionRequest;
        pendingAudioPermissionRequest = null;
        if (request == null) return;

        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            request.deny();
        }
    }

    private void registerAndroidBackCallback() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    androidBackCallback
            );
        }
    }

    private void handleBackPressed() {
        if (isOfflineScreenVisible()) {
            return;
        }
        if (backPressInFlight) {
            return;
        }
        if (webView == null) {
            finish();
            return;
        }

        backPressInFlight = true;
        if (nativeEntryVisible && nativeEntryView != null) {
            nativeEntryView.handleAndroidBack(handled -> {
                if (handled) {
                    backPressInFlight = false;
                    return;
                }
                evaluateBackPressedInWebView();
            });
            return;
        }
        evaluateBackPressedInWebView();
    }

    private void evaluateBackPressedInWebView() {
        try {
            webView.evaluateJavascript(
                    "(function(){try{return window.__foxiesDeckHandleAndroidBack ? window.__foxiesDeckHandleAndroidBack() : false;}catch(_){return false;}})()",
                    handled -> {
                        backPressInFlight = false;
                        // History navigation is asynchronous. When the back
                        // press moved the remote WebView to the root, restore
                        // the local landing on the next UI turns before the
                        // remote root has a chance to become the visible UI.
                        nativeLoadingTestHandler.postDelayed(this::maybeRestoreNativeEntryForRoot, 120L);
                        nativeLoadingTestHandler.postDelayed(this::maybeRestoreNativeEntryForRoot, 500L);
                        if (!isFinishing() && !"true".equals(handled)) {
                            finish();
                        }
                    }
            );
        } catch (RuntimeException ignored) {
            backPressInFlight = false;
            finish();
        }
    }

    @Override
    public void onBackPressed() {
        handleBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        try {
            // Persist WebView-backed auth/session cookies before Android may
            // reclaim the background process or replace the app during update.
            CookieManager.getInstance().flush();
        } catch (RuntimeException error) {
            Log.w("FoxiesDeckCookieStore", "Unable to flush WebView cookies on pause", error);
        }
    }

    private boolean isOfflineScreenVisible() {
        if (webView == null || webView.getUrl() == null) return false;
        String path = Uri.parse(webView.getUrl()).getPath();
        return "/~offline".equals(path) || "/~offline/".equals(path);
    }

    @Override
    protected void onDestroy() {
        nativeLoadingTestHandler.removeCallbacks(nativeLoadingTestRunnable);
        NativeWebViewStartup.cancel(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(androidBackCallback);
        }
        if (pendingAudioPermissionRequest != null) {
            pendingAudioPermissionRequest.deny();
            pendingAudioPermissionRequest = null;
        }
        CompletableFuture<String> pendingPushPermission = pendingNativePushPermissionResult;
        pendingNativePushPermissionResult = null;
        if (pendingPushPermission != null) pendingPushPermission.complete("denied");
        if (pendingFileChooserCallback != null) {
            pendingFileChooserCallback.onReceiveValue(null);
            pendingFileChooserCallback = null;
        }
        deletePendingCameraCapture();
        if (nativeLoadingView != null) {
            nativeLoadingView.stopAnimating();
        }
        releaseCurrentWebViewAndBridges();
        super.onDestroy();
    }

    private static boolean requestsAudioOnly(PermissionRequest request) {
        String[] resources = request.getResources();
        return resources != null
                && resources.length == 1
                && Arrays.asList(resources).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
    }

    private static boolean isTrustedOrigin(Uri origin) {
        if (origin == null || !"https".equalsIgnoreCase(origin.getScheme())) return false;
        String host = origin.getHost();
        return "www.foxiesdeck.com".equalsIgnoreCase(host)
                || "foxiesdeck.com".equalsIgnoreCase(host);
    }
}
