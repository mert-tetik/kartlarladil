import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const LOCALES = ["tr", "en", "de", "ru", "fr", "es", "it", "pt", "nl", "pl", "ar", "ja", "ko", "zh-CN"];

export const NATIVE_ENTRY_COPY_KEYS = [
  "auth.intro.title",
  "auth.intro.start",
  "auth.intro.login",
  "auth.google.signIn",
  "auth.google.signUp",
  "auth.google.consentPrefix",
  "auth.google.consentTerms",
  "auth.google.consentAnd",
  "auth.google.consentPrivacy",
  "auth.google.consentSuffix",
  "auth.mobile.useEmailInstead",
  "auth.mobile.welcomeDescription",
  "auth.login.title",
  "auth.login.noAccount",
  "auth.login.forgotPassword",
  "auth.login.pending",
  "auth.register.title",
  "auth.register.hasAccount",
  "auth.register.pending",
  "auth.onboarding.continue",
  "auth.onboarding.selectLanguage",
  "auth.onboarding.pending",
  "auth.onboarding.nativeLanguageTitle",
  "auth.onboarding.learningLanguageTitle",
  "auth.preference.language",
  "auth.preference.uiLanguage",
  "profilePicture.title",
  "profilePicture.option",
  "profilePicture.name.cat",
  "profilePicture.name.dog",
  "profilePicture.name.rabbit",
  "profilePicture.name.bear",
  "profilePicture.name.panda",
  "profilePicture.name.lion",
  "profilePicture.name.elephant",
  "profilePicture.name.penguin",
  "profilePicture.name.koala",
  "profilePicture.name.monkey",
  "profilePicture.name.giraffe",
  "profilePicture.name.zebra",
  "profilePicture.name.cow",
  "profilePicture.name.pig",
  "profilePicture.name.frog",
  "profilePicture.name.chick",
  "profilePicture.name.sheep",
  "profilePicture.name.raccoon",
  "profilePicture.name.hippopotamus",
  "common.displayName",
  "common.email",
  "common.password",
  "common.back",
  "common.or",
  "common.loading",
  "register.consentPrefix",
  "register.consentTerms",
  "register.consentAnd",
  "register.consentPrivacy",
  "register.consentRequired",
  "register.consentSuffix",
  "auth.message.invalidCredentials",
  "auth.message.registerConfirmation",
  "auth.message.googleFailed",
  "home.mobile.rankLabel",
  "home.mobile.pointsLabel",
  "home.mobile.drawCards",
  "home.mobile.addCard",
  "home.mobile.myCards",
  "home.mobile.activeCards",
  "home.mobile.workedCards",
  "home.mobile.learnedCards",
  "home.mobile.startLearning",
  "home.mobile.repeatLearned",
  "home.mobile.cardLanguage",
  "home.mobile.missions",
  "home.mobile.leaderboardBadge",
  "home.mobile.noActiveCardsTitle",
  "dayStreak.title",
  "medals.name",
  "leaderboard.streaks",
  "rank.baslangic",
  "rank.kart-ciragi",
  "rank.kelime-toplayici",
  "rank.dil-yolcusu",
  "rank.akici-ogrenci",
  "rank.kelime-ustasi",
  "rank.cok-dilli",
  "rank.seckin-koleksiyoncu",
  "rank.dil-bilgesi",
  "rank.efsane",
  "leaderboard.open",
  "createCard.mobileTitle",
  "quiz.deckAdd.title",
  "quiz.deckAdd.hint",
  "auth.password.show",
  "auth.password.hide",
  "language.tr",
  "language.en",
  "language.de",
  "language.ru",
  "language.fr",
  "language.es",
  "language.it",
  "language.pt",
  "language.nl",
  "language.pl",
  "language.ar",
  "language.ja",
  "language.ko",
  "language.zh-CN",
];

function readLocaleValues(source) {
  const values = {};
  const linePattern = /^\s*"([^"\\]+)"\s*:\s*("(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)\s*,?\s*$/gm;
  for (const match of source.matchAll(linePattern)) {
    const [, key, rawValue] = match;
    if (!key || !rawValue) continue;
    try {
      values[key] = rawValue.startsWith("`")
        ? rawValue.slice(1, -1)
        : JSON.parse(rawValue);
    } catch {
      // A malformed optional copy line should fall back to English below.
    }
  }
  return values;
}

export async function generateNativeEntryCopy(destination) {
  const localeValues = {};
  for (const locale of LOCALES) {
    const fileName = locale === "zh-CN" ? "zh-CN.ts" : `${locale}.ts`;
    const filePath = path.join(ROOT, "src", "i18n", "locales", fileName);
    localeValues[locale] = readLocaleValues(await fs.readFile(filePath, "utf8"));
  }

  const english = localeValues.en;
  const copy = {};
  for (const locale of LOCALES) {
    copy[locale] = {};
    for (const key of NATIVE_ENTRY_COPY_KEYS) {
      copy[locale][key] = localeValues[locale][key] ?? english[key] ?? key;
    }
  }

  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, `${JSON.stringify({ version: 1, locales: copy }, null, 2)}\n`, "utf8");
}
