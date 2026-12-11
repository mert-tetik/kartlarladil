import { lazy, Suspense } from "react";
import { createBrowserRouter, Outlet, useLocation, type RouteObject } from "react-router";
import { APP_ROUTE_CATALOG } from "@/routing/route-catalog";
import type { LocaleCode } from "@/types/domain";
import { EntryRoute } from "./routes/entry-route";
import { LocalViteRouteErrorBoundary } from "./routes/local-vite-route-error";
import { VitePocAppShell } from "./shell";
import { registerLocalNavigator } from "./compat/http";

const AuthenticatedApp = lazy(() =>
  import("./authenticated-app").then((module) => ({ default: module.VitePocAuthenticatedApp })),
);

const MIGRATED_ROUTE_LOADERS: Record<string, RouteObject["lazy"]> = {
  "/": () => import("./routes/landing-route").then(({ LandingRoute }) => ({ Component: LandingRoute })),
  "/native-launch": () => import("./routes/landing-route").then(({ LandingRoute }) => ({ Component: LandingRoute })),
  "/offline": () => import("./routes/offline-route").then(({ OfflineRoute }) => ({ Component: OfflineRoute })),
  "/~offline": () => import("./routes/offline-route").then(({ OfflineRoute }) => ({ Component: OfflineRoute })),
  "/account/settings": () => import("./routes/account-routes").then(({ AccountSettingsRoute }) => ({ Component: AccountSettingsRoute })),
  "/account/subscription": () => import("./routes/account-routes").then(({ AccountSubscriptionRoute }) => ({ Component: AccountSubscriptionRoute })),
  "/account/update-password": () => import("./routes/auth-page-routes").then(({ UpdatePasswordRoute }) => ({ Component: UpdatePasswordRoute })),
  "/ai-practice": () => import("./routes/ai-practice-routes").then(({ AiPracticeIndexRoute }) => ({ Component: AiPracticeIndexRoute })),
  "/ai-practice/[language]": () => import("./routes/ai-practice-routes").then(({ AiPracticeTierRoute }) => ({ Component: AiPracticeTierRoute })),
  "/ai-practice/[language]/character": () => import("./routes/ai-practice-routes").then(({ AiPracticeCharacterRoute }) => ({ Component: AiPracticeCharacterRoute })),
  "/ai-practice/[language]/[character]": () => import("./routes/ai-practice-routes").then(({ AiPracticeChatRoute }) => ({ Component: AiPracticeChatRoute })),
  "/auth/recovery": () => import("./routes/auth-page-routes").then(({ AuthRecoveryRoute }) => ({ Component: AuthRecoveryRoute })),
  "/card-draw": () => import("./routes/card-draw-route").then(({ CardDrawRoute }) => ({ Component: CardDrawRoute })),
  "/contact": () => import("./routes/contact-route").then(({ ContactRoute }) => ({ Component: ContactRoute })),
  "/cookies": () => import("./routes/legal-routes").then(({ LegalRoute }) => ({ Component: () => <LegalRoute section="cookies" /> })),
  "/create-card": () => import("./routes/create-card-route").then(({ CreateCardRoute }) => ({ Component: CreateCardRoute })),
  "/ask": () => import("./routes/ask-routes").then(({ AskIndexRoute }) => ({ Component: AskIndexRoute })),
  "/ask/[language]": () => import("./routes/ask-routes").then(({ AskLanguageRoute }) => ({ Component: AskLanguageRoute })),
  "/daily-streak": () => import("./routes/activity-routes").then(({ DailyStreakRoute }) => ({ Component: DailyStreakRoute })),
  "/games": () => import("./routes/games-list-route").then(({ GamesListRoute }) => ({ Component: GamesListRoute })),
  "/games/memory": () => import("./routes/game-board-routes").then(({ MemoryGameRoute }) => ({ Component: MemoryGameRoute })),
  "/games/word-challenge": () => import("./routes/game-board-routes").then(({ WordChallengeRoute }) => ({ Component: WordChallengeRoute })),
  "/games/word-match": () => import("./routes/game-board-routes").then(({ WordMatchRoute }) => ({ Component: WordMatchRoute })),
  "/image-translate": () => import("./routes/activity-routes").then(({ ImageTranslateRoute }) => ({ Component: ImageTranslateRoute })),
  "/learn": () => import("./routes/learn-route").then(({ LearnRoute }) => ({ Component: LearnRoute })),
  "/leaderboard": () => import("./routes/activity-routes").then(({ LeaderboardRoute }) => ({ Component: LeaderboardRoute })),
  "/learned": () => import("./routes/inventory-routes").then(({ LearnedCardsRoute }) => ({ Component: LearnedCardsRoute })),
  "/missions": () => import("./routes/activity-routes").then(({ MissionsRoute }) => ({ Component: MissionsRoute })),
  "/my-cards": () => import("./routes/inventory-routes").then(({ MyCardsRoute }) => ({ Component: MyCardsRoute })),
  "/pricing": () => import("./routes/pricing-route").then(({ PricingRoute }) => ({ Component: PricingRoute })),
  "/profile": () => import("./routes/profile-route").then(({ ProfileRoute }) => ({ Component: ProfileRoute })),
  "/privacy": () => import("./routes/legal-routes").then(({ LegalRoute }) => ({ Component: () => <LegalRoute section="privacy" /> })),
  "/refund": () => import("./routes/legal-routes").then(({ LegalRoute }) => ({ Component: () => <LegalRoute section="refund" /> })),
  "/reset-password": () => import("./routes/auth-page-routes").then(({ ResetPasswordRoute }) => ({ Component: ResetPasswordRoute })),
  "/subscriptions": () => import("./routes/legal-routes").then(({ LegalRoute }) => ({ Component: () => <LegalRoute section="subscriptions" /> })),
  "/terms": () => import("./routes/legal-routes").then(({ LegalRoute }) => ({ Component: () => <LegalRoute section="terms" /> })),
};

const AUTH_GATEWAY_PATHS = new Set([
  "/",
  "/native-launch",
  "/login",
  "/register",
  "/register/preferences",
  "/auth/callback",
]);

const GATEWAY_ONLY_PATHS = new Set([
  "/login",
  "/register",
  "/register/preferences",
  "/auth/callback",
]);

interface VitePocRouterOptions {
  locale: LocaleCode;
  onboardingCountryCode: string | null;
  initialTheme: string;
  initialSessionReady: boolean;
}

function AppShellRoute({ options }: { options: VitePocRouterOptions }) {
  const location = useLocation();
  const isGatewayPath = AUTH_GATEWAY_PATHS.has(location.pathname);
  const isGatewayOnlyPath = GATEWAY_ONLY_PATHS.has(location.pathname);

  return (
    <VitePocAppShell
      {...options}
      showAuthGateway={isGatewayPath}
    >
      {isGatewayOnlyPath ? (
        <Outlet />
      ) : (
        <Suspense fallback={null}>
          <AuthenticatedApp>
            <Outlet />
          </AuthenticatedApp>
        </Suspense>
      )}
    </VitePocAppShell>
  );
}

export function createVitePocRouter(options: VitePocRouterOptions) {
  const children: RouteObject[] = [];

  for (const route of APP_ROUTE_CATALOG) {
    if (route.status === "excluded") continue;
    if (route.path === "/") {
      const rootLoader = MIGRATED_ROUTE_LOADERS[route.path];
      children.push(rootLoader ? { index: true, lazy: rootLoader } : { index: true, element: <EntryRoute /> });
      continue;
    }

    const path = route.routerPath.replace(/^\//, "");
    const isGatewayOnlyRoute = GATEWAY_ONLY_PATHS.has(route.path);
    if (isGatewayOnlyRoute) {
      children.push({ path, element: <EntryRoute /> });
    } else if (MIGRATED_ROUTE_LOADERS[route.path]) {
      children.push({ path, lazy: MIGRATED_ROUTE_LOADERS[route.path] });
    } else {
      children.push({
        path,
        lazy: () => import("./routes/migration-route-error").then(({ MigrationRouteError }) => ({
          Component: MigrationRouteError,
        })),
      });
    }
  }

  children.push({ path: "auth/callback", element: <EntryRoute /> });
  children.push({ path: "*", lazy: () => import("./routes/migration-route-error").then((module) => ({ Component: module.NotFoundRoute })) });

  const router = createBrowserRouter([
    {
      element: <AppShellRoute options={options} />,
      errorElement: <LocalViteRouteErrorBoundary />,
      children,
    },
  ], {
    basename: "/_vite-poc",
  });

  registerLocalNavigator((path, navigationOptions) => {
    void router.navigate(path, navigationOptions);
  });

  return router;
}
