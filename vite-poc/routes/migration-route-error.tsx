import { useLocation } from "react-router";

export function MigrationRouteError() {
  const location = useLocation();
  console.error("[FoxiesDeck Android] Requested local route has not been migrated yet.", location.pathname);

  return (
    <main
      className="flex min-h-dvh items-center justify-center bg-background px-6 text-center text-foreground"
      data-local-route-migration-error
      role="alert"
    >
      <p>This screen is not available in this local app build yet. No remote page was opened.</p>
    </main>
  );
}

export function NotFoundRoute() {
  const location = useLocation();
  console.error("[FoxiesDeck Android] Unknown local route.", location.pathname);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 text-center text-foreground" role="alert">
      <p>This local route does not exist.</p>
    </main>
  );
}
