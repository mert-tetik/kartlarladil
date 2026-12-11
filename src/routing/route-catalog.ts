import catalog from "./route-catalog.json";

export type AppRouteStatus = "pending" | "review" | "excluded" | "verified";

export interface AppRouteDefinition {
  path: string;
  routerPath: string;
  feature: string;
  status: AppRouteStatus;
  reason?: string;
}

export const APP_ROUTE_CATALOG = catalog.routes as AppRouteDefinition[];

export function getAppRoute(path: string): AppRouteDefinition | undefined {
  return APP_ROUTE_CATALOG.find((route) => route.path === path);
}

export function getRoutesForFeature(feature: string): AppRouteDefinition[] {
  return APP_ROUTE_CATALOG.filter((route) => route.feature === feature);
}
