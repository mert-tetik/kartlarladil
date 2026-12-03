package __PACKAGE__;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.IntentSender;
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

import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

public class LauncherActivity extends Activity {
    private static final String NATIVE_STARTUP_LOG_TAG = "FoxiesDeckStartup";
    private static final int AUDIO_PERMISSION_REQUEST_CODE = 4101;
    private WebView webView;
    private FrameLayout contentRoot;
    private FrameLayout nativeLaunchOverlay;
    private ImageView nativeSplashView;
    private NativeLoadingIndicatorView nativeLoadingView;
    private NativeEntryView nativeEntryView;
    private NativeEntryCopy nativeEntryCopy;
    private NativeBillingBridge billingBridge;
    private NativeTextToSpeechBridge textToSpeechBridge;
    private NativeVibrationBridge vibrationBridge;
    private LocalMediaWebViewClient mediaWebViewClient;
    private PermissionRequest pendingAudioPermissionRequest;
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
    private boolean nativeEntryPendingRelease;
    private boolean nativeEntryOffline;
    private boolean nativeEntryRegistrationAfterOnboarding;
    private String nativeEntryState = "intro";
    private String pendingNativeEntryScript;
    private String nativeEntryLastContext;
    private boolean nativeStartupSnapshotSaved;
    private long nativeLaunchStartedAtMs;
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
    private static final AppUpdateOptions IMMEDIATE_UPDATE_OPTIONS =
            AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        nativeLaunchStartedAtMs = SystemClock.elapsedRealtime();
        pendingLaunchIntent = getIntent();
        nativeLoadingTestMode = isNativeLoadingTestIntent(pendingLaunchIntent);
        nativeLoadingDiagnosticsEnabled = isNativeLoadingDiagnosticsIntent(pendingLaunchIntent);
        logNativeStartupStage("activity_created");
        contentRoot = new FrameLayout(this);
        // API 35+ enforces edge-to-edge for target API 36. Keep the native
        // root black so transparent system-bar regions never inherit the
        // orange launch surface; the orange overlay is inset into the app
        // content area by configureSystemBarInsets().
        contentRoot.setBackgroundColor(Color.BLACK);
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
        if (nativeLoadingTestMode || nativeLaunchOverlay == null || contentRoot == null
                || !isNativeEntryEnabled() || sharedWebView == null) return;

        try {
            nativeEntryWebReady = false;
            nativeEntryWebBridgeReady = false;
            nativeEntryCopy = NativeEntryCopy.load(this);
            if (sharedWebView.getParent() instanceof ViewGroup) {
                ((ViewGroup) sharedWebView.getParent()).removeView(sharedWebView);
            }
            nativeEntryView = new NativeEntryView(
                    this,
                    nativeEntryCopy,
                    createNativeEntryListener(),
                    sharedWebView
            );
            String cachedContext = getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .getString(NATIVE_ENTRY_CONTEXT, "");
            if (cachedContext != null && !cachedContext.isEmpty()) {
                nativeEntryView.setContextSnapshot(cachedContext);
            }

            nativeEntryState = getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .getString(NATIVE_ENTRY_STATE, "intro");
            setNativeEntryRegistrationFlow(getSharedPreferences(NATIVE_ENTRY_PREFERENCES, MODE_PRIVATE)
                    .getBoolean(NATIVE_ENTRY_REGISTER_FLOW, false));
            nativeEntryVisible = true;
            nativeEntryView.showInitialScreen(resolveNativeEntryInitialState());
            nativeEntryView.setAlpha(1f);
            nativeLaunchOverlay.addView(
                    nativeEntryView,
                    new FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT
                    )
            );

            if (nativeSplashView != null) nativeSplashView.setVisibility(View.GONE);
            if (nativeLoadingView != null) {
                nativeLoadingView.stopAnimating();
                nativeLoadingView.setVisibility(View.GONE);
            }
            logNativeStartupStage("native_entry_visible");
        } catch (Throwable error) {
            nativeEntryVisible = false;
            nativeEntryView = null;
            nativeEntryCopy = null;
            if (sharedWebView.getParent() == null) {
                sharedWebView.setWebViewClient(mediaWebViewClient);
                sharedWebView.getSettings().setAllowFileAccess(false);
                contentRoot.addView(
                        sharedWebView,
                        0,
                        new FrameLayout.LayoutParams(
                                FrameLayout.LayoutParams.MATCH_PARENT,
                                FrameLayout.LayoutParams.MATCH_PARENT
                        )
                );
            }
            showNativeLoadingScreen();
            logNativeStartupStage("native_entry_fallback_to_web");
        }
    }

    private boolean isNativeEntryEnabled() {
        try {
            return getResources().getBoolean(R.bool.native_entry_enabled)
                    && !getIntent().getBooleanExtra("disableNativeEntry", false);
        } catch (RuntimeException ignored) {
            return false;
        }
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
                dispatchNativeEntryScript(script, true);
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
                    String script = "(function(){if(typeof window.__foxiesDeckNativeSubmitEmailAuth==='function')"
                            + "window.__foxiesDeckNativeSubmitEmailAuth("
                            + quoteForJavaScript(payload.toString()) + ");})();";
                    dispatchNativeEntryScript(script, true);
                } catch (Exception ignored) {
                    if (nativeEntryView != null) nativeEntryView.showAuthError("Authentication failed.");
                }
            }

            @Override
            public void onNativeIntent(String intent, JSONObject payload) {
                if (intent == null || !intent.matches("[A-Za-z][A-Za-z0-9_-]{1,48}")) return;
                String serializedPayload = payload == null ? "null" : payload.toString();
                if (serializedPayload.length() > 4_000) serializedPayload = "null";
                String script = "(function(){if(typeof window.__foxiesDeckNativeOpenIntent==='function')"
                        + "window.__foxiesDeckNativeOpenIntent("
                        + quoteForJavaScript(intent) + ","
                        + serializedPayload + ");})();";
                dispatchNativeEntryScript(script, true);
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

        nativeWebViewInitStartedAtMs = SystemClock.elapsedRealtime();
        logNativeStartupStage(asyncStartupReady
                ? "webview_startup_ready"
                : "webview_startup_direct_fallback");
        setNativeLoadingState("Waking up the card cave...", 24);
        logNativeStartupStage("webview_init_started");
        logNativeStartupStage("webview_instance_preheat_started");

        NativeWebViewStartup.preconnectAfterStartup(this, getString(R.string.launchUrl));

        NativeMediaStore mediaStore = new NativeMediaStore(this);
        mediaWebViewClient = new LocalMediaWebViewClient(
                this,
                mediaStore,
                this::handleNativePageStarted,
                this::handleNativePageCommitVisible
        );
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            // Workbox requests run through WebView's ServiceWorkerController,
            // not only the page's WebViewClient. Install this before creating
            // the WebView so bundled media works on a cold per-device cache.
            ServiceWorkerController.getInstance().setServiceWorkerClient(
                    mediaWebViewClient.createServiceWorkerClient()
            );
        }

        webView = new WebView(this);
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
                    startActivityForResult(chooserIntent, FILE_CHOOSER_REQUEST_CODE);
                } catch (Exception ignored) {
                    deletePendingCameraCapture();
                    pendingFileChooserCallback = null;
                    filePathCallback.onReceiveValue(null);
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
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

        billingBridge = new NativeBillingBridge(this);
        webView.addJavascriptInterface(billingBridge, "FoxiesDeckNativeBilling");
        textToSpeechBridge = new NativeTextToSpeechBridge(this, webView);
        webView.addJavascriptInterface(textToSpeechBridge, "FoxiesDeckNativeSpeech");
        vibrationBridge = new NativeVibrationBridge(this);
        webView.addJavascriptInterface(vibrationBridge, "FoxiesDeckNativeVibration");
        webView.addJavascriptInterface(nativeLoadingBridge, "FoxiesDeckNativeLoading");
        webView.addJavascriptInterface(nativeEntryBridge, "FoxiesDeckNativeEntry");

        contentRoot.addView(
                webView,
                0,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        nativeWebViewSetupFinishedAtMs = SystemClock.elapsedRealtime();
        logNativeStartupStage("webview_setup_finished");

        // Reuse the already-created WebView for the local native gateway. A
        // second WebView doubles Chromium startup work and can trigger an
        // input-timeout/ANR on cold Android launches. The same surface is
        // moved back to contentRoot when the remote app is ready.
        showNativeEntrySurface(webView);

        // The app must never wait for Play Core. The native loader can remain
        // visible while the update check runs independently in the background.
        setNativeLoadingState("Shuffling the word deck...", 48);
        continueLaunch();
        // Meta is deliberately initialized after WebView setup and after the
        // first navigation has been scheduled. Its events remain explicit and
        // allowlisted; a slow analytics SDK cannot extend the loader window.
        contentRoot.post(() -> NativeMetaAnalytics.initialize(getApplication()));
        contentRoot.post(this::checkForImmediateUpdate);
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

    private void handleNativePageCommitVisible() {
        nativeLoadingPageCommitted = true;
        if (nativeFirstPageCommitAtMs == 0L) {
            nativeFirstPageCommitAtMs = SystemClock.elapsedRealtime();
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
            webView.postDelayed(() -> {
                if (nativeLoadingPageCommitted && !nativeLoadingCardsReceived) {
                    nativeLoadingCardsReceived = true;
                    maybeHideNativeLaunchOverlay();
                }
            }, 220L);
        }
    }

    private void handleNativePageStarted() {
        if (nativePageStartedAtMs == 0L) {
            nativePageStartedAtMs = SystemClock.elapsedRealtime();
        }
        logNativeStartupStage("page_started");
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

    private void maybeHideNativeLaunchOverlay() {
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
                if (nativeEntryView == null || payload.equals(nativeEntryLastContext)) return;
                nativeEntryLastContext = payload;
                nativeEntryView.setContextSnapshot(payload);

                boolean authenticated = snapshot.optBoolean("authenticated", false);
                boolean mobileTutorial = snapshot.optBoolean("mobileTutorial", false);
                boolean onboardingCompleted = snapshot.optBoolean("onboardingCompleted", false);
                if (authenticated && (mobileTutorial || !onboardingCompleted)) {
                    nativeEntryReleaseRequested = true;
                    releaseNativeEntryToWeb();
                    return;
                }

                if (authenticated) {
                    setNativeEntryState("landing");
                    nativeEntryView.showLanding();
                } else if ("landing".equals(nativeEntryState)) {
                    setNativeEntryState("intro");
                    setNativeEntryRegistrationFlow(false);
                    nativeEntryView.showIntro();
                }
            });
        }

        @JavascriptInterface
        public void setEntryReady() {
            runOnUiThread(() -> {
                nativeEntryWebReady = true;
                logNativeStartupStage("native_entry_ready");
                releaseNativeEntryToWeb();
                flushNativeEntryScript();
            });
        }

        @JavascriptInterface
        public void reportWebBridgeReady() {
            runOnUiThread(() -> {
                nativeEntryWebBridgeReady = true;
                flushNativeEntryScript();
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
            releaseNativeEntryToWeb();
            return;
        }

        if (webView == null || !nativeEntryWebReady || !nativeEntryWebBridgeReady) {
            pendingNativeEntryScript = script;
            nativeEntryPendingRelease = releaseAfter;
            return;
        }

        evaluateNativeEntryScript(script, releaseAfter);
    }

    private void flushNativeEntryScript() {
        if (!nativeEntryWebReady || !nativeEntryWebBridgeReady || pendingNativeEntryScript == null) return;
        String script = pendingNativeEntryScript;
        boolean releaseAfter = nativeEntryPendingRelease;
        pendingNativeEntryScript = null;
        nativeEntryPendingRelease = false;
        evaluateNativeEntryScript(script, releaseAfter);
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
        if (nativeLaunchOverlay == null || nativeEntryView == null || webView == null) return;

        nativeEntryReleaseRequested = false;
        nativeEntryVisible = false;
        nativeLaunchOverlay.removeView(nativeEntryView);
        if (webView.getParent() instanceof ViewGroup) {
            ((ViewGroup) webView.getParent()).removeView(webView);
        }
        nativeEntryView = null;
        webView.setWebViewClient(mediaWebViewClient);
        WebSettings settings = webView.getSettings();
        settings.setAllowFileAccess(false);
        contentRoot.addView(
                webView,
                0,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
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

        if (nativeLoadingView != null) {
            setNativeLoadingState("Cards are ready to play!", 100);
            nativeLoadingView.stopAnimating();
        }
        logNativeStartupStage("overlay_hide_requested");

        FrameLayout overlay = nativeLaunchOverlay;
        nativeLaunchOverlay = null;
        nativeSplashView = null;
        nativeLoadingView = null;
        overlay.animate()
                .alpha(0f)
                .setDuration(120L)
                .withEndAction(() -> {
                    nativeStartupCompletedAtMs = SystemClock.elapsedRealtime();
                    logNativeStartupStage("startup_completed");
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
        if (nativeLaunchOverlay == null || nativeEntryView == null) return;
        nativeEntryVisible = false;
        nativeLaunchOverlay.removeView(nativeEntryView);
        if (webView != null && webView.getParent() instanceof ViewGroup) {
            ((ViewGroup) webView.getParent()).removeView(webView);
        }
        nativeEntryView = null;
        if (webView != null && webView.getParent() == null) {
            webView.setWebViewClient(mediaWebViewClient);
            webView.getSettings().setAllowFileAccess(false);
            contentRoot.addView(
                    webView,
                    0,
                    new FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT
                    )
            );
        }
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
        if (webView == null || startUrlLoaded || nativeEntryVisible || isFinishing()) return;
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
        Uri launch = base.buildUpon()
                .appendQueryParameter("twa", "1")
                .appendQueryParameter("native", "1")
                .build();

        if (!hasValidatedInternet()) {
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
        webView.loadUrl(launch.toString());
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
        try {
            webView.evaluateJavascript(
                    "(function(){try{return window.__foxiesDeckHandleAndroidBack ? window.__foxiesDeckHandleAndroidBack() : false;}catch(_){return false;}})()",
                    handled -> {
                        backPressInFlight = false;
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
        if (pendingFileChooserCallback != null) {
            pendingFileChooserCallback.onReceiveValue(null);
            pendingFileChooserCallback = null;
        }
        deletePendingCameraCapture();
        if (nativeLoadingView != null) {
            nativeLoadingView.stopAnimating();
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            ServiceWorkerController.getInstance().setServiceWorkerClient(null);
        }
        if (webView != null) {
            webView.removeJavascriptInterface("FoxiesDeckNativeBilling");
            webView.removeJavascriptInterface("FoxiesDeckNativeSpeech");
            webView.removeJavascriptInterface("FoxiesDeckNativeVibration");
            webView.removeJavascriptInterface("FoxiesDeckNativeLoading");
            webView.removeJavascriptInterface("FoxiesDeckNativeEntry");
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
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
