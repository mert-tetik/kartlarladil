export const VITE_POC_ROUTER_BASENAME = "/_vite-poc";

type ViteRouterDestination =
  | { kind: "internal"; to: string }
  | { kind: "external"; href: string };

/**
 * RouteTransitionProvider reads an anchor's browser URL, which includes the
 * packaged Vite basename. React Router's navigate() expects the app-relative
 * route and adds that basename itself.
 */
export function resolveViteRouterDestination(
  href: string,
  currentHref: string,
  basename = VITE_POC_ROUTER_BASENAME,
): ViteRouterDestination {
  const current = new URL(currentHref);
  const destination = new URL(href, current);
  if (destination.origin !== current.origin) {
    return { kind: "external", href: destination.href };
  }

  const normalizedBasename = basename.replace(/\/$/, "") || "/";
  const pathname = destination.pathname === normalizedBasename
    ? "/"
    : destination.pathname.startsWith(`${normalizedBasename}/`)
      ? destination.pathname.slice(normalizedBasename.length)
      : destination.pathname;

  return {
    kind: "internal",
    to: `${pathname}${destination.search}${destination.hash}`,
  };
}
