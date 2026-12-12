const VITE_POC_BASENAME = "/_vite-poc";

export interface GoogleAuthHandoffDependencies {
  nextPath: string;
  currentHref: string;
  navigateWithinApp?: (href: string, options?: { replace?: boolean }) => void;
  replaceRouter: (href: string) => void;
}

/**
 * Completes native Google auth through the same local router handoff as
 * password sign-in. Replacing the current history entry also removes the
 * one-time callback URL, preventing Android Back from replaying its code.
 */
export function navigateAfterNativeGoogleAuth({
  nextPath,
  currentHref,
  navigateWithinApp,
  replaceRouter,
}: GoogleAuthHandoffDependencies): "router" {
  const currentUrl = new URL(currentHref);
  const isPackagedViteDocument = currentUrl.pathname === VITE_POC_BASENAME
    || currentUrl.pathname.startsWith(`${VITE_POC_BASENAME}/`);

  if (!isPackagedViteDocument || !navigateWithinApp) {
    replaceRouter(nextPath);
    return "router";
  }

  const destination = new URL(nextPath, currentUrl.origin);
  if (destination.origin !== currentUrl.origin) {
    throw new Error("Google auth must return to the current FoxiesDeck origin.");
  }

  const localPath = destination.pathname === VITE_POC_BASENAME
    ? "/"
    : destination.pathname.startsWith(`${VITE_POC_BASENAME}/`)
      ? destination.pathname.slice(VITE_POC_BASENAME.length)
      : destination.pathname;

  // A destination must not be able to replay the one-time OAuth callback.
  for (const callbackParameter of [
    "nativeAuthCode",
    "nativeAuthError",
    "nativeAuthNext",
    "nativeAuthErrorDescription",
  ]) {
    destination.searchParams.delete(callbackParameter);
  }

  navigateWithinApp(`${localPath}${destination.search}${destination.hash}`, { replace: true });
  return "router";
}
