import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const targetUrl = process.env.VITE_POC_TEST_URL ?? "http://127.0.0.1:4174/_vite-poc/?twa=1";
const stage = (name) => console.log(JSON.stringify({ stage: name }));
const browser = await chromium.launch({ headless: true });
const transitionTimings = [];

async function measureTransition(name, action, waitForReady) {
  const startedAt = performance.now();
  await action();
  await waitForReady();
  transitionTimings.push({ name, elapsedMs: Math.round(performance.now() - startedAt) });
}

try {
  const page = await browser.newPage({ viewport: { width: 412, height: 684 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    Math.random = () => 0.5;
  });
  const errors = [];
  const failedResponses = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
  });

  const startedAt = performance.now();
  await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  await page.waitForFunction(
    () => window.__foxiesDeckVitePocMilestones?.some(({ name }) => name === "screen_interactive"),
    { timeout: 60_000 },
  );
  stage("intro-rendered");

  const beforeInteraction = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0];
    const paints = performance.getEntriesByType("paint");
    return {
      title: document.title,
      text: document.body.innerText.slice(0, 500),
      buttonLabels: [...document.querySelectorAll("button")].map((button) => button.innerText.trim()).filter(Boolean),
      bootstrapVisible: Boolean(document.querySelector("[data-mobile-gateway-bootstrap]")),
      milestones: window.__foxiesDeckVitePocMilestones ?? [],
      navigation: navigation ? { responseStartMs: Math.round(navigation.responseStart), domContentLoadedMs: Math.round(navigation.domContentLoadedEventEnd) } : null,
      paint: Object.fromEntries(paints.map((entry) => [entry.name, Math.round(entry.startTime)])),
      loadedImages: [...document.images].filter((image) => image.complete && image.naturalWidth > 0).length,
      brokenImages: [...document.images].filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.src),
      cardDesign: (() => {
        const card = document.querySelector(".fd-card-design");
        const term = document.querySelector(".fd-card-design__term");
        return {
      stylesheetCount: document.styleSheets.length,
          card: card ? { className: card.className, width: getComputedStyle(card).width, height: getComputedStyle(card).height, containerType: getComputedStyle(card).containerType } : null,
          term: term ? { className: term.className, color: getComputedStyle(term).color, position: getComputedStyle(term).position, top: getComputedStyle(term).top, fontFamily: getComputedStyle(term).fontFamily } : null,
        };
      })(),
    };
  });

  const screenshotPath = path.join(os.tmpdir(), "foxiesdeck-vite-poc-intro.png");
  await page.screenshot({ path: screenshotPath });

  const startLearning = page.getByRole("button", { name: "Start learning" });
  let startLearningResult = "not-found";
  if (await startLearning.count()) {
    try {
      await measureTransition(
        "intro_to_native_language",
        () => startLearning.click({ timeout: 4_000 }),
        () => page.locator('[data-mobile-onboarding-step="native"]').waitFor({ state: "visible", timeout: 10_000 }),
      );
      startLearningResult = "clicked";
    } catch {
      startLearningResult = "blocked-or-not-ready";
    }
  }
  stage("native-language-rendered");
  const nativeLanguageScreenshotPath = path.join(os.tmpdir(), "foxiesdeck-vite-poc-native-language.png");
  await page.screenshot({ path: nativeLanguageScreenshotPath });
  await measureTransition(
    "native_to_learning_language",
    () => page.getByRole("button", { name: "Select language" }).click(),
    () => page.locator('[data-mobile-onboarding-step="learning"]').waitFor({ state: "visible", timeout: 10_000 }),
  );
  stage("learning-language-rendered");
  await page.getByRole("button", { name: "Russian" }).click();
  await measureTransition(
    "learning_to_profile_picture",
    () => page.getByRole("button", { name: "Select language" }).click(),
    () => page.locator('[data-mobile-onboarding-step="picture"]').waitFor({ state: "visible", timeout: 10_000 }),
  );
  stage("profile-picture-rendered");
  const learningLanguageScreenshotPath = path.join(os.tmpdir(), "foxiesdeck-vite-poc-learning-language.png");
  await page.screenshot({ path: learningLanguageScreenshotPath });
  await measureTransition(
    "profile_picture_to_auth_choice",
    () => page.getByRole("button", { name: "Continue" }).click(),
    () => page.getByRole("button", { name: "Use email instead" }).waitFor({ state: "visible", timeout: 10_000 }),
  );
  const authScreenshotPath = path.join(os.tmpdir(), "foxiesdeck-vite-poc-auth.png");
  await page.screenshot({ path: authScreenshotPath });
  const afterOnboardingText = (await page.locator("body").innerText()).slice(0, 700);
  const afterOnboardingButtons = (await page.getByRole("button").allTextContents()).slice(0, 20);
  stage("onboarding-continue-clicked");
  const emailLoginButton = page.getByRole("button", { name: "Use email instead" });
  if (!(await emailLoginButton.count())) throw new Error(`Expected email-login button; text=${JSON.stringify(afterOnboardingText)}; buttons=${JSON.stringify(afterOnboardingButtons)}`);
  stage("google-auth-rendered");
  await measureTransition(
    "auth_choice_to_email_login",
    () => emailLoginButton.click(),
    () => page.locator('input[type="email"]').waitFor({ state: "visible", timeout: 10_000 }),
  );
  const loginScreenshotPath = path.join(os.tmpdir(), "foxiesdeck-vite-poc-login.png");
  await page.screenshot({ path: loginScreenshotPath });
  await measureTransition(
    "email_login_to_registration",
    () => page.locator('button[data-gateway-flow-order="3"]').click(),
    () => page.locator('input[name="displayName"]').waitFor({ state: "visible", timeout: 10_000 }),
  );
  stage("email-registration-rendered");
  const registrationScreenshotPath = path.join(os.tmpdir(), "foxiesdeck-vite-poc-register.png");
  await page.screenshot({ path: registrationScreenshotPath });
  const interactionText = (await page.locator("body").innerText()).slice(0, 500);
  const postInteractionButtons = (await page.getByRole("button").allTextContents()).slice(0, 20);
  const registrationForm = await page.evaluate(() => ({
    displayName: Boolean(document.querySelector('input[name="displayName"]')),
    email: Boolean(document.querySelector('input[name="email"]')),
    password: Boolean(document.querySelector('input[name="password"]')),
    consent: Boolean(document.querySelector('input[name="consent"]')),
  }));

  console.log(JSON.stringify({
    elapsedMs: Math.round(performance.now() - startedAt),
    transitionTimings,
    url: targetUrl,
    beforeInteraction,
    startLearningResult,
    postInteractionUrl: await page.evaluate(() => location.href),
    onboardingGatewayVisible: await page.locator("[data-mobile-auth-gateway]").count(),
    interactionText,
    postInteractionButtons,
    registrationForm,
    afterOnboardingText,
    afterOnboardingButtons,
    errors: [...new Set(errors)].slice(0, 10),
    failedResponses: [...new Set(failedResponses)].slice(0, 10),
    screenshotPath,
    nativeLanguageScreenshotPath,
    learningLanguageScreenshotPath,
    authScreenshotPath,
    loginScreenshotPath,
    registrationScreenshotPath,
  }, null, 2));
} finally {
  await browser.close();
}
