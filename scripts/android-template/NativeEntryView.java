/*
 * Copyright 2024 FoxiesDeck
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */
package __PACKAGE__;

import android.content.Context;
import android.content.Intent;
import android.app.Activity;
import android.net.Uri;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.InputType;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.webkit.JavascriptInterface;
import android.webkit.ConsoleMessage;
import android.webkit.WebSettings;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;

import androidx.core.graphics.PathParser;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Native first-frame UI for the existing mobile gateway and landing surface.
 * It owns the local AAB entry surface. The server remains the source of truth,
 * but the last safe snapshot is rendered immediately and refreshed in the
 * background by LauncherActivity.
 */
public final class NativeEntryView extends FrameLayout {
    public interface BackCallback {
        void onResult(boolean handled);
    }

    public interface HandoffStateCallback {
        void onState(JSONObject state);
    }

    public interface Listener {
        void onIntroStart();
        void onIntroLogin();
        void onOnboardingComplete(String uiLocale, String learningLanguage, int profilePictureIndex);
        void onAuthModeChanged(boolean register);
        void onRegistrationRequested();
        void onGoogleAuth(boolean register, String nextPath);
        void onEmailAuth(boolean register, String displayName, String email, String password, String nextPath, boolean consentAccepted);
        void onNativeIntent(String intent, JSONObject payload);
        void onNativeMutation(JSONObject payload);
        void onNativeDataRequest(String type);
        void onNativeCustomCard(JSONObject payload);
        void onNativeGemConversion(JSONObject payload);
        void onNativeProfileMutation(JSONObject payload);
        void onNativePurchase(String productId, JSONObject purchaseResult);
        void onNativeImageTranslate(JSONObject payload);
        void onNativeImageWordTranslate(JSONObject payload);
        void onNativeImageWordAction(JSONObject payload);
        void onNativeImageTranslationAction(JSONObject payload);
        void onNativeMissionClaim(String missionId);
        void onBackRequested();
        void onForgotPassword();
        void onNativeEvent(String eventName);
    }

    private static final int BACKGROUND = Color.rgb(252, 243, 221);
    private static final int DARK_BACKGROUND = Color.rgb(9, 9, 9);
    private static final int ORANGE = Color.rgb(247, 104, 8);
    private static final int TEXT = Color.rgb(24, 25, 29);
    private static final int MUTED = Color.rgb(112, 112, 112);
    private static final int GREEN = Color.rgb(16, 162, 117);
    private static final int BLUE = Color.rgb(58, 135, 221);
    private static final int RED = Color.rgb(226, 76, 76);
    private static final int PURPLE = Color.rgb(112, 82, 193);
    private static final int CARD_A1 = Color.rgb(82, 191, 112);
    private static final int CARD_A2 = Color.rgb(54, 185, 202);
    private static final int CARD_B1 = Color.rgb(177, 99, 255);
    private static final int NATIVE_ENTRY_SCHEMA_VERSION = 2;
    public static final int NATIVE_FILE_CHOOSER_REQUEST_CODE = 4104;

    private final NativeEntryCopy copy;
    private final Listener listener;
    private final WebView htmlSurface;
    private final NativeBillingBridge htmlBillingBridge;
    private ValueCallback<Uri[]> pendingFileChooserCallback;
    private boolean htmlSurfaceReady;
    private String pendingHtmlState = "intro";
    private final ArrayList<CardSummary> cards = new ArrayList<>();
    private final ArrayList<CardSummary> drawCards = new ArrayList<>();
    private Typeface superWaterTypeface;
    private String uiLocale = defaultNativeLanguage();
    private String learningLanguage = "en";
    private String themeId = "default-dark";
    private String displayName = "";
    private String email = "";
    private String subscriptionPlan = "free";
    private String subscriptionStatus = "inactive";
    private String subscriptionEndsAt = "";
    private String userId = null;
    private int points;
    private int activeCount;
    private int workedCount;
    private int learnedCount;
    private int blueGems;
    private int greenGems;
    private int purpleGems;
    private int medals;
    private int currentStreak;
    private final ArrayList<String> streakDates = new ArrayList<>();
    private int waitingMissionCount;
    private int leaderboardPosition;
    private int streakPosition;
    private boolean leaderboardLoading;
    private String rankIcon = "trophy";
    private String rankLabel = "baslangic";
    private boolean authenticated;
    private boolean mobileTutorial;
    private boolean registerFlow;
    private int onboardingStep;
    private String selectedNativeLanguage = defaultNativeLanguage();
    private String selectedLearningLanguage = defaultLearningLanguage(selectedNativeLanguage);
    private boolean hasSelectedLearningLanguage;
    private int selectedProfilePicture;
    private boolean emailRegister;
    private boolean emailMode;
    private String transitionMode = "gateway";
    private String transitionDirection = "forward";
    private boolean hasOnboardingPreferences;
    private final String[] introTierOrder = {"A1", "A2", "B1"};
    private int introFocusIndex = 1;
    private FrameLayout introCardStage;
    private final Runnable introRotationRunnable = new Runnable() {
        @Override
        public void run() {
            if (introCardStage == null || !isShown()) return;
            introFocusIndex = (introFocusIndex + 1) % introTierOrder.length;
            renderIntroCards();
            postDelayed(this, 2_600L);
        }
    };

    public NativeEntryView(Context context, NativeEntryCopy copy, Listener listener) {
        this(context, copy, listener, null);
    }

    public NativeEntryView(Context context, NativeEntryCopy copy, Listener listener, WebView sharedWebView) {
        super(context);
        this.copy = copy;
        this.listener = listener;
        htmlSurface = sharedWebView == null ? new WebView(context) : sharedWebView;
        htmlBillingBridge = sharedWebView == null && context instanceof Activity
                ? new NativeBillingBridge((Activity) context)
                : null;
        configureHtmlSurface(sharedWebView != null);
        try {
            superWaterTypeface = Typeface.createFromAsset(getContext().getAssets(), "native_super_water.ttf");
        } catch (RuntimeException ignored) {
            superWaterTypeface = null;
        }
        setClickable(true);
        setFocusable(true);
        setClipChildren(false);
    }

    private void configureHtmlSurface(boolean sharedWebView) {
        WebSettings settings = htmlSurface.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportZoom(false);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(false);
        settings.setTextZoom(100);
        settings.setDefaultFontSize(16);
        settings.setMediaPlaybackRequiresUserGesture(true);
        htmlSurface.setBackgroundColor(Color.TRANSPARENT);
        htmlSurface.setOverScrollMode(View.OVER_SCROLL_NEVER);
        htmlSurface.setVerticalScrollBarEnabled(false);
        htmlSurface.setHorizontalScrollBarEnabled(false);
        htmlSurface.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                htmlSurfaceReady = true;
                renderHtmlState();
            }
        });
        htmlSurface.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (!(getContext() instanceof Activity)) return false;
                if (pendingFileChooserCallback != null) pendingFileChooserCallback.onReceiveValue(null);
                pendingFileChooserCallback = filePathCallback;
                try {
                    ((Activity) getContext()).startActivityForResult(
                            fileChooserParams.createIntent(),
                            NATIVE_FILE_CHOOSER_REQUEST_CODE
                    );
                    return true;
                } catch (RuntimeException ignored) {
                    pendingFileChooserCallback = null;
                    filePathCallback.onReceiveValue(null);
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                android.util.Log.e("FoxiesDeckNativeEntry", message.message()
                        + " @" + message.sourceId() + ":" + message.lineNumber());
                return true;
            }
        });
        htmlSurface.addJavascriptInterface(new NativeEntryHtmlBridge(), "FoxiesDeckNative");
        if (htmlBillingBridge != null) {
            htmlSurface.addJavascriptInterface(htmlBillingBridge, "FoxiesDeckNativeBilling");
        }
        htmlSurface.loadUrl("file:///android_asset/native-entry.html");
    }

    @Override
    protected void onDetachedFromWindow() {
        if (pendingFileChooserCallback != null) {
            pendingFileChooserCallback.onReceiveValue(null);
            pendingFileChooserCallback = null;
        }
        if (htmlBillingBridge != null) htmlBillingBridge.close();
        super.onDetachedFromWindow();
    }

    public boolean handleActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != NATIVE_FILE_CHOOSER_REQUEST_CODE) return false;
        ValueCallback<Uri[]> callback = pendingFileChooserCallback;
        pendingFileChooserCallback = null;
        if (callback != null) callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
        return true;
    }

    private boolean useHtmlSurface() {
        return true;
    }

    private void renderHtmlState() {
        if (!htmlSurfaceReady) return;
        String script = "window.__FoxiesDeckNativeEntryView&&window.__FoxiesDeckNativeEntryView.render("
                + JSONObject.quote(pendingHtmlState) + ","
                + htmlContextJson().toString() + ");";
        htmlSurface.post(() -> htmlSurface.evaluateJavascript(script, null));
    }

    private void pushHtmlContext() {
        if (!htmlSurfaceReady) return;
        String script = "window.__FoxiesDeckNativeEntryView&&window.__FoxiesDeckNativeEntryView.updateContext&&window.__FoxiesDeckNativeEntryView.updateContext("
                + htmlContextJson().toString() + ");";
        htmlSurface.post(() -> htmlSurface.evaluateJavascript(script, null));
    }

    private JSONObject htmlContextJson() {
        JSONObject context = new JSONObject();
        try {
            context.put("schemaVersion", NATIVE_ENTRY_SCHEMA_VERSION);
            context.put("uiLocale", uiLocale);
            context.put("learningLanguage", learningLanguage);
            context.put("themeId", themeId);
            context.put("displayName", displayName);
            context.put("email", email);
            JSONObject subscription = new JSONObject();
            subscription.put("plan", subscriptionPlan);
            subscription.put("status", subscriptionStatus);
            subscription.put("endsAt", subscriptionEndsAt);
            context.put("subscription", subscription);
            context.put("points", points);
            context.put("activeCount", activeCount);
            context.put("workedCount", workedCount);
            context.put("learnedCount", learnedCount);
            context.put("blueGems", blueGems);
            context.put("greenGems", greenGems);
            context.put("purpleGems", purpleGems);
            context.put("medals", medals);
            context.put("currentStreak", currentStreak);
            JSONArray streakDateArray = new JSONArray();
            for (String date : streakDates) streakDateArray.put(date);
            context.put("streakDates", streakDateArray);
            context.put("waitingMissionCount", waitingMissionCount);
            context.put("leaderboardPosition", leaderboardPosition > 0 ? leaderboardPosition : JSONObject.NULL);
            context.put("streakPosition", streakPosition > 0 ? streakPosition : JSONObject.NULL);
            context.put("leaderboardLoading", leaderboardLoading);
            context.put("rankIcon", rankIcon);
            context.put("rankLabel", rankLabel);
            context.put("authenticated", authenticated);
            context.put("userId", userId == null ? JSONObject.NULL : userId);
            context.put("registerFlow", registerFlow);
            context.put("emailMode", emailMode);
            context.put("transitionMode", transitionMode);
            context.put("transitionDirection", transitionDirection);
            context.put("onboardingStep", onboardingStep);
            context.put("selectedNativeLanguage", selectedNativeLanguage);
            context.put("selectedLearningLanguage", selectedLearningLanguage);
            context.put("hasSelectedLearningLanguage", hasSelectedLearningLanguage);
            context.put("selectedProfilePicture", selectedProfilePicture);
            context.put("hasOnboardingPreferences", hasOnboardingPreferences);
            context.put("nextPath", buildNextPath());
            context.put("introFocus", introFocusIndex);
            context.put("usesSuperWater", canUseSuperWater(uiLocale));
            context.put("defaultLearningLanguage", defaultLearningLanguage(selectedNativeLanguage));

            JSONObject labels = new JSONObject();
            labels.put("introTitle", copy.get(uiLocale, "auth.intro.title"));
            labels.put("introStart", copy.get(uiLocale, "auth.intro.start"));
            labels.put("onboardingNativeTitle", copy.get(uiLocale, "auth.onboarding.nativeLanguageTitle"));
            labels.put("onboardingLearningTitle", copy.get(uiLocale, "auth.onboarding.learningLanguageTitle"));
            labels.put("profileTitle", copy.get(uiLocale, "profilePicture.title"));
            labels.put("onboardingSelect", copy.get(uiLocale, "auth.onboarding.selectLanguage"));
            labels.put("onboardingContinue", copy.get(uiLocale, "auth.onboarding.continue"));
            labels.put("authWelcome", copy.format(uiLocale, "auth.mobile.welcomeDescription", "language", languageName(learningLanguage)));
            labels.put("googleSignIn", copy.get(uiLocale, "auth.google.signIn"));
            labels.put("googleSignUp", copy.get(uiLocale, "auth.google.signUp"));
            labels.put("useEmail", copy.get(uiLocale, "auth.mobile.useEmailInstead"));
            labels.put("consent", copy.get(uiLocale, "auth.google.consentPrefix")
                    + copy.get(uiLocale, "auth.google.consentTerms")
                    + copy.get(uiLocale, "auth.google.consentAnd")
                    + copy.get(uiLocale, "auth.google.consentPrivacy")
                    + copy.get(uiLocale, "auth.google.consentSuffix"));
            labels.put("consentPrefix", copy.get(uiLocale, "auth.google.consentPrefix"));
            labels.put("consentTerms", copy.get(uiLocale, "auth.google.consentTerms"));
            labels.put("consentAnd", copy.get(uiLocale, "auth.google.consentAnd"));
            labels.put("consentPrivacy", copy.get(uiLocale, "auth.google.consentPrivacy"));
            labels.put("consentSuffix", copy.get(uiLocale, "auth.google.consentSuffix"));
            labels.put("registerConsentPrefix", copy.get(uiLocale, "register.consentPrefix"));
            labels.put("registerConsentTerms", copy.get(uiLocale, "register.consentTerms"));
            labels.put("registerConsentAnd", copy.get(uiLocale, "register.consentAnd"));
            labels.put("registerConsentPrivacy", copy.get(uiLocale, "register.consentPrivacy"));
            labels.put("registerConsentSuffix", copy.get(uiLocale, "register.consentSuffix"));
            labels.put("registerTitle", copy.get(uiLocale, "auth.register.title"));
            labels.put("loginTitle", copy.get(uiLocale, "auth.login.title"));
            labels.put("displayName", copy.get(uiLocale, "common.displayName"));
            labels.put("email", copy.get(uiLocale, "common.email"));
            labels.put("password", copy.get(uiLocale, "common.password"));
            labels.put("passwordShow", copy.get(uiLocale, "auth.password.show"));
            labels.put("passwordHide", copy.get(uiLocale, "auth.password.hide"));
            labels.put("forgotPassword", copy.get(uiLocale, "auth.login.forgotPassword"));
            labels.put("hasAccount", copy.get(uiLocale, "auth.register.hasAccount"));
            labels.put("noAccount", copy.get(uiLocale, "auth.login.noAccount"));
            labels.put("leaderboard", copy.get(uiLocale, "leaderboard.open"));
            labels.put("rank", copy.get(uiLocale, "home.mobile.rankLabel"));
            labels.put("points", copy.get(uiLocale, "home.mobile.pointsLabel"));
            labels.put("myCards", copy.get(uiLocale, "home.mobile.myCards"));
            labels.put("noCards", copy.get(uiLocale, "home.mobile.noActiveCardsTitle"));
            labels.put("noCardsDescription", copy.get(uiLocale, "home.mobile.noActiveCardsDescription"));
            labels.put("loading", copy.get(uiLocale, "common.loading"));
            labels.put("loading", copy.get(uiLocale, "common.loading"));
            labels.put("maybeLater", copy.get(uiLocale, "common.maybeLater"));
            labels.put("activeCardLimitTitle", copy.get(uiLocale, "limit.activeCardLimitTitle"));
            labels.put("activeCardLimitDescription", copy.get(uiLocale, "limit.activeCardLimitDescription"));
            labels.put("activeCardLimitLearnButton", copy.get(uiLocale, "limit.activeCardLimitLearnButton"));
            labels.put("learnedCardLimitTitle", copy.get(uiLocale, "limit.learnedCardLimitTitle"));
            labels.put("learnedCardLimitDescription", copy.get(uiLocale, "limit.learnedCardLimitDescription"));
            labels.put("learnedReviewSubscriptionTitle", copy.get(uiLocale, "limit.learnedReviewSubscriptionTitle"));
            labels.put("learnedReviewSubscriptionDescription", copy.get(uiLocale, "limit.learnedReviewSubscriptionDescription"));
            labels.put("upgradeButtonFirstMonthFree", copy.get(uiLocale, "limit.upgradeButtonFirstMonthFree"));
            labels.put("removeLimits", copy.get(uiLocale, "limit.removeLimits"));
            labels.put("limitDefaultTitle", copy.get(uiLocale, "limit.defaultTitle"));
            labels.put("limitDefaultDescription", copy.get(uiLocale, "limit.defaultDescription"));
            labels.put("pricingManage", copy.get(uiLocale, "pricing.ctaManage"));
            labels.put("pricingSubscribe", copy.get(uiLocale, "pricing.ctaSubscribe"));
            labels.put("startLearning", copy.get(uiLocale, "home.mobile.startLearning"));
            labels.put("review", copy.get(uiLocale, "home.mobile.repeatLearned"));
            labels.put("addCard", copy.get(uiLocale, "home.mobile.addCard"));
            labels.put("drawCards", copy.get(uiLocale, "home.mobile.drawCards"));
            labels.put("customCard", copy.get(uiLocale, "createCard.mobileTitle"));
            labels.put("groups", copy.get(uiLocale, "cards.groups.title"));
            labels.put("groupsDescription", copy.get(uiLocale, "cards.groups.description"));
            labels.put("groupsConfirmMessage", copy.get(uiLocale, "cards.groups.confirmMessage"));
            labels.put("groupsConfirmCancel", copy.get(uiLocale, "cards.groups.confirmCancel"));
            labels.put("groupsConfirmAdd", copy.get(uiLocale, "cards.groups.confirmAdd"));
            labels.put("groupAdd", copy.get(uiLocale, "cards.groups.add"));
            labels.put("addToDeck", copy.get(uiLocale, "cards.addToDeck"));
            labels.put("skip", copy.get(uiLocale, "cards.skip"));
            labels.put("swipeInstruction", copy.get(uiLocale, "cards.swipeInstruction"));
            labels.put("term", copy.get(uiLocale, "createCard.term"));
            labels.put("termPlaceholder", copy.get(uiLocale, "createCard.termPlaceholder"));
            labels.put("generate", copy.get(uiLocale, "createCard.generate"));
            labels.put("targetLanguageLabel", copy.get(uiLocale, "createCard.targetLanguage.label"));
            labels.put("directionNativeToLearning", copy.get(uiLocale, "createCard.direction.nativeToLearning"));
            labels.put("directionLearningToNative", copy.get(uiLocale, "createCard.direction.learningToNative"));
            labels.put("back", copy.get(uiLocale, "common.back"));
            labels.put("close", copy.get(uiLocale, "common.close"));
            labels.put("add", copy.get(uiLocale, "createCard.add"));
            labels.put("generating", copy.get(uiLocale, "createCard.generating"));
            labels.put("alreadyInDeck", copy.get(uiLocale, "cards.groups.inDeck"));
            labels.put("claim", copy.get(uiLocale, "missions.claim"));
            labels.put("remove", copy.get(uiLocale, "common.delete"));
            labels.put("active", copy.get(uiLocale, "home.mobile.activeCards"));
            labels.put("missions", copy.get(uiLocale, "home.mobile.missions"));
            labels.put("missionClaimed", copy.get(uiLocale, "missions.claimed"));
            labels.put("missionLocked", copy.get(uiLocale, "missions.locked"));
            labels.put("missionProgressLabel", copy.get(uiLocale, "missions.progressLabel"));
            labels.put("missionRewardChest", copy.get(uiLocale, "missions.reward.chest"));
            labels.put("missionRewardPoints", copy.get(uiLocale, "missions.reward.points"));
            labels.put("missionTypeAddCards", copy.get(uiLocale, "missions.type.addCards"));
            labels.put("missionTypeLearnCards", copy.get(uiLocale, "missions.type.learnCards"));
            labels.put("missionTypeGameLevel", copy.get(uiLocale, "missions.type.gameLevel"));
            labels.put("missionTypeAiPractice", copy.get(uiLocale, "missions.type.aiPractice"));
            labels.put("missionUnknownCharacter", copy.get(uiLocale, "missions.unknownCharacter"));
            labels.put("dayStreak", copy.get(uiLocale, "dayStreak.title"));
            labels.put("dayStreakDailySeries", copy.get(uiLocale, "dayStreak.dailySeries"));
            labels.put("dayStreakLongest", copy.get(uiLocale, "dayStreak.longestSeries"));
            labels.put("dayStreakThisWeek", copy.get(uiLocale, "dayStreak.thisWeek"));
            labels.put("dayStreakCalendar", copy.get(uiLocale, "dayStreak.calendar"));
            labels.put("dayStreakComeBack", copy.get(uiLocale, "dayStreak.comeBack"));
            labels.put("dayStreakWeekView", copy.get(uiLocale, "dayStreak.weekView"));
            labels.put("dayStreakLoggedIn", copy.get(uiLocale, "dayStreak.loggedIn"));
            labels.put("dayStreakNotLoggedIn", copy.get(uiLocale, "dayStreak.notLoggedIn"));
            labels.put("dayStreakLoading", copy.get(uiLocale, "dayStreak.loading"));
            labels.put("themeTitle", copy.get(uiLocale, "theme.title"));
            labels.put("themeUpgradeTitle", copy.get(uiLocale, "theme.upgradeTitle"));
            labels.put("themeUpgradeDescription", copy.get(uiLocale, "theme.upgradeDescription"));
            labels.put("themeUpgradeCta", copy.get(uiLocale, "theme.upgradeCta"));
            labels.put("accountTitle", copy.get(uiLocale, "page.account.title"));
            labels.put("accountSubscription", copy.get(uiLocale, "account.subscription.title"));
            labels.put("accountSubscriptionDetails", copy.get(uiLocale, "account.subscription.viewDetails"));
            labels.put("purchaseLoading", copy.get(uiLocale, "common.loading"));
            labels.put("purchaseError", copy.get(uiLocale, "account.subscription.error"));
            labels.put("pricingTitle", copy.get(uiLocale, "pricing.title"));
            labels.put("pricingBasic", copy.get(uiLocale, "pricing.basic"));
            labels.put("pricingPro", copy.get(uiLocale, "pricing.pro"));
            labels.put("pricingFree", copy.get(uiLocale, "pricing.free"));
            labels.put("pricingMonthly", copy.get(uiLocale, "pricing.billingMonthly"));
            labels.put("pricingYearly", copy.get(uiLocale, "pricing.billingYearly"));
            labels.put("pricingPriceWithPeriod", copy.get(uiLocale, "pricing.ctaPriceWithPeriod"));
            labels.put("pricingFirstMonthFree", copy.get(uiLocale, "pricing.ctaStartFirstMonthFreeTrial"));
            labels.put("pricingTrialAfter", copy.get(uiLocale, "pricing.ctaTrialAfter"));
            labels.put("pricingCurrentAndManage", copy.get(uiLocale, "pricing.ctaCurrentAndManage"));
        labels.put("imageTranslateTitle", copy.get(uiLocale, "imageTranslate.title"));
        labels.put("imageTranslateDescription", copy.get(uiLocale, "imageTranslate.description"));
        labels.put("imageTranslateScanLanguageTitle", copy.get(uiLocale, "imageTranslate.scanLanguageTitle"));
        labels.put("imageTranslateModeLabel", copy.get(uiLocale, "imageTranslate.modeLabel"));
        labels.put("imageTranslateAddImage", copy.get(uiLocale, "imageTranslate.addImage"));
        labels.put("imageTranslateImageMode", copy.get(uiLocale, "imageTranslate.imageMode"));
        labels.put("imageTranslateTextMode", copy.get(uiLocale, "imageTranslate.textMode"));
        labels.put("imageTranslateCamera", copy.get(uiLocale, "imageTranslate.camera"));
        labels.put("imageTranslateGallery", copy.get(uiLocale, "imageTranslate.gallery"));
        labels.put("imageTranslateLoadingImage", copy.get(uiLocale, "imageTranslate.loadingImage"));
        labels.put("imageTranslateUploadedImages", copy.get(uiLocale, "imageTranslate.uploadedImages"));
        labels.put("imageTranslateRemoveImage", copy.get(uiLocale, "imageTranslate.removeImage"));
        labels.put("imageTranslateTextPlaceholder", copy.get(uiLocale, "imageTranslate.textPlaceholder"));
        labels.put("imageTranslateGenerating", copy.get(uiLocale, "imageTranslate.generating"));
        labels.put("imageTranslateGenerate", copy.get(uiLocale, "imageTranslate.generate"));
        labels.put("imageTranslateUpgradeToPro", copy.get(uiLocale, "imageTranslate.upgradeToPro"));
            labels.put("imageTranslateNoImages", copy.get(uiLocale, "imageTranslate.noImages"));
            labels.put("imageTranslateNewText", copy.get(uiLocale, "imageTranslate.newText"));
             labels.put("imageTranslateAnswerQuestions", copy.get(uiLocale, "imageTranslate.answerQuestions"));
             labels.put("imageTranslateCropTitle", copy.get(uiLocale, "imageTranslate.cropTitle"));
             labels.put("imageTranslateCropConfirm", copy.get(uiLocale, "imageTranslate.cropConfirm"));
             labels.put("imageTranslateSourceText", copy.get(uiLocale, "imageTranslate.sourceText"));
            labels.put("imageTranslateTranslatedText", copy.get(uiLocale, "imageTranslate.translatedText"));
            labels.put("imageTranslateMyTranslations", copy.get(uiLocale, "imageTranslate.myTranslations"));
            labels.put("imageTranslateTranslationCount", copy.get(uiLocale, "imageTranslate.translationCount"));
            labels.put("imageTranslateTranslationDetails", copy.get(uiLocale, "imageTranslate.translationDetails"));
            labels.put("imageTranslateNoTranslations", copy.get(uiLocale, "imageTranslate.noTranslations"));
            labels.put("imageTranslateDeleteTranslation", copy.get(uiLocale, "imageTranslate.deleteTranslation"));
            labels.put("imageTranslateDeleteTranslationConfirm", copy.get(uiLocale, "imageTranslate.deleteTranslationConfirm"));
            labels.put("imageTranslateCancel", copy.get(uiLocale, "imageTranslate.cancel"));
            labels.put("imageTranslateDelete", copy.get(uiLocale, "imageTranslate.delete"));
            labels.put("imageTranslateLoadingTranslations", copy.get(uiLocale, "imageTranslate.loadingTranslations"));
            labels.put("imageTranslateCopySourceText", copy.get(uiLocale, "imageTranslate.copySourceText"));
            labels.put("imageTranslateCopyTranslation", copy.get(uiLocale, "imageTranslate.copyTranslation"));
            labels.put("imageTranslateAdded", copy.get(uiLocale, "imageTranslate.added"));
            labels.put("imageTranslateAdd", copy.get(uiLocale, "imageTranslate.add"));
            labels.put("imageTranslateAdding", copy.get(uiLocale, "imageTranslate.adding"));
            labels.put("imageTranslateWordDetails", copy.get(uiLocale, "imageTranslate.wordDetails"));
            labels.put("imageTranslateContext", copy.get(uiLocale, "imageTranslate.context"));
            labels.put("imageTranslateParagraph", copy.get(uiLocale, "imageTranslate.paragraph"));
            labels.put("imageTranslateQuestion", copy.get(uiLocale, "imageTranslate.question"));
            labels.put("imageTranslateTranslatingWord", copy.get(uiLocale, "imageTranslate.translatingWord"));
            labels.put("imageTranslateCloseWordDetails", copy.get(uiLocale, "imageTranslate.closeWordDetails"));
            labels.put("imageTranslateError", copy.get(uiLocale, "imageTranslate.error.upstream_error"));
            labels.put("imageTranslateErrorImageLimit", copy.get(uiLocale, "imageTranslate.error.imageLimit"));
            labels.put("imageTranslateErrorInvalidImage", copy.get(uiLocale, "imageTranslate.error.invalidImage"));
            labels.put("imageTranslateErrorNoImages", copy.get(uiLocale, "imageTranslate.error.noImages"));
            labels.put("imageTranslateErrorNoText", copy.get(uiLocale, "imageTranslate.error.noText"));
            labels.put("imageTranslateErrorNoTextDetected", copy.get(uiLocale, "imageTranslate.error.no_text_detected"));
            labels.put("imageTranslateErrorAuthRequired", copy.get(uiLocale, "imageTranslate.error.auth_required"));
            labels.put("imageTranslateErrorNotConfigured", copy.get(uiLocale, "imageTranslate.error.not_configured"));
            labels.put("imageTranslateErrorInvalidRequest", copy.get(uiLocale, "imageTranslate.error.invalid_request"));
            labels.put("imageTranslateErrorUsageUnavailable", copy.get(uiLocale, "imageTranslate.error.usage_unavailable"));
            labels.put("imageTranslateErrorAiDailyLimit", copy.get(uiLocale, "imageTranslate.error.ai_daily_limit"));
            labels.put("imageTranslateErrorAiMonthlyLimit", copy.get(uiLocale, "imageTranslate.error.ai_monthly_limit"));
            labels.put("imageTranslateErrorUnknown", copy.get(uiLocale, "imageTranslate.error.unknown"));
            labels.put("imageTranslateErrorWordTranslationFailed", copy.get(uiLocale, "imageTranslate.error.wordTranslationFailed"));
            labels.put("accountProfile", copy.get(uiLocale, "page.profile.title"));
            labels.put("accountSettings", copy.get(uiLocale, "page.account.title"));
            labels.put("logout", copy.get(uiLocale, "auth.logout"));
            labels.put("subscriptionFree", "FREE");
            labels.put("subscriptionBasic", "BASIC");
            labels.put("subscriptionPro", "PRO");
            labels.put("medals", copy.get(uiLocale, "medals.name"));
            labels.put("medalDetailsTitle", copy.get(uiLocale, "medals.detailsTitle"));
            labels.put("medalDescription", copy.get(uiLocale, "medals.description"));
            labels.put("leaderboardOpen", copy.get(uiLocale, "leaderboard.open"));
            labels.put("leaderboardPosition", copy.get(uiLocale, "leaderboard.scope"));
            labels.put("leaderboardPrivate", copy.get(uiLocale, "leaderboard.lockedDescription"));
            labels.put("gemDetailsTitle", copy.get(uiLocale, "gems.detailsTitle"));
            labels.put("gemBlueName", copy.get(uiLocale, "gems.blueName"));
            labels.put("gemGreenName", copy.get(uiLocale, "gems.greenName"));
            labels.put("gemPurpleName", copy.get(uiLocale, "gems.purpleName"));
            labels.put("gemBlueDescription", copy.get(uiLocale, "gems.blueDescription"));
            labels.put("gemGreenDescription", copy.get(uiLocale, "gems.greenDescription"));
            labels.put("gemPurpleDescription", copy.get(uiLocale, "gems.purpleDescription"));
            labels.put("gemConvert", copy.get(uiLocale, "gems.convert"));
            labels.put("gemRemoveCard", copy.get(uiLocale, "gems.removeCard"));
            labels.put("gemMarkLearned", copy.get(uiLocale, "gems.markLearned"));
            labels.put("gemConfirmRemove", copy.get(uiLocale, "gems.confirmRemove"));
            labels.put("gemConfirmLearned", copy.get(uiLocale, "gems.confirmLearned"));
            labels.put("gemConfirm", copy.get(uiLocale, "gems.confirm"));
            labels.put("gemCancel", copy.get(uiLocale, "gems.cancel"));
            labels.put("leaderboardStreaks", copy.get(uiLocale, "leaderboard.streaks"));
            labels.put("cardsCenterTitle", copy.get(uiLocale, "cards.centerTitle"));
            labels.put("cardsAll", copy.get(uiLocale, "cards.all"));
            labels.put("cardsToLearn", copy.get(uiLocale, "cards.toLearn"));
            labels.put("cardsLearned", copy.get(uiLocale, "cards.learned"));
            labels.put("cardsReview", copy.get(uiLocale, "cards.review"));
            labels.put("grammarDetails", copy.get(uiLocale, "cards.grammarDetails"));
            labels.put("grammarUnavailable", copy.get(uiLocale, "cards.grammarUnavailable"));
            labels.put("ask", copy.get(uiLocale, "cards.ask"));
            labels.put("tapToContinue", copy.get(uiLocale, "cards.tapToContinue"));
            labels.put("reviewToLearnIntro", copy.get(uiLocale, "cards.reviewToLearnIntro"));
            labels.put("reviewLearnedIntro", copy.get(uiLocale, "cards.reviewLearnedIntro"));
            labels.put("previousCard", copy.get(uiLocale, "cards.previousCard"));
            labels.put("nextCard", copy.get(uiLocale, "cards.nextCard"));
            labels.put("emptyLanguageActionsTitle", copy.get(uiLocale, "home.mobile.emptyLanguageActions.title"));
            labels.put("noWordsInLanguage", copy.get(uiLocale, "home.mobile.noWordsInLanguage"));
            labels.put("noLearnedCards", copy.get(uiLocale, "home.mobile.noLearnedWordsInLanguage"));
            labels.put("noLearnedCardsTitle", copy.get(uiLocale, "home.mobile.noLearnedCardsTitle"));
            labels.put("noLearnedCardsDescription", copy.get(uiLocale, "home.mobile.noLearnedWordsInLanguageDescription"));
            labels.put("randomCardChoice", copy.get(uiLocale, "tutorial.cardModes.random.title"));
            labels.put("customCardChoice", copy.get(uiLocale, "tutorial.cardModes.custom.title"));
            labels.put("groupCardChoice", copy.get(uiLocale, "tutorial.cardModes.groups.title"));
            labels.put("tutorialWelcome", copy.get(uiLocale, "tutorial.welcome"));
            labels.put("tutorialWelcomeAddCards", copy.get(uiLocale, "tutorial.welcomeAddCards"));
            labels.put("tutorialCardModesTitle", copy.get(uiLocale, "tutorial.cardModes.title"));
            labels.put("tutorialRandomDescription", copy.get(uiLocale, "tutorial.cardModes.random.description"));
            labels.put("tutorialCustomDescription", copy.get(uiLocale, "tutorial.cardModes.custom.description"));
            labels.put("tutorialGroupsDescription", copy.get(uiLocale, "tutorial.cardModes.groups.description"));
            labels.put("tutorialCardsAction", copy.get(uiLocale, "tutorial.landingCardsAction"));
            labels.put("tutorialCardsMessage", copy.get(uiLocale, "tutorial.landingCardsMessage"));
            labels.put("tutorialMessageButton", copy.get(uiLocale, "tutorial.collectionMessageButton"));
            labels.put("tutorialCardCollectionPrompt", copy.get(uiLocale, "tutorial.cardCollectionPrompt"));
            labels.put("tutorialStartLearningAction", copy.get(uiLocale, "tutorial.landingStartLearningAction"));
            labels.put("tutorialNext", copy.get(uiLocale, "tutorial.next"));
            labels.put("tutorialAddCards", copy.get(uiLocale, "tutorial.addCards"));
            labels.put("tutorialSkip", copy.get(uiLocale, "tutorial.skip"));
            labels.put("tutorialUnderstood", copy.get(uiLocale, "tutorial.understood"));
            labels.put("navGames", copy.get(uiLocale, "nav.gamesShort"));
            labels.put("navPractice", copy.get(uiLocale, "nav.aiPracticeShort"));
            labels.put("navHome", copy.get(uiLocale, "nav.home"));
            labels.put("navAsk", copy.get(uiLocale, "nav.askShort"));
            labels.put("navPremium", copy.get(uiLocale, "nav.pricing"));
            labels.put("navPremiumFree", "FREE");
            labels.put("activeCards", copy.get(uiLocale, "home.mobile.activeCards"));
            labels.put("workedCards", copy.get(uiLocale, "home.mobile.workedCards"));
            labels.put("learnedCards", copy.get(uiLocale, "home.mobile.learnedCards"));
            labels.put("points", copy.get(uiLocale, "home.mobile.pointsLabel"));
            labels.put("rankInfoTitle", copy.get(uiLocale, "home.mobile.rankInfoTitle"));
            labels.put("rankInfoProgress", copy.get(uiLocale, "home.mobile.rankInfoProgress"));
            labels.put("rankInfoNextRank", copy.get(uiLocale, "home.mobile.rankInfoNextRank"));
            labels.put("rankInfoRemaining", copy.get(uiLocale, "home.mobile.rankInfoRemaining"));
            labels.put("rankInfoMaxRank", copy.get(uiLocale, "home.mobile.rankInfoMaxRank"));
            labels.put("cardLanguage", copy.get(uiLocale, "home.mobile.cardLanguage"));
            labels.put("languageMatchTitle", copy.get(uiLocale, "locale.languageMatchTitle"));
            labels.put("languageMatchDescription", copy.get(uiLocale, "locale.languageMatchDescription"));
            labels.put("languageMatchSwap", copy.get(uiLocale, "locale.languageMatchSwap"));
            labels.put("languageMatchCancel", copy.get(uiLocale, "locale.languageMatchCancel"));
            labels.put("noCards", copy.get(uiLocale, "home.mobile.noActiveCardsTitle"));
            labels.put("leaderboardBadge", copy.get(uiLocale, "home.mobile.leaderboardBadge"));
            labels.put("rankBaslangic", copy.get(uiLocale, "rank.baslangic"));
            labels.put("rankKartCiragi", copy.get(uiLocale, "rank.kart-ciragi"));
            labels.put("rankKelimeToplayici", copy.get(uiLocale, "rank.kelime-toplayici"));
            labels.put("rankDilYolcusu", copy.get(uiLocale, "rank.dil-yolcusu"));
            labels.put("rankAkiciOgrenci", copy.get(uiLocale, "rank.akici-ogrenci"));
            labels.put("rankKelimeUstasi", copy.get(uiLocale, "rank.kelime-ustasi"));
            labels.put("rankCokDilli", copy.get(uiLocale, "rank.cok-dilli"));
            labels.put("rankSeckinKoleksiyoncu", copy.get(uiLocale, "rank.seckin-koleksiyoncu"));
            labels.put("rankDilBilgesi", copy.get(uiLocale, "rank.dil-bilgesi"));
            labels.put("rankEfsane", copy.get(uiLocale, "rank.efsane"));
            context.put("labels", labels);

            JSONObject languageNames = new JSONObject();
            String[] languageCodes = {"tr", "en", "de", "ru", "fr", "es", "it", "pt", "nl", "pl", "ar", "ja", "ko", "zh-CN"};
            for (String code : languageCodes) languageNames.put(code, languageName(code));
            context.put("languageNames", languageNames);

            JSONObject languageNamesByLocale = new JSONObject();
            JSONObject onboardingLabelsByLocale = new JSONObject();
            JSONObject profileNamesByLocale = new JSONObject();
            String[] supportedLocales = {"tr", "en", "de", "ru", "fr", "es", "it", "pt", "nl", "pl", "ar", "ja", "ko", "zh-CN"};
            String[] onboardingLabelKeys = {
                    "auth.intro.title",
                    "auth.intro.start",
                    "auth.onboarding.nativeLanguageTitle",
                    "auth.onboarding.learningLanguageTitle",
                    "profilePicture.title",
                    "auth.onboarding.selectLanguage",
                    "auth.onboarding.continue"
            };
            String[] onboardingLabelNames = {
                    "introTitle",
                    "introStart",
                    "onboardingNativeTitle",
                    "onboardingLearningTitle",
                    "profileTitle",
                    "onboardingSelect",
                    "onboardingContinue"
            };
            String[] profileKeys = {"cat", "dog", "rabbit", "bear", "panda", "lion", "elephant", "penguin", "koala", "monkey", "giraffe", "zebra", "cow", "pig", "frog", "chick", "sheep", "raccoon", "hippopotamus"};
            for (String locale : supportedLocales) {
                JSONObject localizedNames = new JSONObject();
                for (String code : languageCodes) localizedNames.put(code, copy.get(locale, "language." + code));
                languageNamesByLocale.put(locale, localizedNames);

                JSONObject localizedOnboarding = new JSONObject();
                for (int index = 0; index < onboardingLabelKeys.length; index++) {
                    localizedOnboarding.put(onboardingLabelNames[index], copy.get(locale, onboardingLabelKeys[index]));
                }
                onboardingLabelsByLocale.put(locale, localizedOnboarding);

                JSONArray localizedProfiles = new JSONArray();
                for (String key : profileKeys) localizedProfiles.put(copy.get(locale, "profilePicture.name." + key));
                profileNamesByLocale.put(locale, localizedProfiles);
            }
            context.put("languageNamesByLocale", languageNamesByLocale);
            context.put("onboardingLabelsByLocale", onboardingLabelsByLocale);
            context.put("profileNamesByLocale", profileNamesByLocale);

            JSONArray profileNames = new JSONArray();
            for (String key : profileKeys) profileNames.put(copy.get(uiLocale, "profilePicture.name." + key));
            context.put("profileNames", profileNames);
            context.put("nativeLanguageOrder", new JSONArray(nativeLanguageOrder()));
            context.put("learningLanguageOrder", new JSONArray(learningLanguageOrder()));

            JSONArray cardArray = new JSONArray();
            for (CardSummary card : cards) {
                cardArray.put(serializeCard(card));
            }
            context.put("cards", cardArray);
            JSONArray drawCardArray = new JSONArray();
            for (CardSummary card : drawCards) drawCardArray.put(serializeCard(card));
            context.put("drawCards", drawCardArray);
        } catch (Exception ignored) {
            // The optional first-frame surface can fall back to its safe defaults.
        }
        return context;
    }

    public void setContextSnapshot(String serialized) {
        if (serialized == null || serialized.length() > 120_000) return;
        try {
            JSONObject snapshot = new JSONObject(serialized);
            int schemaVersion = snapshot.optInt("schemaVersion", 0);
            if (schemaVersion > NATIVE_ENTRY_SCHEMA_VERSION) return;
            authenticated = snapshot.optBoolean("authenticated", false);
            mobileTutorial = snapshot.optBoolean("mobileTutorial", false);
            userId = snapshot.optString("userId", null);
            displayName = snapshot.optString("displayName", "");
            email = snapshot.optString("email", "");
            JSONObject subscription = snapshot.optJSONObject("subscription");
            if (subscription != null) {
                subscriptionPlan = subscription.optString("plan", "free");
                subscriptionStatus = subscription.optString("status", "inactive");
                subscriptionEndsAt = subscription.optString("endsAt", "");
            }
            points = Math.max(0, snapshot.optInt("points", 0));
            activeCount = Math.max(0, snapshot.optInt("activeCount", 0));
            workedCount = Math.max(0, snapshot.optInt("workedCount", 0));
            learnedCount = Math.max(0, snapshot.optInt("learnedCount", 0));
            blueGems = Math.max(0, snapshot.optInt("blueGems", 0));
            greenGems = Math.max(0, snapshot.optInt("greenGems", 0));
            purpleGems = Math.max(0, snapshot.optInt("purpleGems", 0));
            medals = Math.max(0, snapshot.optInt("medals", 0));
            currentStreak = Math.max(0, snapshot.optInt("currentStreak", 0));
            streakDates.clear();
            JSONArray serializedStreakDates = snapshot.optJSONArray("streakDates");
            if (serializedStreakDates != null) {
                for (int index = 0; index < serializedStreakDates.length() && index < 400; index++) {
                    String date = serializedStreakDates.optString(index, "");
                    if (date.matches("\\d{4}-\\d{2}-\\d{2}")) streakDates.add(date);
                }
            }
            if (snapshot.has("waitingMissionCount")) {
                waitingMissionCount = Math.max(0, snapshot.optInt("waitingMissionCount", 0));
            }
            if (snapshot.has("leaderboardPosition")) {
                leaderboardPosition = Math.max(0, snapshot.optInt("leaderboardPosition", 0));
            }
            if (snapshot.has("streakPosition")) {
                streakPosition = Math.max(0, snapshot.optInt("streakPosition", 0));
            }
            if (snapshot.has("leaderboardLoading")) {
                leaderboardLoading = snapshot.optBoolean("leaderboardLoading", false);
            }
            rankIcon = snapshot.optString("rankIcon", "trophy");
            rankLabel = snapshot.optString("rankLabel", "baslangic");
            JSONObject rank = snapshot.optJSONObject("rank");
            if (rank != null) {
                rankIcon = rank.optString("icon", rankIcon);
                rankLabel = rank.optString("label", rankLabel);
            }
            uiLocale = normalizeLocale(snapshot.optString("uiLocale", uiLocale));
            learningLanguage = normalizeLanguage(snapshot.optString("learningLanguage", learningLanguage));
            themeId = snapshot.optString("themeId", themeId);
            selectedProfilePicture = Math.max(0, Math.min(18, snapshot.optInt("profilePictureIndex", selectedProfilePicture)));
            JSONArray serializedCards = snapshot.optJSONArray("cards");
            cards.clear();
            readCardSummaries(serializedCards, cards, 100);
            drawCards.clear();
            readCardSummaries(snapshot.optJSONArray("drawCards"), drawCards, 100);
        } catch (Exception ignored) {
            // Local UI cache is optional; the WebView remains authoritative.
        }
        pushHtmlContext();
    }

    public boolean isAuthenticated() {
        return authenticated;
    }

    public boolean isMobileTutorial() {
        return mobileTutorial;
    }

    public boolean isRegistrationFlow() {
        return registerFlow;
    }

    public boolean hasOnboardingPreferences() {
        return hasOnboardingPreferences;
    }

    public boolean handleLocalIntent(String intent, JSONObject payload) {
        if (!htmlSurfaceReady || intent == null) return false;
        if (!isLocalLandingIntent(intent)) return false;
        if (!authenticated && requiresAuthenticatedLandingAction(intent)) return false;

        String serializedPayload = payload == null ? "null" : payload.toString();
        htmlSurface.post(() -> htmlSurface.evaluateJavascript(
                "window.__FoxiesDeckNativeEntryView&&window.__FoxiesDeckNativeEntryView.handleIntent("
                        + JSONObject.quote(intent) + "," + serializedPayload + ");",
                null
        ));
        if ("openCardGroups".equals(intent)) listener.onNativeDataRequest("groups");
        if ("openMissions".equals(intent)) listener.onNativeDataRequest("missions");
        return true;
    }

    public void handleAndroidBack(BackCallback callback) {
        if (!htmlSurfaceReady) {
            callback.onResult(false);
            return;
        }
        htmlSurface.post(() -> {
            try {
                htmlSurface.evaluateJavascript(
                        "(function(){try{return window.__foxiesDeckHandleAndroidBack ? window.__foxiesDeckHandleAndroidBack() : false;}catch(_){return false;}})()",
                        rawResult -> post(() -> callback.onResult("true".equals(rawResult)))
                );
            } catch (RuntimeException ignored) {
                post(() -> callback.onResult(false));
            }
        });
    }

    public String getLearningLanguage() {
        return learningLanguage;
    }

    public String getSelectedNativeLanguage() {
        return selectedNativeLanguage;
    }

    public String getSelectedLearningLanguage() {
        return selectedLearningLanguage;
    }

    public int getSelectedProfilePicture() {
        return selectedProfilePicture;
    }

    public void applyNativeData(String type, JSONObject data) {
        if (!htmlSurfaceReady || type == null || data == null) return;
        htmlSurface.post(() -> htmlSurface.evaluateJavascript(
                "window.__FoxiesDeckNativeEntryView&&window.__FoxiesDeckNativeEntryView.setData("
                        + JSONObject.quote(type) + "," + data.toString() + ");",
                null
        ));
    }

    private boolean isLocalLandingIntent(String intent) {
        return "openCardCenter".equals(intent)
                || "openCardPodium".equals(intent)
                || "openRandomCards".equals(intent)
                || "openCustomCards".equals(intent)
                || "openCardGroups".equals(intent)
                || "openImageTranslate".equals(intent);
    }

    private boolean requiresAuthenticatedLandingAction(String intent) {
        return "openCardCenter".equals(intent)
                || "openCardPodium".equals(intent)
                || "openRandomCards".equals(intent)
                || "openCustomCards".equals(intent)
                || "openCardGroups".equals(intent)
                || "openImageTranslate".equals(intent);
    }

    public String getContextSnapshot() {
        return htmlContextJson().toString();
    }

    /**
     * Return transient local landing state before the authoritative WebView
     * landing is revealed. The HTML surface owns scroll position and open
     * sheet state, so asking it directly avoids a second state model in Java.
     */
    public void getHandoffState(HandoffStateCallback callback) {
        if (callback == null) return;
        if (!htmlSurfaceReady) {
            post(() -> callback.onState(null));
            return;
        }

        htmlSurface.post(() -> {
            try {
                htmlSurface.evaluateJavascript(
                        "(function(){try{return JSON.stringify(window.__FoxiesDeckNativeEntryView&&window.__FoxiesDeckNativeEntryView.getHandoffState ? window.__FoxiesDeckNativeEntryView.getHandoffState() : null);}catch(_){return 'null';}})()",
                        raw -> {
                            JSONObject state = null;
                            try {
                                Object parsed = new JSONTokener(raw == null ? "null" : raw).nextValue();
                                if (parsed instanceof String) parsed = new JSONTokener((String) parsed).nextValue();
                                if (parsed instanceof JSONObject) state = (JSONObject) parsed;
                            } catch (Exception ignored) {
                                // Handoff state is optional; the landing can
                                // still be revealed without a transient state.
                            }
                            JSONObject finalState = state;
                            post(() -> callback.onState(finalState));
                        }
                );
            } catch (RuntimeException ignored) {
                post(() -> callback.onState(null));
            }
        });
    }

    public void applyOptimisticMutation(JSONObject mutation) {
        if (mutation == null) return;
        String operation = mutation.optString("operation", "");
        if ("add_card".equals(operation)) {
            addOptimisticCard(mutation.optJSONObject("card"));
        } else if ("add_cards".equals(operation)) {
            JSONArray optimisticCards = mutation.optJSONArray("cards");
            if (optimisticCards != null) {
                for (int index = 0; index < optimisticCards.length(); index++) {
                    addOptimisticCard(optimisticCards.optJSONObject(index));
                }
            }
        } else if ("remove_card".equals(operation)) {
            String sourceKey = mutation.optString("sourceKey", "");
            cards.removeIf(card -> sourceKey.equals(card.id) || sourceKey.equals(card.sourceKey));
        }
        recomputeCounts();
        pushHtmlContext();
    }

    private void addOptimisticCard(JSONObject serialized) {
        if (serialized == null) return;
        String id = serialized.optString("id", serialized.optString("sourceKey", ""));
        String sourceKey = serialized.optString("sourceKey", id);
        if (id.isEmpty() || cards.stream().anyMatch(card -> id.equals(card.id) || sourceKey.equals(card.sourceKey))) return;
        cards.add(new CardSummary(
                id,
                sourceKey,
                serialized.optString("term", ""),
                serialized.optString("translation", ""),
                serialized.optString("pronunciation", ""),
                serialized.optString("example", ""),
                serialized.optString("definition", ""),
                serialized.optString("language", learningLanguage),
                serialized.optString("tier", "A1"),
                "active",
                0
        ));
        drawCards.removeIf(card -> id.equals(card.id) || sourceKey.equals(card.sourceKey));
    }

    private void recomputeCounts() {
        activeCount = 0;
        workedCount = 0;
        learnedCount = 0;
        for (CardSummary card : cards) {
            if (!learningLanguage.equals(card.language)) continue;
            if ("learned".equals(card.status)) learnedCount++;
            else {
                activeCount++;
                if (card.correctCount > 0) workedCount++;
            }
        }
    }

    private void readCardSummaries(JSONArray values, ArrayList<CardSummary> target, int limit) {
        if (values == null) return;
        for (int index = 0; index < Math.min(values.length(), limit); index++) {
            JSONObject card = values.optJSONObject(index);
            if (card == null) continue;
            target.add(new CardSummary(
                    card.optString("id", ""),
                    card.optString("sourceKey", card.optString("id", "")),
                    card.optString("term", ""),
                    card.optString("translation", ""),
                    card.optString("pronunciation", ""),
                    card.optString("example", ""),
                    card.optString("definition", ""),
                    card.optString("language", learningLanguage),
                    card.optString("tier", "A1"),
                    card.optString("status", "active"),
                    Math.max(0, card.optInt("correctCount", 0))
            ));
        }
    }

    private JSONObject serializeCard(CardSummary card) {
        JSONObject serialized = new JSONObject();
        try {
            serialized.put("id", card.id);
            serialized.put("sourceKey", card.sourceKey);
            serialized.put("term", card.term);
            serialized.put("translation", card.translation);
            serialized.put("pronunciation", card.pronunciation);
            serialized.put("example", card.example);
            serialized.put("definition", card.definition);
            serialized.put("language", card.language);
            serialized.put("tier", card.tier);
            serialized.put("status", card.status);
            serialized.put("correctCount", card.correctCount);
        } catch (Exception ignored) {
            // The summary contains only primitive values.
        }
        return serialized;
    }

    public void setOnboardingStep(int step) {
        onboardingStep = Math.max(0, Math.min(2, step));
    }

    public void showInitialScreen(String state) {
        if ("landing".equals(state)) {
            showLanding();
        } else if ("onboarding".equals(state)) {
            onboardingStep = 0;
            showOnboarding();
        } else if ("auth".equals(state)) {
            emailRegister = registerFlow;
            emailMode = false;
            showAuth();
        } else {
            showIntro();
        }
    }

    public void setRegistrationFlow(boolean registration) {
        registerFlow = registration;
        emailRegister = registration;
        emailMode = false;
        renderHtmlState();
    }

    public void setRegistrationMode(boolean registration) {
        registerFlow = registration;
        emailRegister = registration;
        // The local HTML surface owns the immediate email-form transition.
        // Rendering here would overwrite it with the chooser.
    }

    public void setEmailMode(boolean email) {
        emailMode = email;
    }

    public void setOnboardingPreferences(String nativeLanguage, String learningLanguage, int profilePictureIndex) {
        hasOnboardingPreferences = true;
        selectedNativeLanguage = normalizeLanguage(nativeLanguage);
        selectedLearningLanguage = normalizeLanguage(learningLanguage);
        if (selectedLearningLanguage.equals(selectedNativeLanguage)) {
            selectedLearningLanguage = defaultLearningLanguage(selectedNativeLanguage);
        }
        hasSelectedLearningLanguage = true;
        selectedProfilePicture = Math.max(0, Math.min(18, profilePictureIndex));
        uiLocale = normalizeLocale(selectedNativeLanguage);
    }

    public void showIntro() {
        showIntro(false);
    }

    public void showIntro(boolean backward) {
        transitionMode = "gateway";
        transitionDirection = backward ? "backward" : "forward";
        if (useHtmlSurface()) {
            clearSurface(BACKGROUND);
            pendingHtmlState = "intro";
            listener.onNativeEvent("native_intro_viewed");
            renderHtmlState();
            return;
        }
        clearSurface(BACKGROUND);
        listener.onNativeEvent("native_intro_viewed");

        LinearLayout root = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(24), dp(18), dp(24), dp(10));
        addView(root, matchParent());

        FrameLayout cardStage = new FrameLayout(getContext());
        cardStage.setClipChildren(false);
        cardStage.setMinimumHeight(dp(248));
        root.addView(cardStage, new LinearLayout.LayoutParams(-1, 0, 1f));
        introCardStage = cardStage;
        introFocusIndex = (int) (System.currentTimeMillis() % introTierOrder.length);
        renderIntroCards();
        postDelayed(introRotationRunnable, 2_600L);

        TextView title = text(copy.get(uiLocale, "auth.intro.title"), 30, Color.rgb(0, 0, 0), true);
        if (superWaterTypeface != null && canUseSuperWater(uiLocale)) title.setTypeface(superWaterTypeface);
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(3);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(-1, -2);
        titleParams.bottomMargin = dp(18);
        root.addView(title, titleParams);

        TextView start = action(copy.get(uiLocale, "auth.intro.start"), Color.WHITE, CARD_A1, CARD_A1, 56);
        start.setOnClickListener(view -> {
            listener.onNativeEvent("native_tutorial_started");
            listener.onIntroStart();
        });
        LinearLayout.LayoutParams startParams = fullButton(0);
        startParams.width = buttonWidth();
        root.addView(depthButton(start, darken(CARD_A1)), startParams);

        FrameLayout eyeStage = new FrameLayout(getContext());
        eyeStage.setClipChildren(false);
        View orangeCircle = new View(getContext());
        orangeCircle.setBackground(round(ORANGE, 600));
        FrameLayout.LayoutParams circleParams = new FrameLayout.LayoutParams(dp(1200), dp(1200), Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        circleParams.topMargin = dp(30);
        eyeStage.addView(orangeCircle, circleParams);
        BlinkingEyesView eyes = new BlinkingEyesView(getContext());
        FrameLayout.LayoutParams eyesParams = new FrameLayout.LayoutParams(dp(312), dp(195), Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        eyesParams.topMargin = dp(30);
        eyeStage.addView(eyes, eyesParams);
        root.addView(eyeStage, new LinearLayout.LayoutParams(-1, dp(244)));

    }

    public void showOnboarding() {
        showOnboarding(false, false);
    }

    public void showOnboarding(boolean useMascotTransition) {
        showOnboarding(useMascotTransition, false);
    }

    public void showOnboarding(boolean useMascotTransition, boolean backward) {
        transitionMode = useMascotTransition ? "mascot" : "gateway";
        transitionDirection = backward ? "backward" : "forward";
        if (useHtmlSurface()) {
            clearSurface(ORANGE);
            pendingHtmlState = "onboarding";
            listener.onNativeEvent("native_onboarding_viewed");
            renderHtmlState();
            return;
        }
        clearSurface(ORANGE);
        listener.onNativeEvent("native_onboarding_viewed");

        LinearLayout root = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(20), dp(12), dp(20), dp(8));
        addView(root, matchParent());

        FrameLayout visual = new FrameLayout(getContext());
        BlinkingEyesView eyes = new BlinkingEyesView(getContext());
        visual.addView(eyes, new FrameLayout.LayoutParams(-1, dp(205), Gravity.CENTER));
        LinearLayout.LayoutParams visualParams = new LinearLayout.LayoutParams(-1, dp(205));
        visualParams.topMargin = dp(4);
        root.addView(visual, visualParams);

        LinearLayout panel = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        panel.setPadding(dp(8), 0, dp(8), 0);
        root.addView(panel, new LinearLayout.LayoutParams(-1, 0, 1f));

        TextView back = text("‹", 42, Color.WHITE, false);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription(copy.get(uiLocale, "common.back"));
        back.setOnClickListener(view -> {
            if (onboardingStep == 0) listener.onBackRequested();
            else { onboardingStep -= 1; showOnboarding(false, true); }
        });
        FrameLayout.LayoutParams backParams = new FrameLayout.LayoutParams(dp(52), dp(52), Gravity.TOP | Gravity.START);
        backParams.setMargins(dp(4), dp(6), 0, 0);
        visual.addView(back, backParams);

        String titleKey = onboardingStep == 0
                ? "auth.onboarding.nativeLanguageTitle"
                : onboardingStep == 1
                ? "auth.onboarding.learningLanguageTitle"
                : "profilePicture.title";
        TextView title = text(copy.get(uiLocale, titleKey), 28, Color.WHITE, true);
        title.setTypeface(Typeface.create("serif", Typeface.BOLD));
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(3);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(-1, -2);
        titleParams.bottomMargin = dp(8);
        panel.addView(title, titleParams);

        if (onboardingStep < 2) addLanguageChoices(panel);
        else addProfileChoices(panel);

        TextView continueButton = action(copy.get(uiLocale, onboardingStep < 2
                        ? "auth.onboarding.selectLanguage"
                        : "auth.onboarding.continue"), Color.WHITE,
                onboardingStep == 0 ? GREEN : onboardingStep == 1 ? BLUE : RED,
                Color.TRANSPARENT, 56);
        continueButton.setOnClickListener(view -> {
            if (onboardingStep < 2) {
                if (onboardingStep == 0) {
                    uiLocale = selectedNativeLanguage;
                    if (!hasSelectedLearningLanguage || selectedLearningLanguage.equals(selectedNativeLanguage)) {
                        selectedLearningLanguage = defaultLearningLanguage(uiLocale);
                    }
                }
                onboardingStep += 1;
                showOnboarding();
            } else {
                listener.onNativeEvent("native_onboarding_completed");
                listener.onOnboardingComplete(uiLocale, selectedLearningLanguage, selectedProfilePicture);
            }
        });
        LinearLayout.LayoutParams buttonParams = fullButton(6);
        buttonParams.width = buttonWidth();
        panel.addView(depthButton(
                continueButton,
                darken(onboardingStep == 0 ? GREEN : onboardingStep == 1 ? BLUE : RED)
        ), buttonParams);
    }

    public void showAuth() {
        showAuth(false);
    }

    public void showAuth(boolean backward) {
        transitionMode = "gateway";
        transitionDirection = backward ? "backward" : "forward";
        if (useHtmlSurface()) {
            clearSurface(ORANGE);
            pendingHtmlState = "auth";
            listener.onNativeEvent(emailMode
                    ? (emailRegister ? "native_register_viewed" : "native_login_viewed")
                    : "native_auth_viewed");
            renderHtmlState();
            return;
        }
        clearSurface(ORANGE);
        listener.onNativeEvent(emailMode
                ? (emailRegister ? "native_register_viewed" : "native_login_viewed")
                : "native_auth_viewed");
        if (emailMode) showEmailAuth();
        else showAuthChooser();
    }

    private void showAuthChooser() {
        FrameLayout root = new FrameLayout(getContext());
        addView(root, matchParent());

        LinearLayout content = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(24), dp(16), dp(24), dp(16));
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout.LayoutParams contentParams = new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER);
        root.addView(content, contentParams);

        ImageView logo = image(R.drawable.native_splash, ImageView.ScaleType.CENTER_INSIDE);
        content.addView(logo, new LinearLayout.LayoutParams(-1, dp(50)));

        String welcome = copy.format(uiLocale, "auth.mobile.welcomeDescription", "language", languageName(learningLanguage));
        TextView description = text(welcome, 23, Color.WHITE, true);
        description.setGravity(Gravity.CENTER);
        description.setMaxLines(3);
        LinearLayout.LayoutParams descriptionParams = new LinearLayout.LayoutParams(-1, -2);
        descriptionParams.topMargin = dp(22);
        content.addView(description, descriptionParams);

        TextView google = action("G  " + (emailRegister ? copy.get(uiLocale, "auth.google.signUp") : copy.get(uiLocale, "auth.google.signIn")),
                TEXT, Color.WHITE, Color.TRANSPARENT, 56);
        google.setOnClickListener(view -> listener.onGoogleAuth(emailRegister, buildNextPath()));
        LinearLayout.LayoutParams googleParams = fullButton(28);
        content.addView(google, googleParams);

        TextView emailButton = action("✉  " + copy.get(uiLocale, "auth.mobile.useEmailInstead"), Color.WHITE,
                GREEN, Color.TRANSPARENT, 56);
        emailButton.setOnClickListener(view -> {
            emailMode = true;
            showAuth();
        });
        content.addView(depthButton(emailButton, darken(GREEN)), fullButton(16));

        TextView consent = text(copy.get(uiLocale, "register.consentPrefix")
                + copy.get(uiLocale, "register.consentTerms")
                + copy.get(uiLocale, "register.consentAnd")
                + copy.get(uiLocale, "register.consentPrivacy")
                + copy.get(uiLocale, "register.consentSuffix"), 13, Color.WHITE, true);
        consent.setGravity(Gravity.CENTER);
        consent.setPadding(dp(2), dp(16), dp(2), 0);
        content.addView(consent, new LinearLayout.LayoutParams(-1, -2));
    }

    private void showEmailAuth() {
        FrameLayout root = new FrameLayout(getContext());
        addView(root, matchParent());

        BlinkingEyesView eyes = new BlinkingEyesView(getContext());
        root.addView(eyes, new FrameLayout.LayoutParams(-1, dp(205), Gravity.TOP | Gravity.CENTER_HORIZONTAL));

        TextView back = text("‹", 42, Color.WHITE, false);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription(copy.get(uiLocale, "common.back"));
        back.setOnClickListener(view -> {
            emailMode = false;
            showAuth();
        });
        FrameLayout.LayoutParams backParams = new FrameLayout.LayoutParams(dp(52), dp(52), Gravity.TOP | Gravity.START);
        backParams.setMargins(dp(4), dp(6), 0, 0);
        root.addView(back, backParams);

        ScrollView scroll = new ScrollView(getContext());
        scroll.setFillViewport(true);
        FrameLayout.LayoutParams scrollParams = new FrameLayout.LayoutParams(-1, -1);
        scrollParams.topMargin = dp(205);
        root.addView(scroll, scrollParams);

        LinearLayout form = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        form.setPadding(dp(24), dp(12), dp(24), dp(24));
        scroll.addView(form, new ScrollView.LayoutParams(-1, -2));

        TextView heading = text(copy.get(uiLocale, emailRegister ? "auth.register.title" : "auth.login.title"), 25, Color.WHITE, true);
        heading.setTypeface(Typeface.create("serif", Typeface.BOLD));
        heading.setGravity(Gravity.START);
        form.addView(heading, new LinearLayout.LayoutParams(-1, dp(44)));

        final EditText name = emailRegister
                ? labeledField(form, copy.get(uiLocale, "common.displayName"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS)
                : null;
        EditText email = labeledField(form, copy.get(uiLocale, "common.email"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        EditText password = labeledField(form, copy.get(uiLocale, "common.password"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);

        CheckBox consent = null;
        if (emailRegister) {
            consent = new CheckBox(getContext());
            consent.setText(copy.get(uiLocale, "register.consentPrefix")
                    + copy.get(uiLocale, "register.consentTerms")
                    + copy.get(uiLocale, "register.consentAnd")
                    + copy.get(uiLocale, "register.consentPrivacy")
                    + copy.get(uiLocale, "register.consentSuffix"));
            consent.setTextColor(Color.WHITE);
            consent.setTextSize(13);
            consent.setPadding(0, dp(4), 0, dp(4));
            form.addView(consent, new LinearLayout.LayoutParams(-1, -2));
        }

        TextView submit = action(copy.get(uiLocale, emailRegister ? "auth.register.title" : "auth.login.title"),
                Color.WHITE, Color.TRANSPARENT, Color.TRANSPARENT, 56);
        final CheckBox consentField = consent;
        submit.setOnClickListener(view -> listener.onEmailAuth(
                emailRegister,
                name == null ? "" : name.getText().toString().trim(),
                email.getText().toString().trim(),
                password.getText().toString(),
                buildNextPath(),
                consentField == null || consentField.isChecked()
        ));
        form.addView(submit, fullButton(10));

        if (!emailRegister) {
            TextView forgot = text(copy.get(uiLocale, "auth.login.forgotPassword"), 13, Color.WHITE, true);
            forgot.setGravity(Gravity.CENTER);
            forgot.setPadding(8, dp(6), 8, dp(8));
            forgot.setOnClickListener(view -> listener.onForgotPassword());
            form.addView(forgot, new LinearLayout.LayoutParams(-1, dp(38)));
        }

        TextView toggle = text(copy.get(uiLocale, emailRegister ? "auth.register.hasAccount" : "auth.login.noAccount"), 14, Color.WHITE, true);
        toggle.setGravity(Gravity.CENTER);
        toggle.setPadding(8, dp(12), 8, dp(12));
        toggle.setOnClickListener(view -> {
            emailRegister = !emailRegister;
            listener.onAuthModeChanged(emailRegister);
            showAuth();
        });
        form.addView(toggle, new LinearLayout.LayoutParams(-1, dp(52)));
    }

    private EditText labeledField(LinearLayout parent, String label, int inputType) {
        TextView labelView = text(label, 14, Color.WHITE, true);
        labelView.setGravity(Gravity.START | Gravity.BOTTOM);
        LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(-1, dp(24));
        labelParams.topMargin = dp(8);
        parent.addView(labelView, labelParams);
        EditText input = field("", inputType);
        parent.addView(input, new LinearLayout.LayoutParams(-1, dp(43)));
        return input;
    }

    public void showAuthError(String message) {
        if (message == null || message.trim().isEmpty()) return;
        if (useHtmlSurface()) {
            if (htmlSurfaceReady) {
                htmlSurface.evaluateJavascript("window.__FoxiesDeckNativeEntryView&&window.__FoxiesDeckNativeEntryView.error(" + JSONObject.quote(message) + ");", null);
            }
            return;
        }
        TextView error = text(message, 13, Color.WHITE, true);
        error.setGravity(Gravity.CENTER);
        error.setBackground(round(Color.rgb(200, 37, 45), 10));
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(-1, -2, Gravity.TOP);
        params.setMargins(dp(16), dp(12), dp(16), 0);
        addView(error, params);
        error.postDelayed(() -> removeView(error), 4_000L);
    }

    public void showLanding() {
        transitionMode = "gateway";
        if (useHtmlSurface()) {
            clearSurface(Color.rgb(18, 22, 30));
            pendingHtmlState = "landing";
            listener.onNativeEvent("native_landing_viewed");
            renderHtmlState();
            return;
        }
        clearSurface(Color.rgb(18, 22, 30));
        listener.onNativeEvent("native_landing_viewed");

        LinearLayout root = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(14), dp(12), dp(14), dp(12));
        addView(root, matchParent());

        LinearLayout top = horizontal(0, 0, Gravity.CENTER_VERTICAL);
        TextView leaderboard = action(copy.get(uiLocale, "leaderboard.open"), Color.WHITE, Color.TRANSPARENT,
                Color.argb(40, 255, 255, 255), 44);
        leaderboard.setOnClickListener(view -> listener.onNativeIntent("openLeaderboard", null));
        top.addView(leaderboard, new LinearLayout.LayoutParams(0, dp(44), 1f));
        TextView identity = text(displayName.isEmpty() ? "FoxiesDeck" : displayName, 14, Color.WHITE, true);
        identity.setGravity(Gravity.CENTER);
        top.addView(identity, new LinearLayout.LayoutParams(0, dp(44), 1f));
        TextView pointsView = text(String.valueOf(points), 16, Color.rgb(251, 191, 36), true);
        pointsView.setGravity(Gravity.CENTER);
        top.addView(pointsView, new LinearLayout.LayoutParams(0, dp(44), 1f));
        root.addView(top, new LinearLayout.LayoutParams(-1, dp(44)));

        TextView rank = text(copy.get(uiLocale, "home.mobile.rankLabel"), 16, Color.WHITE, true);
        rank.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams rankParams = new LinearLayout.LayoutParams(-1, dp(38));
        rankParams.topMargin = dp(12);
        root.addView(rank, rankParams);

        TextView cardTitle = text(copy.get(uiLocale, "home.mobile.myCards").replace("\\n", " "), 16, Color.WHITE, true);
        cardTitle.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(cardTitle, new LinearLayout.LayoutParams(-1, dp(36)));

        ScrollView cardScroll = new ScrollView(getContext());
        cardScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout cardRow = horizontal(0, 0, Gravity.CENTER_VERTICAL);
        cardRow.setPadding(dp(2), dp(4), dp(2), dp(4));
        if (cards.isEmpty()) {
            TextView empty = text(copy.get(uiLocale, "home.mobile.noActiveCardsTitle"), 15, Color.LTGRAY, false);
            empty.setGravity(Gravity.CENTER);
            cardRow.addView(empty, new LinearLayout.LayoutParams(dp(260), dp(128)));
        } else {
            for (CardSummary card : cards) addLandingCard(cardRow, card);
        }
        cardScroll.addView(cardRow, new ScrollView.LayoutParams(-2, dp(198)));
        root.addView(cardScroll, new LinearLayout.LayoutParams(-1, dp(204)));

        TextView start = action(copy.get(uiLocale, "home.mobile.startLearning"), Color.WHITE, GREEN, Color.TRANSPARENT, 52);
        start.setOnClickListener(view -> listener.onNativeIntent("openLearn", null));
        root.addView(start, fullButton(10));
        TextView review = action(copy.get(uiLocale, "home.mobile.repeatLearned"), Color.WHITE, PURPLE, Color.TRANSPARENT, 52);
        review.setOnClickListener(view -> listener.onNativeIntent("openLearnedReview", null));
        root.addView(review, fullButton(8));

        TextView actionsTitle = text(copy.get(uiLocale, "home.mobile.addCard"), 15, Color.WHITE, true);
        actionsTitle.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(actionsTitle, new LinearLayout.LayoutParams(-1, dp(34)));
        LinearLayout actions = horizontal(0, 0, Gravity.CENTER);
        addSmallAction(actions, copy.get(uiLocale, "home.mobile.drawCards"), "openRandomCards", BLUE);
        addSmallAction(actions, copy.get(uiLocale, "home.mobile.addCard"), "openCustomCards", ORANGE);
        addSmallAction(actions, copy.get(uiLocale, "quiz.deckAdd.title"), "openCardGroups", PURPLE);
        root.addView(actions, new LinearLayout.LayoutParams(-1, dp(66)));
    }

    private void addLanguageChoices(LinearLayout panel) {
        GridLayout grid = new GridLayout(getContext());
        grid.setColumnCount(2);
        String[] codes = onboardingStep == 0 ? nativeLanguageOrder() : learningLanguageOrder();
        for (String code : codes) {
            if (onboardingStep == 1 && code.equals(selectedNativeLanguage)) continue;
            boolean nativeStep = onboardingStep == 0;
            boolean selected = (nativeStep ? selectedNativeLanguage : selectedLearningLanguage).equals(code);
            LinearLayout item = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
            item.setPadding(dp(4), dp(3), dp(4), dp(3));
            item.setBackgroundColor(Color.TRANSPARENT);
            FrameLayout flagStage = new FrameLayout(getContext());
            if (selected) {
                ImageView outline = image(flagResource(code), ImageView.ScaleType.CENTER_INSIDE);
                outline.setColorFilter(new android.graphics.PorterDuffColorFilter(Color.WHITE, android.graphics.PorterDuff.Mode.SRC_IN));
                FrameLayout.LayoutParams outlineParams = new FrameLayout.LayoutParams(dp(84), dp(84), Gravity.CENTER);
                flagStage.addView(outline, outlineParams);
            }
            ImageView flag = image(flagResource(code), ImageView.ScaleType.CENTER_INSIDE);
            flagStage.addView(flag, new FrameLayout.LayoutParams(dp(72), dp(72), Gravity.CENTER));
            item.addView(flagStage, new LinearLayout.LayoutParams(dp(84), dp(84)));
            TextView label = text(languageName(code), selected ? 15 : 14, Color.WHITE, selected);
            label.setGravity(Gravity.CENTER);
            item.addView(label, new LinearLayout.LayoutParams(-1, dp(24)));
            item.setScaleX(selected ? 1.03f : 1f);
            item.setScaleY(selected ? 1.03f : 1f);
            item.setOnClickListener(view -> {
                if (nativeStep) {
                    selectedNativeLanguage = code;
                    if (!hasSelectedLearningLanguage || selectedLearningLanguage.equals(code)) {
                        selectedLearningLanguage = defaultLearningLanguage(code);
                    }
                } else if (!code.equals(selectedNativeLanguage)) {
                    selectedLearningLanguage = code;
                    hasSelectedLearningLanguage = true;
                }
                showOnboarding();
            });
            GridLayout.LayoutParams params = new GridLayout.LayoutParams();
            params.width = 0;
            params.height = dp(108);
            params.columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f);
            params.setMargins(dp(3), dp(2), dp(3), dp(2));
            grid.addView(item, params);
        }
        ScrollView scroll = new ScrollView(getContext());
        scroll.setFillViewport(false);
        scroll.addView(grid, new ScrollView.LayoutParams(-1, -2));
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));
    }

    private void addProfileChoices(LinearLayout panel) {
        GridLayout grid = new GridLayout(getContext());
        grid.setColumnCount(3);
        String[] names = {
                "cat", "dog", "rabbit", "bear", "panda", "lion", "elephant", "penguin", "koala",
                "monkey", "giraffe", "zebra", "cow", "pig", "frog", "chick", "sheep", "raccoon", "hippopotamus"
        };
        for (int index = 0; index < 19; index++) {
            final int pictureIndex = index;
            FrameLayout avatarStage = new FrameLayout(getContext());
            ImageView avatar = image(profileResource(index), ImageView.ScaleType.CENTER_CROP);
            avatar.setBackground(round(Color.WHITE, 42));
            avatar.setPadding(dp(3), dp(3), dp(3), dp(3));
            avatarStage.addView(avatar, new FrameLayout.LayoutParams(-1, -1));
            if (index == selectedProfilePicture) {
                TextView check = text("✓", 22, Color.WHITE, true);
                check.setGravity(Gravity.CENTER);
                check.setBackground(round(Color.argb(90, 0, 0, 0), 42));
                avatarStage.addView(check, new FrameLayout.LayoutParams(-1, -1));
            }
            avatar.setOnClickListener(view -> {
                selectedProfilePicture = pictureIndex;
                showOnboarding();
            });
            avatarStage.setOnClickListener(view -> {
                selectedProfilePicture = pictureIndex;
                showOnboarding();
            });
            GridLayout.LayoutParams params = new GridLayout.LayoutParams();
            params.width = dp(78);
            params.height = dp(104);
            params.setMargins(dp(5), dp(5), dp(5), dp(5));
            LinearLayout item = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
            item.addView(avatarStage, new LinearLayout.LayoutParams(dp(78), dp(78)));
            TextView name = text(copy.get(uiLocale, "profilePicture.name." + names[index]), 12,
                    Color.WHITE, index == selectedProfilePicture);
            name.setGravity(Gravity.CENTER);
            name.setSingleLine(true);
            item.addView(name, new LinearLayout.LayoutParams(-1, dp(22)));
            grid.addView(item, params);
        }
        ScrollView scroll = new ScrollView(getContext());
        scroll.addView(grid, new ScrollView.LayoutParams(-1, -2));
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));
    }

    private void renderIntroCards() {
        if (introCardStage == null) return;
        introCardStage.removeAllViews();
        for (int index = 0; index < introTierOrder.length; index++) {
            String tier = introTierOrder[index];
            boolean focused = index == introFocusIndex;
            int sideIndex = index < introFocusIndex ? index : index - 1;
            addIntroCard(introCardStage, tier, focused, sideIndex);
        }
    }

    private void addIntroCard(FrameLayout stage, String tier, boolean focused, int sideIndex) {
        int color = "A2".equals(tier) ? CARD_A2 : "B1".equals(tier) ? CARD_B1 : CARD_A1;
        IntroCardView card = new IntroCardView(
                getContext(),
                introTerm(tier),
                introTranslation(tier),
                introPronunciation(tier),
                introExample(tier),
                tier,
                color
        );
        card.setRotation(focused ? 0f : sideIndex == 0 ? -9f : 9f);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(dp(160), dp(228), Gravity.CENTER);
        int offset = focused ? 0 : sideIndex == 0 ? -55 : 55;
        params.leftMargin = dp(offset);
        params.topMargin = dp(focused ? -20 : 4);
        card.setScaleX(focused ? 1.04f : 0.82f);
        card.setScaleY(focused ? 1.04f : 0.82f);
        card.setZ(focused ? 3 : sideIndex == 1 ? 2 : 1);
        card.setOnClickListener(view -> {
            for (int index = 0; index < introTierOrder.length; index++) {
                if (introTierOrder[index].equals(tier)) {
                    introFocusIndex = index;
                    renderIntroCards();
                    break;
                }
            }
        });
        stage.addView(card, params);
    }

    private String introTerm(String tier) {
        if ("en".equalsIgnoreCase(uiLocale)) {
            if ("A1".equals(tier)) return "ev";
            if ("A2".equals(tier)) return "se\u00e7mek";
            return "ba\u015farmak";
        }
        if ("A1".equals(tier)) return "house";
        if ("A2".equals(tier)) return "choose";
        return "achieve";
    }

    private String introTranslation(String tier) {
        if ("en".equalsIgnoreCase(uiLocale)) {
            if ("A1".equals(tier)) return "house";
            if ("A2".equals(tier)) return "choose";
            return "achieve";
        }
        if ("tr".equalsIgnoreCase(uiLocale)) {
            if ("A1".equals(tier)) return "ev";
            if ("A2".equals(tier)) return "se\u00e7mek";
            return "ba\u015farmak";
        }
        return "";
    }

    private String introPronunciation(String tier) {
        if (tier != null) {
            if ("en".equalsIgnoreCase(uiLocale)) {
                if ("A1".equals(tier)) return "ev";
                if ("A2".equals(tier)) return "se\u00e7-mek";
                return "ba-\u015far-mak";
            }
            if ("A1".equals(tier)) return "house";
            if ("A2".equals(tier)) return "choose";
            return "achieve";
        }
        if ("en".equalsIgnoreCase(uiLocale)) {
            if ("A1".equals(tier)) return "ev";
            if ("A2".equals(tier)) return "seç-mek";
            return "ba-şar-mak";
        }
        if ("A1".equals(tier)) return "house";
        if ("A2".equals(tier)) return "choose";
        return "achieve";
    }

    private String introExample(String tier) {
        if (tier != null) {
            if ("en".equalsIgnoreCase(uiLocale)) {
                if ("A1".equals(tier)) return "Bu ev, park\u0131n hemen yan\u0131nda.";
                if ("A2".equals(tier)) return "\u0130stedi\u011fin kitab\u0131 se\u00e7ebilirsin.";
                return "Uzun s\u00fcre \u00e7al\u0131\u015ft\u0131 ve sonunda ba\u015fard\u0131.";
            }
            if ("A1".equals(tier)) return "Their house is near the park.";
            if ("A2".equals(tier)) return "You can choose any seat.";
            return "She worked hard to achieve her goals.";
        }
        if ("en".equalsIgnoreCase(uiLocale)) {
            if ("A1".equals(tier)) return "Bu ev, parkın hemen yanında.";
            if ("A2".equals(tier)) return "İstediğin kitabı seçebilirsin.";
            return "Uzun süre çalıştı ve sonunda başardı.";
        }
        if ("A1".equals(tier)) return "Their house is near the park.";
        if ("A2".equals(tier)) return "You can choose any seat.";
        return "She worked hard to achieve her goals.";
    }

    private void addLandingCard(LinearLayout row, CardSummary card) {
        int color = tierColor(card.tier);
        IntroCardView view = new IntroCardView(getContext(), card.term, card.translation, "", "", card.tier, color);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(dp(128), dp(182));
        params.setMargins(dp(4), 0, dp(4), 0);
        view.setContentDescription(card.term);
        view.setOnClickListener(clicked -> {
            try {
                JSONObject payload = new JSONObject();
                payload.put("cardId", card.id);
                payload.put("status", card.status);
                listener.onNativeIntent("openCardPodium", payload);
            } catch (Exception ignored) {
                listener.onNativeIntent("openCardCenter", null);
            }
        });
        row.addView(view, params);
    }

    private void addSmallAction(LinearLayout row, String label, String intent, int color) {
        TextView action = action(label, Color.WHITE, color, Color.TRANSPARENT, 54);
        action.setTextSize(12);
        action.setGravity(Gravity.CENTER);
        action.setOnClickListener(view -> listener.onNativeIntent(intent, null));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(58), 1f);
        params.setMargins(dp(3), 0, dp(3), 0);
        row.addView(action, params);
    }

    private String[] nativeLanguageOrder() {
        String[] base = {"en", "de", "fr", "es", "it", "pt", "nl", "pl", "tr", "ru", "ar", "ja", "ko", "zh-CN"};
        ArrayList<String> ordered = new ArrayList<>();
        ordered.add(selectedNativeLanguage);
        for (String code : base) if (!code.equals(selectedNativeLanguage)) ordered.add(code);
        int turkishIndex = ordered.indexOf("tr");
        if (turkishIndex >= 0) {
            ordered.remove(turkishIndex);
            int insertAt = Math.min(2, ordered.size());
            ordered.add(insertAt, "tr");
        }
        return ordered.toArray(new String[0]);
    }

    private String[] learningLanguageOrder() {
        String[] prioritized = {"en", "ru", "es", "zh-CN", "ko", "ja", "ar"};
        String[] base = {"en", "de", "fr", "es", "it", "pt", "nl", "pl", "tr", "ru", "ar", "ja", "ko", "zh-CN"};
        ArrayList<String> ordered = new ArrayList<>();
        for (String code : prioritized) if (!code.equals(selectedNativeLanguage)) ordered.add(code);
        for (String code : base) if (!code.equals(selectedNativeLanguage) && !ordered.contains(code)) ordered.add(code);
        return ordered.toArray(new String[0]);
    }

    private void clearSurface(int color) {
        removeCallbacks(introRotationRunnable);
        introCardStage = null;
        removeAllViews();
        setBackgroundColor(color);
        if (useHtmlSurface()) {
            addView(htmlSurface, new FrameLayout.LayoutParams(-1, -1));
        }
    }

    private TextView action(String label, int textColor, int fillColor, int strokeColor, int height) {
        TextView view = text(label, 16, textColor, true);
        view.setGravity(Gravity.CENTER);
        view.setMinHeight(dp(height));
        view.setPadding(dp(10), dp(6), dp(10), dp(6));
        view.setBackground(round(fillColor, 14, strokeColor));
        view.setClickable(true);
        return view;
    }

    private FrameLayout depthButton(TextView front, int depthColor) {
        FrameLayout wrapper = new FrameLayout(getContext());
        wrapper.setClipChildren(false);
        View depth = new View(getContext());
        depth.setBackground(round(depthColor, 14));
        FrameLayout.LayoutParams depthParams = new FrameLayout.LayoutParams(-1, dp(56));
        depthParams.topMargin = dp(6);
        wrapper.addView(depth, depthParams);
        wrapper.addView(front, new FrameLayout.LayoutParams(-1, dp(56)));
        return wrapper;
    }

    private int buttonWidth() {
        return Math.round(getResources().getDisplayMetrics().widthPixels * 0.82f);
    }

    private int darken(int color) {
        return Color.rgb(
                Math.max(0, Math.round(Color.red(color) * 0.72f)),
                Math.max(0, Math.round(Color.green(color) * 0.72f)),
                Math.max(0, Math.round(Color.blue(color) * 0.72f))
        );
    }

    private EditText field(String hint, int inputType) {
        EditText field = new EditText(getContext());
        field.setHint(hint);
        field.setHintTextColor(Color.rgb(140, 140, 140));
        field.setTextColor(Color.WHITE);
        field.setTextSize(16);
        field.setSingleLine(true);
        field.setInputType(inputType);
        field.setPadding(dp(14), 0, dp(14), 0);
        field.setBackground(round(Color.rgb(111, 52, 20), 8, Color.TRANSPARENT));
        return field;
    }

    private LinearLayout vertical(int left, int top, int gravity) {
        LinearLayout layout = new LinearLayout(getContext());
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(gravity);
        return layout;
    }

    private LinearLayout horizontal(int left, int top, int gravity) {
        LinearLayout layout = new LinearLayout(getContext());
        layout.setOrientation(LinearLayout.HORIZONTAL);
        layout.setGravity(gravity);
        return layout;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(getContext());
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setTypeface(Typeface.create("sans", bold ? Typeface.BOLD : Typeface.NORMAL));
        view.setIncludeFontPadding(false);
        return view;
    }

    private ImageView image(int resource, ImageView.ScaleType scaleType) {
        ImageView view = new ImageView(getContext());
        view.setImageResource(resource);
        view.setScaleType(scaleType);
        return view;
    }

    private int profileResource(int index) {
        switch (index + 1) {
            case 1: return R.drawable.native_profile_1;
            case 2: return R.drawable.native_profile_2;
            case 3: return R.drawable.native_profile_3;
            case 4: return R.drawable.native_profile_4;
            case 5: return R.drawable.native_profile_5;
            case 6: return R.drawable.native_profile_6;
            case 7: return R.drawable.native_profile_7;
            case 8: return R.drawable.native_profile_8;
            case 9: return R.drawable.native_profile_9;
            case 10: return R.drawable.native_profile_10;
            case 11: return R.drawable.native_profile_11;
            case 12: return R.drawable.native_profile_12;
            case 13: return R.drawable.native_profile_13;
            case 14: return R.drawable.native_profile_14;
            case 15: return R.drawable.native_profile_15;
            case 16: return R.drawable.native_profile_16;
            case 17: return R.drawable.native_profile_17;
            case 18: return R.drawable.native_profile_18;
            default: return R.drawable.native_profile_19;
        }
    }

    private int flagResource(String code) {
        if ("ar".equals(code)) return R.drawable.native_flag_ar;
        if ("de".equals(code)) return R.drawable.native_flag_de;
        if ("en".equals(code)) return R.drawable.native_flag_en;
        if ("es".equals(code)) return R.drawable.native_flag_es;
        if ("fr".equals(code)) return R.drawable.native_flag_fr;
        if ("it".equals(code)) return R.drawable.native_flag_it;
        if ("ja".equals(code)) return R.drawable.native_flag_ja;
        if ("ko".equals(code)) return R.drawable.native_flag_ko;
        if ("nl".equals(code)) return R.drawable.native_flag_nl;
        if ("pl".equals(code)) return R.drawable.native_flag_pl;
        if ("pt".equals(code)) return R.drawable.native_flag_pt;
        if ("ru".equals(code)) return R.drawable.native_flag_ru;
        if ("tr".equals(code)) return R.drawable.native_flag_tr;
        return R.drawable.native_flag_zh_cn;
    }

    private LinearLayout.LayoutParams fullButton(int topMargin) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, dp(56));
        params.topMargin = dp(topMargin);
        return params;
    }

    private LinearLayout.LayoutParams fieldParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, dp(52));
        params.topMargin = dp(8);
        return params;
    }

    private FrameLayout.LayoutParams matchParent() {
        return new FrameLayout.LayoutParams(-1, -1);
    }

    private GradientDrawable round(int color, int radius) {
        return round(color, radius, Color.TRANSPARENT);
    }

    private GradientDrawable round(int color, int radius, int strokeColor) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        if (strokeColor != Color.TRANSPARENT) drawable.setStroke(dp(1), strokeColor);
        return drawable;
    }

    private int tierColor(String tier) {
        if ("A2".equals(tier)) return Color.rgb(55, 180, 197);
        if ("B1".equals(tier)) return PURPLE;
        if ("B2".equals(tier)) return Color.rgb(209, 137, 13);
        if ("C1".equals(tier)) return Color.rgb(209, 67, 75);
        return BLUE;
    }

    private String buildNextPath() {
        // Existing users must return to the native landing surface after
        // authentication. Only the registration flow needs the web tutorial
        // handoff with onboarding parameters.
        if (!emailRegister) {
            return "/native-launch";
        }
        String path = "/?mobileTutorial=1";
        if (!hasOnboardingPreferences || selectedLearningLanguage == null || selectedNativeLanguage == null) {
            return "/native-launch";
        }
        return path
                + "&onboardingUi=" + android.net.Uri.encode(selectedNativeLanguage)
                + "&onboardingLanguage=" + android.net.Uri.encode(selectedLearningLanguage)
                + "&onboardingAvatar=" + selectedProfilePicture;
    }

    private String languageName(String code) {
        if (code == null || code.trim().isEmpty()) return copy.get(uiLocale, "language.en");
        String normalized = normalizeLanguage(code);
        return copy.get(uiLocale, "language." + normalized);
    }

    private String defaultLearningLanguage(String nativeLanguage) {
        return "en".equals(nativeLanguage) ? "es" : "en";
    }

    private String defaultNativeLanguage() {
        String language = Locale.getDefault().getLanguage();
        if ("de".equalsIgnoreCase(language)) return "de";
        if ("es".equalsIgnoreCase(language)) return "es";
        if ("fr".equalsIgnoreCase(language)) return "fr";
        if ("it".equalsIgnoreCase(language)) return "it";
        if ("pt".equalsIgnoreCase(language)) return "pt";
        if ("nl".equalsIgnoreCase(language)) return "nl";
        if ("pl".equalsIgnoreCase(language)) return "pl";
        if ("tr".equalsIgnoreCase(language)) return "tr";
        if ("ru".equalsIgnoreCase(language)) return "ru";
        if ("ar".equalsIgnoreCase(language)) return "ar";
        if ("ja".equalsIgnoreCase(language)) return "ja";
        if ("ko".equalsIgnoreCase(language)) return "ko";
        if ("zh".equalsIgnoreCase(language)) return "zh-CN";
        return "en";
    }

    private boolean canUseSuperWater(String locale) {
        return "en".equalsIgnoreCase(locale)
                || "tr".equalsIgnoreCase(locale)
                || "de".equalsIgnoreCase(locale)
                || "fr".equalsIgnoreCase(locale)
                || "es".equalsIgnoreCase(locale)
                || "it".equalsIgnoreCase(locale)
                || "pt".equalsIgnoreCase(locale)
                || "nl".equalsIgnoreCase(locale)
                || "pl".equalsIgnoreCase(locale);
    }

    private final class NativeEntryHtmlBridge {
        @JavascriptInterface
        public void onReady() {
            post(() -> {
                htmlSurfaceReady = true;
                renderHtmlState();
            });
        }

        @JavascriptInterface
        public void onIntroStart() {
            post(listener::onIntroStart);
        }

        @JavascriptInterface
        public void onIntroLogin() {
            post(listener::onIntroLogin);
        }

        @JavascriptInterface
        public void onOnboardingComplete(String locale, String language, int profilePictureIndex) {
            post(() -> listener.onOnboardingComplete(locale, language, profilePictureIndex));
        }

        @JavascriptInterface
        public void onAuthModeChanged(boolean register) {
            post(() -> listener.onAuthModeChanged(register));
        }

        @JavascriptInterface
        public void onRegistrationRequested() {
            post(listener::onRegistrationRequested);
        }

        @JavascriptInterface
        public void onGoogleAuth(boolean register, String nextPath) {
            post(() -> listener.onGoogleAuth(register, nextPath));
        }

        @JavascriptInterface
        public void onEmailAuth(boolean register, String displayName, String email, String password, String nextPath, boolean consentAccepted) {
            post(() -> listener.onEmailAuth(register, displayName, email, password, nextPath, consentAccepted));
        }

        @JavascriptInterface
        public void onNativeIntent(String intent, String serializedPayload) {
            post(() -> {
                JSONObject payload = null;
                if (serializedPayload != null && !serializedPayload.trim().isEmpty() && !"null".equals(serializedPayload)) {
                    try { payload = new JSONObject(serializedPayload); } catch (Exception ignored) { }
                }
                listener.onNativeIntent(intent, payload);
            });
        }

        @JavascriptInterface
        public void onNativeMutation(String serializedPayload) {
            post(() -> {
                JSONObject payload = null;
                if (serializedPayload != null && serializedPayload.length() <= 16_000) {
                    try { payload = new JSONObject(serializedPayload); } catch (Exception ignored) { }
                }
                listener.onNativeMutation(payload);
            });
        }

        @JavascriptInterface
        public void onNativeDataRequest(String type) {
            // The native landing requests the three leaderboard variants with a
            // namespaced key. Keep this explicitly allowlisted rather than
            // accepting arbitrary text from the local HTML bridge.
            if (type == null || !type.matches("(?:groups|missions|leaderboard:(?:points|streaks|medals))")) return;
            post(() -> listener.onNativeDataRequest(type));
        }

        @JavascriptInterface
        public void onNativeCustomCard(String serializedPayload) {
            post(() -> {
                JSONObject payload = null;
                if (serializedPayload != null && serializedPayload.length() <= 16_000) {
                    try { payload = new JSONObject(serializedPayload); } catch (Exception ignored) { }
                }
                listener.onNativeCustomCard(payload);
            });
        }

        @JavascriptInterface
        public void onNativeGemConversion(String serializedPayload) {
            post(() -> {
                JSONObject payload = null;
                if (serializedPayload != null && serializedPayload.length() <= 4_000) {
                    try { payload = new JSONObject(serializedPayload); } catch (Exception ignored) { }
                }
                listener.onNativeGemConversion(payload);
            });
        }

        @JavascriptInterface
        public void onNativeProfileMutation(String serializedPayload) {
            post(() -> {
                JSONObject payload = null;
                if (serializedPayload != null && serializedPayload.length() <= 4_000) {
                    try { payload = new JSONObject(serializedPayload); } catch (Exception ignored) { }
                }
                listener.onNativeProfileMutation(payload);
            });
        }

        @JavascriptInterface
        public void onNativePurchase(String productId) {
            if (!isNativePurchaseProduct(productId)) return;
            if (htmlBillingBridge == null) {
                JSONObject unavailable = new JSONObject();
                try {
                    unavailable.put("status", "error");
                    unavailable.put("message", "Google Play Billing is unavailable.");
                } catch (Exception ignored) { }
                post(() -> listener.onNativePurchase(productId, unavailable));
                return;
            }

            final String normalizedProductId = productId.trim();
            new Thread(() -> {
                JSONObject result;
                try {
                    result = new JSONObject(htmlBillingBridge.purchase(normalizedProductId));
                } catch (Exception error) {
                    result = new JSONObject();
                    try {
                        result.put("status", "error");
                        result.put("message", "Google Play checkout failed.");
                    } catch (Exception ignored) { }
                }
                JSONObject finalResult = result;
                post(() -> listener.onNativePurchase(normalizedProductId, finalResult));
            }, "foxiesdeck-native-purchase").start();
        }

        @JavascriptInterface
        public void onNativeImageTranslate(String serializedPayload) {
            if (serializedPayload == null || serializedPayload.length() > 4_200_000) return;
            try {
                JSONObject payload = new JSONObject(serializedPayload);
                post(() -> listener.onNativeImageTranslate(payload));
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void onNativeImageWordTranslate(String serializedPayload) {
            if (serializedPayload == null || serializedPayload.length() > 32_000) return;
            try {
                JSONObject payload = new JSONObject(serializedPayload);
                post(() -> listener.onNativeImageWordTranslate(payload));
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void onNativeImageWordAction(String serializedPayload) {
            if (serializedPayload == null || serializedPayload.length() > 32_000) return;
            try {
                JSONObject payload = new JSONObject(serializedPayload);
                post(() -> listener.onNativeImageWordAction(payload));
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void onNativeImageTranslationAction(String serializedPayload) {
            if (serializedPayload == null || serializedPayload.length() > 32_000) return;
            try {
                JSONObject payload = new JSONObject(serializedPayload);
                post(() -> listener.onNativeImageTranslationAction(payload));
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void onNativeMissionClaim(String missionId) {
            if (missionId == null || missionId.length() > 120) return;
            post(() -> listener.onNativeMissionClaim(missionId));
        }

        @JavascriptInterface
        public void onBackRequested() {
            post(listener::onBackRequested);
        }

        @JavascriptInterface
        public void onForgotPassword() {
            post(listener::onForgotPassword);
        }
    }

    private boolean isNativePurchaseProduct(String productId) {
        return "basic_monthly".equals(productId)
                || "basic_yearly".equals(productId)
                || "pro_monthly".equals(productId)
                || "pro_yearly".equals(productId);
    }

    private String normalizeLocale(String locale) {
        if (locale == null || locale.trim().isEmpty()) return "en";
        return "zh".equalsIgnoreCase(locale) ? "zh-CN" : locale.replace('_', '-');
    }

    private String normalizeLanguage(String language) {
        return language == null || language.trim().isEmpty() ? "en" : language;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private final class BlinkingEyesView extends FrameLayout {
        private final ImageView openEyes;
        private final ImageView closedEyes;
        private final Runnable blinkRunnable = new Runnable() {
            @Override
            public void run() {
                openEyes.setVisibility(INVISIBLE);
                closedEyes.setVisibility(VISIBLE);
                postDelayed(() -> {
                    closedEyes.setVisibility(INVISIBLE);
                    openEyes.setVisibility(VISIBLE);
                    postDelayed(this, 2_800L);
                }, 140L);
            }
        };

        private BlinkingEyesView(Context context) {
            super(context);
            setClipChildren(false);
            openEyes = image(R.drawable.native_intro_eyes, ImageView.ScaleType.CENTER_INSIDE);
            closedEyes = image(R.drawable.native_intro_eyes_closed, ImageView.ScaleType.CENTER_INSIDE);
            closedEyes.setVisibility(INVISIBLE);
            addView(openEyes, new FrameLayout.LayoutParams(-1, -1));
            addView(closedEyes, new FrameLayout.LayoutParams(-1, -1));
            postDelayed(blinkRunnable, 2_800L);
        }

        @Override
        protected void onDetachedFromWindow() {
            removeCallbacks(blinkRunnable);
            super.onDetachedFromWindow();
        }
    }

    private final class IntroCardView extends View {
        private static final String CARD_SHELL = "M55 4C28 4 8 23 8 52v466c0 27 18 43 45 43h294c27 0 45-16 45-43V52c0-29-20-48-47-48H55Z";
        private static final String CARD_INSET = "M56 11C32 11 15 28 15 53v464c0 22 15 36 39 36h292c24 0 39-14 39-36V53c0-25-17-42-41-42H56Z";
        private static final String CARD_PAPER = "M39 55c43-12 82-6 125-5 58 2 112-10 162-5 18 2 31 6 39 12l-1 405c0 17-12 25-29 25-45 11-91 20-136 20-56 0-101-10-147-22-16-4-24-12-24-28V75c0-9 3-16 11-20Z";
        private static final String FOX_OUTLINE = "M10 22 13 5l18 12a24 24 0 0 1 14 0L63 5l3 17c1 14-7 26-20 31-5 2-11 2-16 0C17 48 9 36 10 22Z";
        private static final String FOX_FACE = "M27 34h.1M49 34h.1M35 40q3 3 6 0";

        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        private final TextPaint textPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        private final RectF rect = new RectF();
        private final String term;
        private final String translation;
        private final String pronunciation;
        private final String example;
        private final String tier;
        private final int tierColor;
        private final Path shellPath;
        private final Path insetPath;
        private final Path paperPath;
        private final Path foxPath;
        private final Path foxFacePath;

        private IntroCardView(Context context, String term, String translation, String pronunciation,
                              String example, String tier, int tierColor) {
            super(context);
            this.term = term == null ? "" : term;
            this.translation = translation == null ? "" : translation;
            this.pronunciation = pronunciation == null ? "" : pronunciation;
            this.example = example == null ? "" : example;
            this.tier = tier;
            this.tierColor = tierColor;
            this.shellPath = PathParser.createPathFromPathData(CARD_SHELL);
            this.insetPath = PathParser.createPathFromPathData(CARD_INSET);
            this.paperPath = PathParser.createPathFromPathData(CARD_PAPER);
            this.foxPath = PathParser.createPathFromPathData(FOX_OUTLINE);
            this.foxFacePath = PathParser.createPathFromPathData(FOX_FACE);
            setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            if (getWidth() <= 0 || getHeight() <= 0) return;
            canvas.save();
            canvas.scale(getWidth() / 400f, getHeight() / 570f);

            paint.setStyle(Paint.Style.FILL);
            paint.setShader(new LinearGradient(0, 0, 400, 570,
                    paletteShellPrimary(), paletteShellHighlight(), Shader.TileMode.CLAMP));
            paint.setShadowLayer(5, 0, 5, Color.argb(70, 133, 76, 24));
            canvas.drawPath(shellPath, paint);
            paint.clearShadowLayer();

            paint.setShader(new LinearGradient(0, 0, 400, 570,
                    paletteInsetPrimary(), paletteInsetMiddle(), Shader.TileMode.CLAMP));
            canvas.drawPath(insetPath, paint);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(3);
            paint.setColor(paletteShellEnd());
            paint.setAlpha(220);
            canvas.drawPath(shellPath, paint);
            paint.setStrokeWidth(4);
            paint.setColor(Color.WHITE);
            paint.setAlpha(230);
            canvas.drawPath(insetPath, paint);
            paint.setStyle(Paint.Style.FILL);
            paint.setAlpha(255);

            paint.setShader(new LinearGradient(0, 0, 340, 520,
                    Color.rgb(255, 249, 233), Color.rgb(255, 240, 211), Shader.TileMode.CLAMP));
            canvas.drawPath(paperPath, paint);
            paint.setShader(null);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(3);
            paint.setColor(Color.rgb(255, 253, 242));
            canvas.drawLine(39, 55, 364, 57, paint);
            paint.setStrokeWidth(3);
            canvas.drawLine(43, 67, 41, 455, paint);
            canvas.drawLine(357, 67, 359, 455, paint);
            paint.setStrokeWidth(2);
            canvas.drawArc(new RectF(43, 487, 357, 520), 0, 180, false, paint);
            paint.setStyle(Paint.Style.FILL);

            drawTierBadge(canvas);
            drawCenteredText(canvas, term, 165, 60, Color.rgb(16, 45, 73), true);
            if (!translation.isEmpty()) drawCenteredText(canvas, translation, 220, 36, Color.rgb(23, 54, 83), false);
            drawPronunciation(canvas);
            paint.setColor(Color.rgb(182, 169, 132));
            canvas.drawRect(64, 340, 336, 341.5f, paint);
            drawExample(canvas);
            drawFox(canvas);
            canvas.restore();
        }

        private void drawTierBadge(Canvas canvas) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(paletteBadge());
            paint.setShadowLayer(5, 0, 2, Color.argb(90, 16, 89, 104));
            canvas.drawCircle(66, 66, 42.5f, paint);
            paint.clearShadowLayer();
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(3.75f);
            paint.setColor(Color.rgb(231, 255, 255));
            canvas.drawCircle(66, 66, 42.5f, paint);
            paint.setStyle(Paint.Style.FILL);
            drawTierText(canvas, tier, 66, 72, 35);
        }

        private void drawTierText(Canvas canvas, String value, float x, float baseline, float size) {
            paint.setShader(null);
            paint.setColor(Color.WHITE);
            paint.setTextSize(size);
            paint.setTypeface(superWaterTypeface == null ? Typeface.create("sans", Typeface.BOLD) : superWaterTypeface);
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText(value, x, baseline, paint);
        }

        private void drawPronunciation(Canvas canvas) {
            if (pronunciation.isEmpty()) return;
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(paletteLabel());
            paint.setShadowLayer(2, 0, 1, Color.argb(45, 0, 0, 0));
            float textWidth = measureText(pronunciation, 27, true);
            float width = Math.min(288, textWidth + 72);
            rect.set(200 - width / 2, 275, 200 + width / 2, 329);
            canvas.drawRoundRect(rect, 27, 27, paint);
            paint.clearShadowLayer();
            drawSpeaker(canvas, rect.left + 27, 302);
            paint.setColor(Color.WHITE);
            paint.setTextSize(27);
            paint.setTypeface(Typeface.create("sans", Typeface.BOLD));
            paint.setTextAlign(Paint.Align.LEFT);
            canvas.drawText(pronunciation, rect.left + 48, 311, paint);
        }

        private void drawSpeaker(Canvas canvas, float x, float y) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(Color.WHITE);
            Path speaker = new Path();
            speaker.moveTo(x - 10, y - 4);
            speaker.lineTo(x - 4, y - 4);
            speaker.lineTo(x + 3, y - 11);
            speaker.lineTo(x + 3, y + 11);
            speaker.lineTo(x - 4, y + 4);
            speaker.lineTo(x - 10, y + 4);
            speaker.close();
            canvas.drawPath(speaker, paint);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(2);
            canvas.drawArc(new RectF(x - 4, y - 8, x + 13, y + 8), -55, 110, false, paint);
            paint.setStyle(Paint.Style.FILL);
        }

        private void drawExample(Canvas canvas) {
            if (example.isEmpty()) return;
            textPaint.setColor(Color.rgb(23, 54, 83));
            textPaint.setTextSize(27.2f);
            textPaint.setTypeface(Typeface.create("sans", Typeface.BOLD));
            StaticLayout layout = new StaticLayout(
                    example,
                    textPaint,
                    272,
                    Layout.Alignment.ALIGN_CENTER,
                    1.35f,
                    0,
                    false
            );
            canvas.save();
            canvas.translate(64, 367);
            layout.draw(canvas);
            canvas.restore();
        }

        private void drawFox(Canvas canvas) {
            canvas.save();
            canvas.translate(162, 452);
            canvas.scale(80f / 76f, 62f / 58f);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeJoin(Paint.Join.ROUND);
            paint.setStrokeWidth(4);
            paint.setColor(Color.rgb(178, 154, 112));
            canvas.drawPath(foxPath, paint);
            paint.setStrokeWidth(2.4f);
            paint.setColor(Color.rgb(255, 247, 228));
            canvas.drawPath(foxPath, paint);
            paint.setStrokeWidth(2.7f);
            paint.setColor(Color.rgb(168, 143, 101));
            canvas.drawPath(foxFacePath, paint);
            paint.setStrokeWidth(1.3f);
            paint.setColor(Color.rgb(255, 248, 233));
            canvas.drawPath(foxFacePath, paint);
            canvas.restore();
        }

        private void drawCenteredText(Canvas canvas, String value, float baseline, float size, int color, boolean bold) {
            paint.setShader(null);
            paint.setColor(color);
            paint.setTextSize(size);
            paint.setTypeface(Typeface.create("sans", bold ? Typeface.BOLD : Typeface.NORMAL));
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText(value, 200, baseline, paint);
        }

        private float measureText(String value, float size, boolean bold) {
            paint.setTextSize(size);
            paint.setTypeface(Typeface.create("sans", bold ? Typeface.BOLD : Typeface.NORMAL));
            return paint.measureText(value);
        }

        private int paletteShellPrimary() {
            if ("A2".equals(tier)) return Color.rgb(114, 220, 229);
            if ("B1".equals(tier)) return Color.rgb(185, 99, 255);
            if ("B2".equals(tier)) return Color.rgb(255, 174, 39);
            if ("C1".equals(tier)) return Color.rgb(250, 82, 82);
            return Color.rgb(107, 211, 138);
        }

        private int paletteShellHighlight() {
            if ("A2".equals(tier)) return Color.rgb(185, 245, 238);
            if ("B1".equals(tier)) return Color.rgb(208, 153, 255);
            if ("B2".equals(tier)) return Color.rgb(255, 205, 105);
            if ("C1".equals(tier)) return Color.rgb(255, 158, 158);
            return Color.rgb(169, 230, 167);
        }

        private int paletteShellEnd() {
            if ("A2".equals(tier)) return Color.rgb(85, 201, 213);
            if ("B1".equals(tier)) return Color.rgb(177, 99, 255);
            if ("B2".equals(tier)) return Color.rgb(245, 157, 10);
            if ("C1".equals(tier)) return Color.rgb(250, 82, 82);
            return Color.rgb(85, 200, 117);
        }

        private int paletteInsetPrimary() {
            if ("A2".equals(tier)) return Color.rgb(117, 226, 231);
            if ("B1".equals(tier)) return Color.rgb(187, 110, 255);
            if ("B2".equals(tier)) return Color.rgb(255, 173, 28);
            if ("C1".equals(tier)) return Color.rgb(251, 95, 95);
            return Color.rgb(120, 215, 141);
        }

        private int paletteInsetMiddle() {
            if ("A2".equals(tier)) return Color.rgb(83, 197, 210);
            if ("B1".equals(tier)) return Color.rgb(155, 72, 231);
            if ("B2".equals(tier)) return Color.rgb(211, 123, 5);
            if ("C1".equals(tier)) return Color.rgb(213, 52, 52);
            return Color.rgb(73, 189, 107);
        }

        private int paletteBadge() {
            if ("A2".equals(tier)) return Color.rgb(54, 185, 202);
            if ("B1".equals(tier)) return Color.rgb(177, 99, 255);
            if ("B2".equals(tier)) return Color.rgb(245, 158, 11);
            if ("C1".equals(tier)) return Color.rgb(250, 82, 82);
            return Color.rgb(82, 191, 112);
        }

        private int paletteLabel() {
            if ("A2".equals(tier)) return Color.rgb(67, 185, 202);
            if ("B1".equals(tier)) return Color.rgb(156, 71, 226);
            if ("B2".equals(tier)) return Color.rgb(216, 137, 9);
            if ("C1".equals(tier)) return Color.rgb(219, 72, 72);
            return Color.rgb(97, 201, 123);
        }
    }

    private static final class CardSummary {
        private final String id;
        private final String sourceKey;
        private final String term;
        private final String translation;
        private final String pronunciation;
        private final String example;
        private final String definition;
        private final String language;
        private final String tier;
        private final String status;
        private final int correctCount;

        private CardSummary(
                String id,
                String sourceKey,
                String term,
                String translation,
                String pronunciation,
                String example,
                String definition,
                String language,
                String tier,
                String status,
                int correctCount
        ) {
            this.id = id;
            this.sourceKey = sourceKey;
            this.term = term;
            this.translation = translation;
            this.pronunciation = pronunciation;
            this.example = example == null ? "" : example;
            this.definition = definition == null ? "" : definition;
            this.language = language;
            this.tier = tier;
            this.status = status;
            this.correctCount = correctCount;
        }
    }
}
