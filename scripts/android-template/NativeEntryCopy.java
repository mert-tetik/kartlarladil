/*
 * Copyright 2024 FoxiesDeck
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */
package __PACKAGE__;

import android.content.Context;
import android.content.res.AssetManager;

import org.json.JSONObject;
import org.json.JSONArray;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Localized copy for the native bootstrap flow. The web dictionaries remain the source of truth. */
public final class NativeEntryCopy {
    private static final String ASSET_NAME = "native-entry-copy.json";
    private static final String DEFAULT_LOCALE = "en";
    private final Map<String, Map<String, String>> locales = new HashMap<>();

    private NativeEntryCopy() {}

    public static NativeEntryCopy load(Context context) {
        NativeEntryCopy copy = new NativeEntryCopy();
        try {
            AssetManager assets = context.getAssets();
            try (InputStream input = assets.open(ASSET_NAME);
                 BufferedReader reader = new BufferedReader(
                         new InputStreamReader(input, StandardCharsets.UTF_8))) {
                StringBuilder contents = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) contents.append(line);
                JSONObject root = new JSONObject(contents.toString());
                JSONObject localeObject = root.optJSONObject("locales");
                if (localeObject == null) return copy;

                JSONArray localeNames = localeObject.names();
                if (localeNames == null) return copy;
                for (int localeIndex = 0; localeIndex < localeNames.length(); localeIndex++) {
                    String locale = localeNames.optString(localeIndex, "");
                    if (locale.isEmpty()) continue;
                    JSONObject values = localeObject.optJSONObject(locale);
                    if (values == null) continue;
                    Map<String, String> entries = new HashMap<>();
                    JSONArray valueNames = values.names();
                    if (valueNames == null) continue;
                    for (int valueIndex = 0; valueIndex < valueNames.length(); valueIndex++) {
                        String key = valueNames.optString(valueIndex, "");
                        if (key.isEmpty()) continue;
                        entries.put(key, values.optString(key, key));
                    }
                    copy.locales.put(locale, entries);
                }
            }
        } catch (Exception ignored) {
            // The native flow has safe English fallbacks and must never block launch.
        }
        return copy;
    }

    public String get(String locale, String key) {
        String normalized = normalizeLocale(locale);
        Map<String, String> selected = locales.get(normalized);
        if (selected != null && selected.containsKey(key)) return selected.get(key);
        Map<String, String> english = locales.get(DEFAULT_LOCALE);
        if (english != null && english.containsKey(key)) return english.get(key);
        return key;
    }

    public String format(String locale, String key, String placeholder, String value) {
        return get(locale, key).replace("{" + placeholder + "}", value == null ? "" : value);
    }

    private static String normalizeLocale(String locale) {
        if (locale == null || locale.trim().isEmpty()) return DEFAULT_LOCALE;
        String normalized = locale.trim().replace('_', '-');
        if ("zh".equalsIgnoreCase(normalized)) return "zh-CN";
        return normalized.toLowerCase(Locale.ROOT).startsWith("zh-") ? "zh-CN" : normalized;
    }
}
