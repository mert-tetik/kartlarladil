/**
 * The APK's Vite app is already a versioned local bundle, so an old root-scope
 * Next/Workbox worker must not substitute stale HTML or chunks. We unregister
 * same-origin workers but deliberately preserve Cache Storage, localStorage,
 * Supabase auth storage, and the offline inventory's IndexedDB.
 */
interface LegacyServiceWorkerRegistration {
  scope: string;
  unregister(): Promise<boolean>;
}

interface LegacyServiceWorkerContainer {
  getRegistrations(): Promise<LegacyServiceWorkerRegistration[]>;
}

export async function retireLegacyServiceWorkers(
  container?: LegacyServiceWorkerContainer,
  preservedScope?: string,
): Promise<number> {
  if (typeof navigator === "undefined") return 0;
  const serviceWorkerContainer = container ?? navigator.serviceWorker as unknown as LegacyServiceWorkerContainer;
  if (!serviceWorkerContainer) return 0;

  try {
    const registrations = await serviceWorkerContainer.getRegistrations();
    const legacyRegistrations = registrations.filter((registration) => registration.scope !== preservedScope);
    const results = await Promise.all(legacyRegistrations.map((registration) => registration.unregister()));
    const retiredCount = results.filter(Boolean).length;
    if (retiredCount > 0) {
      console.info(`[FoxiesDeck Android] Retired ${retiredCount} legacy service worker registration(s); user storage was preserved.`);
    }
    return retiredCount;
  } catch (error) {
    console.warn("[FoxiesDeck Android] Could not retire a legacy service worker; continuing with the packaged local UI.", error);
    return 0;
  }
}
