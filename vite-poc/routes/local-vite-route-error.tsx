import { useEffect } from "react";
import { isRouteErrorResponse, useLocation, useRouteError } from "react-router";
import { Button } from "@/components/ui/button";

function getSafeErrorKind(error: unknown): string {
  if (isRouteErrorResponse(error)) return `http_${error.status}`;
  return error instanceof Error ? "runtime_error" : "unknown_error";
}

export function LocalViteRouteErrorBoundary({ onRetry }: { onRetry?: () => void } = {}) {
  const error = useRouteError();
  const location = useLocation();
  const errorKind = getSafeErrorKind(error);

  useEffect(() => {
    console.error(
      "[FoxiesDeck Android] Local route failed; remote UI fallback is disabled.",
      { path: location.pathname, kind: errorKind },
    );
  }, [errorKind, location.pathname]);

  return (
    <main
      className="flex min-h-dvh items-center justify-center bg-background px-6 text-center text-foreground"
      data-local-vite-route-error
      role="alert"
    >
      <section className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-semibold">This screen could not be loaded</h1>
        <p className="text-sm text-foreground-secondary">
          A local app screen failed to open. Your saved data has not been changed.
        </p>
        <Button onClick={onRetry ?? (() => window.location.reload())}>
          Retry
        </Button>
      </section>
    </main>
  );
}
