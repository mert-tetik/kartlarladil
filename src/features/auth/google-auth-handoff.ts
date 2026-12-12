const VITE_POC_BASENAME = "/_vite-poc";

export interface GoogleAuthHandoffDependencies {
  nextPath: string;
  currentHref: string;
  replaceDocument: (href: string) => void;
  replaceRouter: (href: string) => void;
}

/**
 * Completes native Google auth without leaving stale React portals behind.
 * Android's packaged Vite route is served locally by the WebView client, so a
 * same-origin document replacement reloads the local bundle, not the remote UI.
 */
export function navigateAfterNativeGoogleAuth({
  nextPath,
  currentHref,
  replaceDocument,
  replaceRouter,
}: GoogleAuthHandoffDependencies): "document" | "router" {
  const currentUrl = new URL(currentHref);
  const isPackagedViteDocument = currentUrl.pathname === VITE_POC_BASENAME
    || currentUrl.pathname.startsWith(`${VITE_POC_BASENAME}/`);

  if (!isPackagedViteDocument) {
    replaceRouter(nextPath);
    return "router";
  }

  const destination = new URL(nextPath, currentUrl.origin);
  if (destination.origin !== currentUrl.origin) {
    throw new Error("Google auth must return to the current FoxiesDeck origin.");
  }

  const localPath = destination.pathname === VITE_POC_BASENAME
    ? `${VITE_POC_BASENAME}/`
    : destination.pathname.startsWith(`${VITE_POC_BASENAME}/`)
      ? destination.pathname
      : `${VITE_POC_BASENAME}${destination.pathname}`;

  // A destination must not be able to replay the one-time OAuth callback.
  for (const callbackParameter of [
    "nativeAuthCode",
    "nativeAuthError",
    "nativeAuthNext",
    "nativeAuthErrorDescription",
  ]) {
    destination.searchParams.delete(callbackParameter);
  }

  destination.pathname = localPath;
  replaceDocument(destination.href);
  return "document";
}
