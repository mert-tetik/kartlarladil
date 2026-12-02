/*
 * Copyright 2024 FoxiesDeck
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */
package __PACKAGE__;

import android.content.Context;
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

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Native first-frame UI for the existing mobile gateway and landing surface.
 * It deliberately owns presentation only; the web app remains the source of
 * truth for auth, inventory, subscriptions and all existing overlays.
 */
public final class NativeEntryView extends FrameLayout {
    public interface Listener {
        void onIntroStart();
        void onIntroLogin();
        void onOnboardingComplete(String uiLocale, String learningLanguage, int profilePictureIndex);
        void onAuthModeChanged(boolean register);
        void onGoogleAuth(boolean register, String nextPath);
        void onEmailAuth(boolean register, String displayName, String email, String password, String nextPath, boolean consentAccepted);
        void onNativeIntent(String intent, JSONObject payload);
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

    private final NativeEntryCopy copy;
    private final Listener listener;
    private final ArrayList<CardSummary> cards = new ArrayList<>();
    private Typeface superWaterTypeface;
    private String uiLocale = "en";
    private String learningLanguage = "en";
    private String displayName = "";
    private String userId = null;
    private int points;
    private boolean authenticated;
    private boolean mobileTutorial;
    private boolean registerFlow;
    private int onboardingStep;
    private String selectedNativeLanguage = "en";
    private String selectedLearningLanguage = "es";
    private int selectedProfilePicture;
    private boolean emailRegister;

    public NativeEntryView(Context context, NativeEntryCopy copy, Listener listener) {
        super(context);
        this.copy = copy;
        this.listener = listener;
        try {
            superWaterTypeface = Typeface.createFromAsset(getContext().getAssets(), "native_super_water.ttf");
        } catch (RuntimeException ignored) {
            superWaterTypeface = null;
        }
        setClickable(true);
        setFocusable(true);
        setClipChildren(false);
    }

    public void setContextSnapshot(String serialized) {
        if (serialized == null || serialized.length() > 120_000) return;
        try {
            JSONObject snapshot = new JSONObject(serialized);
            authenticated = snapshot.optBoolean("authenticated", false);
            mobileTutorial = snapshot.optBoolean("mobileTutorial", false);
            userId = snapshot.optString("userId", null);
            displayName = snapshot.optString("displayName", "");
            points = Math.max(0, snapshot.optInt("points", 0));
            uiLocale = normalizeLocale(snapshot.optString("uiLocale", uiLocale));
            learningLanguage = normalizeLanguage(snapshot.optString("learningLanguage", learningLanguage));
            JSONArray serializedCards = snapshot.optJSONArray("cards");
            cards.clear();
            if (serializedCards != null) {
                for (int index = 0; index < Math.min(serializedCards.length(), 18); index++) {
                    JSONObject card = serializedCards.optJSONObject(index);
                    if (card == null) continue;
                    cards.add(new CardSummary(
                            card.optString("id", ""),
                            card.optString("term", ""),
                            card.optString("translation", ""),
                            card.optString("tier", "A1"),
                            card.optString("status", "active")
                    ));
                }
            }
        } catch (Exception ignored) {
            // Local UI cache is optional; the WebView remains authoritative.
        }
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

    public void showInitialScreen(String state) {
        if ("landing".equals(state)) {
            showLanding();
        } else if ("onboarding".equals(state)) {
            onboardingStep = 0;
            showOnboarding();
        } else if ("auth".equals(state)) {
            emailRegister = false;
            showAuth();
        } else {
            showIntro();
        }
    }

    public void setRegistrationFlow(boolean registration) {
        registerFlow = registration;
        emailRegister = registration;
    }

    public void setOnboardingPreferences(String nativeLanguage, String learningLanguage, int profilePictureIndex) {
        selectedNativeLanguage = normalizeLanguage(nativeLanguage);
        selectedLearningLanguage = normalizeLanguage(learningLanguage);
        selectedProfilePicture = Math.max(0, Math.min(18, profilePictureIndex));
        uiLocale = normalizeLocale(selectedNativeLanguage);
    }

    public void showIntro() {
        clearSurface(BACKGROUND);
        listener.onNativeEvent("native_intro_viewed");

        LinearLayout root = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(24), dp(18), dp(24), dp(10));
        addView(root, matchParent());

        FrameLayout cardStage = new FrameLayout(getContext());
        cardStage.setClipChildren(false);
        cardStage.setMinimumHeight(dp(248));
        root.addView(cardStage, new LinearLayout.LayoutParams(-1, 0, 1f));
        addIntroCard(cardStage, "house", "ev", "A1", BLUE, -10f);
        addIntroCard(cardStage, "choose", "seçmek", "A2", Color.rgb(62, 190, 202), 1f);
        addIntroCard(cardStage, "achieve", "başarmak", "B1", PURPLE, 10f);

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
        root.addView(start, fullButton(0));

        FrameLayout eyeStage = new FrameLayout(getContext());
        eyeStage.setClipChildren(false);
        View orangeCircle = new View(getContext());
        orangeCircle.setBackground(round(ORANGE, 600));
        FrameLayout.LayoutParams circleParams = new FrameLayout.LayoutParams(dp(1200), dp(1200), Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        circleParams.topMargin = dp(30);
        eyeStage.addView(orangeCircle, circleParams);
        ImageView eyes = image(R.drawable.native_intro_eyes, ImageView.ScaleType.CENTER_INSIDE);
        FrameLayout.LayoutParams eyesParams = new FrameLayout.LayoutParams(dp(312), dp(195), Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        eyesParams.topMargin = dp(30);
        eyeStage.addView(eyes, eyesParams);
        root.addView(eyeStage, new LinearLayout.LayoutParams(-1, dp(244)));

    }

    public void showOnboarding() {
        clearSurface(ORANGE);
        listener.onNativeEvent("native_onboarding_viewed");

        LinearLayout root = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(20), dp(12), dp(20), dp(8));
        addView(root, matchParent());

        FrameLayout visual = new FrameLayout(getContext());
        ImageView eyes = image(R.drawable.native_intro_eyes, ImageView.ScaleType.CENTER_INSIDE);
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
            else { onboardingStep -= 1; showOnboarding(); }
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
                    if (selectedLearningLanguage.equals(selectedNativeLanguage)) selectedLearningLanguage = defaultLearningLanguage(uiLocale);
                }
                onboardingStep += 1;
                showOnboarding();
            } else {
                listener.onNativeEvent("native_onboarding_completed");
                listener.onOnboardingComplete(uiLocale, selectedLearningLanguage, selectedProfilePicture);
            }
        });
        LinearLayout.LayoutParams buttonParams = fullButton(6);
        buttonParams.width = (int) (getResources().getDisplayMetrics().widthPixels * 0.92f);
        panel.addView(continueButton, buttonParams);
    }

    public void showAuth() {
        clearSurface(DARK_BACKGROUND);
        listener.onNativeEvent(emailRegister ? "native_register_viewed" : "native_login_viewed");

        ScrollView scroll = new ScrollView(getContext());
        scroll.setFillViewport(true);
        addView(scroll, matchParent());
        LinearLayout root = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(24), dp(24), dp(24), dp(16));
        scroll.addView(root, new ScrollView.LayoutParams(-1, -2));

        ImageView logo = image(R.drawable.native_splash, ImageView.ScaleType.CENTER_INSIDE);
        root.addView(logo, new LinearLayout.LayoutParams(-1, dp(60)));

        String welcome = copy.format(uiLocale, "auth.mobile.welcomeDescription", "language", languageName(learningLanguage));
        TextView description = text(welcome, 23, Color.WHITE, true);
        description.setGravity(Gravity.CENTER);
        description.setMaxLines(3);
        LinearLayout.LayoutParams descriptionParams = new LinearLayout.LayoutParams(-1, -2);
        descriptionParams.topMargin = dp(24);
        root.addView(description, descriptionParams);

        TextView google = action(copy.get(uiLocale, emailRegister ? "auth.google.signUp" : "auth.google.signIn"),
                TEXT, Color.WHITE, Color.WHITE, 56);
        google.setOnClickListener(view -> listener.onGoogleAuth(emailRegister, buildNextPath()));
        LinearLayout.LayoutParams googleParams = fullButton(34);
        root.addView(google, googleParams);

        TextView separator = text(copy.get(uiLocale, "common.or"), 12, Color.LTGRAY, false);
        separator.setGravity(Gravity.CENTER);
        root.addView(separator, new LinearLayout.LayoutParams(-1, dp(30)));

        TextView heading = text(copy.get(uiLocale, emailRegister ? "auth.register.title" : "auth.login.title"), 25, Color.WHITE, true);
        heading.setGravity(Gravity.CENTER_HORIZONTAL);
        root.addView(heading, new LinearLayout.LayoutParams(-1, dp(42)));

        final EditText name = emailRegister
                ? field(copy.get(uiLocale, "common.displayName"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS)
                : null;
        if (name != null) root.addView(name, fieldParams());
        EditText email = field(copy.get(uiLocale, "common.email"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        root.addView(email, fieldParams());
        EditText password = field(copy.get(uiLocale, "common.password"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        root.addView(password, fieldParams());

        CheckBox consent = null;
        if (emailRegister) {
            consent = new CheckBox(getContext());
            consent.setText(copy.get(uiLocale, "register.consentPrefix")
                    + copy.get(uiLocale, "register.consentTerms")
                    + copy.get(uiLocale, "register.consentAnd")
                    + copy.get(uiLocale, "register.consentPrivacy")
                    + copy.get(uiLocale, "register.consentSuffix"));
            consent.setTextColor(Color.LTGRAY);
            consent.setTextSize(13);
            consent.setPadding(0, dp(4), 0, dp(4));
            root.addView(consent, new LinearLayout.LayoutParams(-1, -2));
        }

        TextView submit = action(copy.get(uiLocale, emailRegister ? "auth.register.title" : "auth.login.title"), Color.WHITE,
                emailRegister ? GREEN : ORANGE, Color.TRANSPARENT, 56);
        final CheckBox consentField = consent;
        submit.setOnClickListener(view -> listener.onEmailAuth(
                emailRegister,
                name == null ? "" : name.getText().toString().trim(),
                email.getText().toString().trim(),
                password.getText().toString(),
                buildNextPath(),
                consentField == null || consentField.isChecked()
        ));
        root.addView(submit, fullButton(10));

        if (!emailRegister) {
            TextView forgot = text(copy.get(uiLocale, "auth.login.forgotPassword"), 13, Color.LTGRAY, true);
            forgot.setGravity(Gravity.CENTER);
            forgot.setPadding(8, dp(6), 8, dp(8));
            forgot.setOnClickListener(view -> listener.onForgotPassword());
            root.addView(forgot, new LinearLayout.LayoutParams(-1, dp(38)));
        }

        TextView toggle = text(copy.get(uiLocale, emailRegister ? "auth.register.hasAccount" : "auth.login.noAccount"), 14, Color.WHITE, true);
        toggle.setGravity(Gravity.CENTER);
        toggle.setPadding(8, dp(12), 8, dp(12));
        toggle.setOnClickListener(view -> {
            emailRegister = !emailRegister;
            listener.onAuthModeChanged(emailRegister);
            showAuth();
        });
        root.addView(toggle, new LinearLayout.LayoutParams(-1, dp(52)));

        TextView back = text(copy.get(uiLocale, "common.back"), 14, Color.LTGRAY, true);
        back.setGravity(Gravity.CENTER);
        back.setOnClickListener(view -> listener.onBackRequested());
        root.addView(back, new LinearLayout.LayoutParams(-1, dp(42)));
    }

    public void showAuthError(String message) {
        if (message == null || message.trim().isEmpty()) return;
        TextView error = text(message, 13, Color.WHITE, true);
        error.setGravity(Gravity.CENTER);
        error.setBackground(round(Color.rgb(200, 37, 45), 10));
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(-1, -2, Gravity.TOP);
        params.setMargins(dp(16), dp(12), dp(16), 0);
        addView(error, params);
        error.postDelayed(() -> removeView(error), 4_000L);
    }

    public void showLanding() {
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
        cardScroll.addView(cardRow, new ScrollView.LayoutParams(-2, dp(150)));
        root.addView(cardScroll, new LinearLayout.LayoutParams(-1, dp(160)));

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
        String[] codes = {"en", "tr", "de", "fr", "es", "it", "pt", "ru", "nl", "pl", "ar", "ja", "ko", "zh-CN"};
        for (String code : codes) {
            boolean nativeStep = onboardingStep == 0;
            boolean selected = (nativeStep ? selectedNativeLanguage : selectedLearningLanguage).equals(code);
            LinearLayout item = vertical(0, 0, Gravity.CENTER_HORIZONTAL);
            item.setPadding(dp(4), dp(3), dp(4), dp(3));
            item.setBackground(round(selected ? Color.argb(38, 255, 255, 255) : Color.TRANSPARENT, 12));
            ImageView flag = image(flagResource(code), ImageView.ScaleType.CENTER_INSIDE);
            item.addView(flag, new LinearLayout.LayoutParams(dp(72), dp(72)));
            TextView label = text(languageName(code), selected ? 15 : 14, Color.WHITE, selected);
            label.setGravity(Gravity.CENTER);
            item.addView(label, new LinearLayout.LayoutParams(-1, dp(24)));
            item.setScaleX(selected ? 1.03f : 1f);
            item.setScaleY(selected ? 1.03f : 1f);
            item.setOnClickListener(view -> {
                if (nativeStep) selectedNativeLanguage = code;
                else if (!code.equals(selectedNativeLanguage)) selectedLearningLanguage = code;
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
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, dp(410)));
    }

    private void addProfileChoices(LinearLayout panel) {
        GridLayout grid = new GridLayout(getContext());
        grid.setColumnCount(3);
        for (int index = 0; index < 19; index++) {
            final int pictureIndex = index;
            ImageView avatar = image(profileResource(index), ImageView.ScaleType.CENTER_CROP);
            avatar.setBackground(round(index == selectedProfilePicture ? Color.WHITE : Color.TRANSPARENT, 42));
            avatar.setPadding(dp(3), dp(3), dp(3), dp(3));
            avatar.setOnClickListener(view -> {
                selectedProfilePicture = pictureIndex;
                showOnboarding();
            });
            GridLayout.LayoutParams params = new GridLayout.LayoutParams();
            params.width = dp(78);
            params.height = dp(78);
            params.setMargins(dp(5), dp(5), dp(5), dp(5));
            grid.addView(avatar, params);
        }
        ScrollView scroll = new ScrollView(getContext());
        scroll.addView(grid, new ScrollView.LayoutParams(-1, -2));
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, dp(410)));
    }

    private void addIntroCard(FrameLayout stage, String term, String translation, String tier, int color, float rotation) {
        IntroCardView card = new IntroCardView(getContext(), introTerm(tier), introTranslation(tier), tier, color);
        card.setRotation(rotation);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(dp(160), dp(228), Gravity.CENTER);
        int offset = "A1".equals(tier) ? -55 : "B1".equals(tier) ? 55 : 0;
        params.leftMargin = dp(offset);
        params.topMargin = dp("A2".equals(tier) ? -7 : 17);
        card.setScaleX("A2".equals(tier) ? 1.04f : 0.76f);
        card.setScaleY("A2".equals(tier) ? 1.04f : 0.76f);
        card.setZ("A2".equals(tier) ? 3 : "B1".equals(tier) ? 2 : 1);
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

    private void addLandingCard(LinearLayout row, CardSummary card) {
        int color = tierColor(card.tier);
        IntroCardView view = new IntroCardView(getContext(), card.term, card.translation, card.tier, color);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(dp(128), dp(134));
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

    private void clearSurface(int color) {
        removeAllViews();
        setBackgroundColor(color);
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

    private EditText field(String hint, int inputType) {
        EditText field = new EditText(getContext());
        field.setHint(hint);
        field.setHintTextColor(Color.rgb(140, 140, 140));
        field.setTextColor(Color.WHITE);
        field.setTextSize(16);
        field.setSingleLine(true);
        field.setInputType(inputType);
        field.setPadding(dp(14), 0, dp(14), 0);
        field.setBackground(round(Color.rgb(31, 31, 34), 10, Color.rgb(80, 80, 85)));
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
        if (!registerFlow || selectedLearningLanguage == null || selectedNativeLanguage == null) return "/";
        return "/?mobileTutorial=1&onboardingUi=" + android.net.Uri.encode(selectedNativeLanguage)
                + "&onboardingLanguage=" + android.net.Uri.encode(selectedLearningLanguage)
                + "&onboardingAvatar=" + selectedProfilePicture;
    }

    private String languageName(String code) {
        String[] codes = {"tr", "en", "de", "ru", "fr", "es", "it", "pt", "nl", "pl", "ar", "ja", "ko", "zh-CN"};
        String[] names = {"Türkçe", "English", "Deutsch", "Русский", "Français", "Español", "Italiano", "Português", "Nederlands", "Polski", "العربية", "日本語", "한국어", "简体中文"};
        for (int index = 0; index < codes.length; index++) if (codes[index].equals(code)) return names[index];
        return code == null ? "English" : code;
    }

    private String defaultLearningLanguage(String nativeLanguage) {
        return "en".equals(nativeLanguage) ? "tr" : "en";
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

    private static final class IntroCardView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        private final RectF rect = new RectF();
        private final String term;
        private final String translation;
        private final String tier;
        private final int tierColor;

        private IntroCardView(Context context, String term, String translation, String tier, int tierColor) {
            super(context);
            this.term = term;
            this.translation = translation;
            this.tier = tier;
            this.tierColor = tierColor;
            setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float width = getWidth();
            float height = getHeight();
            float radius = dp(18);

            paint.setStyle(Paint.Style.FILL);
            paint.setShadowLayer(dp(5), 0, dp(3), Color.argb(50, 0, 0, 0));
            paint.setShader(new LinearGradient(0, 0, width, height,
                    mix(tierColor, Color.WHITE, 0.24f), mix(tierColor, Color.WHITE, 0.04f), Shader.TileMode.CLAMP));
            rect.set(0, 0, width, height);
            canvas.drawRoundRect(rect, radius, radius, paint);
            paint.clearShadowLayer();

            float inset = dp(8);
            paint.setShader(new LinearGradient(0, inset, width, height,
                    mix(tierColor, Color.WHITE, 0.1f), mix(tierColor, Color.BLACK, 0.16f), Shader.TileMode.CLAMP));
            rect.set(inset, inset, width - inset, height - inset);
            canvas.drawRoundRect(rect, dp(13), dp(13), paint);

            paint.setShader(new LinearGradient(0, height * 0.42f, 0, height * 0.9f,
                    Color.rgb(255, 249, 233), Color.rgb(255, 238, 211), Shader.TileMode.CLAMP));
            rect.set(inset + dp(8), height * 0.39f, width - inset - dp(8), height * 0.88f);
            canvas.drawRoundRect(rect, dp(8), dp(8), paint);

            paint.setShader(null);
            paint.setColor(Color.argb(115, 255, 255, 255));
            canvas.drawRoundRect(new RectF(inset + dp(11), height * 0.15f, width - inset - dp(11), height * 0.18f), dp(3), dp(3), paint);

            Path fox = new Path();
            fox.moveTo(width * 0.38f, height * 0.27f);
            fox.lineTo(width * 0.43f, height * 0.18f);
            fox.lineTo(width * 0.5f, height * 0.24f);
            fox.lineTo(width * 0.57f, height * 0.18f);
            fox.lineTo(width * 0.62f, height * 0.27f);
            fox.lineTo(width * 0.59f, height * 0.32f);
            fox.lineTo(width * 0.5f, height * 0.35f);
            fox.lineTo(width * 0.41f, height * 0.32f);
            fox.close();
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(2));
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setColor(Color.rgb(255, 249, 233));
            canvas.drawPath(fox, paint);
            paint.setStyle(Paint.Style.FILL);

            drawCentered(canvas, term, height * 0.52f, dp(18), Color.rgb(49, 55, 60), true);
            if (!translation.isEmpty()) drawCentered(canvas, translation, height * 0.59f, dp(12), Color.rgb(91, 98, 103), false);

            paint.setColor(Color.argb(225, 255, 248, 226));
            rect.set(width * 0.28f, height * 0.77f, width * 0.72f, height * 0.88f);
            canvas.drawRoundRect(rect, dp(14), dp(14), paint);
            drawCentered(canvas, tier, height * 0.835f, dp(12), Color.rgb(52, 65, 75), true);
        }

        private void drawCentered(Canvas canvas, String value, float baseline, float size, int color, boolean bold) {
            paint.setShader(null);
            paint.setColor(color);
            paint.setTextSize(size);
            paint.setTypeface(Typeface.create("sans", bold ? Typeface.BOLD : Typeface.NORMAL));
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText(value, getWidth() / 2f, baseline, paint);
        }

        private int dp(float value) {
            return Math.round(value * getResources().getDisplayMetrics().density);
        }

        private static int mix(int from, int to, float amount) {
            float clamped = Math.max(0f, Math.min(1f, amount));
            int r = Math.round(Color.red(from) + (Color.red(to) - Color.red(from)) * clamped);
            int g = Math.round(Color.green(from) + (Color.green(to) - Color.green(from)) * clamped);
            int b = Math.round(Color.blue(from) + (Color.blue(to) - Color.blue(from)) * clamped);
            return Color.rgb(r, g, b);
        }
    }

    private static final class CardSummary {
        private final String id;
        private final String term;
        private final String translation;
        private final String tier;
        private final String status;

        private CardSummary(String id, String term, String translation, String tier, String status) {
            this.id = id;
            this.term = term;
            this.translation = translation;
            this.tier = tier;
            this.status = status;
        }
    }
}
