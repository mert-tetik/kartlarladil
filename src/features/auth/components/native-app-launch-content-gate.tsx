"use client";

import type { ReactNode } from "react";

export function NativeAppLaunchContentGate({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  // Native startup is local-first. The child decides which account-owned
  // state is identity-safe; this shell must not block the whole app on Auth.
  // `enabled` remains part of the API so call sites keep their existing shape.
  void enabled;
  return children;
}
