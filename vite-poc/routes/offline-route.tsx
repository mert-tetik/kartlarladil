import { Navigate } from "react-router";

export function OfflineRoute() {
  // The Vite client always returns to the local landing UI instead of showing
  // the legacy standalone offline screen.
  return <Navigate to="/" replace />;
}
