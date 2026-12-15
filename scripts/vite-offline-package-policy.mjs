export const VITE_LEGACY_OFFLINE_UI_ASSETS = Object.freeze([
  "index.html",
  "offline-shell.js",
  "card-renderer.js",
  "foxies-mark.webp",
  "super-water.ttf",
]);

export function auditViteOfflinePackage(entries) {
  const normalizedEntries = entries.map((entry) => String(entry).replaceAll("\\", "/"));
  const legacyUiNames = new Set(VITE_LEGACY_OFFLINE_UI_ASSETS);
  const forbiddenLegacyUiAssets = normalizedEntries.filter((entry) => {
    const match = /(?:^|\/)assets\/foxiesdeck-offline\/([^/]+)$/u.exec(entry);
    return match !== null && legacyUiNames.has(match[1]);
  });

  return {
    forbiddenLegacyUiAssets,
    hasCardDesignStylesheet: normalizedEntries.some((entry) =>
      /(?:^|\/)assets\/foxiesdeck-offline\/card-design\.css$/u.test(entry)),
  };
}
