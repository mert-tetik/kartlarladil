import { useMemo } from "react";
import {
  useLocation,
  useNavigate,
  useParams as useReactRouterParams,
  useRevalidator,
  useSearchParams as useReactRouterSearchParams,
} from "react-router";
import { navigateWithinPoc } from "../compat/http";
import { resolveViteRouterDestination } from "./router-path";

const REFRESH_EVENT = "foxiesdeck:router-refresh";

export function usePathname() {
  const pathname = useLocation().pathname;
  return pathname === "/native-launch" ? "/" : pathname;
}

export function useSearchParams() {
  const [searchParams] = useReactRouterSearchParams();
  return searchParams;
}

export function useParams<RecordType extends Record<string, string | string[]>>(): RecordType {
  return useReactRouterParams() as RecordType;
}

export function useSelectedLayoutSegment() {
  return usePathname().split("/").filter(Boolean)[0] ?? null;
}

export function useSelectedLayoutSegments() {
  return usePathname().split("/").filter(Boolean);
}

export function useRouter() {
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();

  return useMemo(() => {
    function navigateTo(href: string, replace = false) {
      const destination = resolveViteRouterDestination(href, window.location.href);
      if (destination.kind === "external") {
        window.location.assign(destination.href);
        return;
      }
      navigate(destination.to, { replace });
    }

    return {
      push: (href: string) => navigateTo(href),
      replace: (href: string) => navigateTo(href, true),
      back: () => navigate(-1),
      forward: () => navigate(1),
      refresh: () => {
        revalidate();
        window.dispatchEvent(new Event(REFRESH_EVENT));
      },
      prefetch: () => undefined,
    };
  }, [navigate, revalidate]);
}

export function redirect(href: string): never {
  const destination = new URL(href, window.location.href);
  if (destination.origin !== window.location.origin) {
    if (destination.protocol !== "https:") {
      throw new Error("External local-app redirects must use HTTPS.");
    }
    window.location.assign(destination.href);
    throw new Error("VitePocNavigationRedirect");
  }

  navigateWithinPoc(`${destination.pathname}${destination.search}${destination.hash}`, { replace: true });
  throw new Error("VitePocNavigationRedirect");
}

export function notFound(): never {
  throw new Error("VitePocRouteNotFound");
}
