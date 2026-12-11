const MOBILE_AUTH_GATEWAY_SELECTOR = "[data-mobile-auth-gateway]";

/**
 * Runs non-critical landing work only after the mobile intro/auth gateway has
 * left the DOM. The gateway owns its exit animation, so waiting for removal
 * avoids starting large image downloads underneath the first-launch flow.
 */
export function runAfterMobileAuthGatewayDismissed(callback: () => void): () => void {
  if (typeof document === "undefined") return () => undefined;

  if (!document.querySelector(MOBILE_AUTH_GATEWAY_SELECTOR)) {
    callback();
    return () => undefined;
  }

  const root = document.documentElement;
  if (!root || typeof MutationObserver === "undefined") return () => undefined;

  let active = true;
  const observer = new MutationObserver(() => {
    if (!active || document.querySelector(MOBILE_AUTH_GATEWAY_SELECTOR)) return;

    observer.disconnect();
    callback();
  });

  observer.observe(root, { childList: true, subtree: true });

  return () => {
    active = false;
    observer.disconnect();
  };
}
