import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuthSession } from "@/features/auth/auth-client";
import { DEFAULT_AUTH_REDIRECT, getSafeNextPath } from "@/features/auth/auth-redirects";

export function AuthRequiredRoute({ children }: { children: ReactNode }) {
  const { user, isSessionReady } = useAuthSession();
  const location = useLocation();

  if (!isSessionReady) {
    return null;
  }

  if (!user) {
    const requestedPath = `${location.pathname}${location.search}${location.hash}`;
    const nextPath = getSafeNextPath(requestedPath, DEFAULT_AUTH_REDIRECT);

    return <Navigate replace to={`/register?next=${encodeURIComponent(nextPath)}`} />;
  }

  return children;
}
