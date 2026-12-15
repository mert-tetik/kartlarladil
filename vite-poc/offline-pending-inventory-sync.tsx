import { useEffect } from "react";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { isViteNetworkOnline, subscribeViteNetworkStatus } from "@/lib/vite-offline-runtime";

const RETRY_INTERVAL_MS = 20_000;

export function OfflinePendingInventorySync() {
  const syncOfflinePendingCards = useInventoryStore((state) => state.syncOfflinePendingCards);
  const cloudEnabled = useInventoryStore((state) => state.cloudEnabled);
  const cloudLoading = useInventoryStore((state) => state.cloudLoading);
  const ownerUserId = useInventoryStore((state) => state.ownerUserId);
  const pendingCount = useInventoryStore((state) =>
    state.offlinePendingCardAdds.length + state.offlinePendingCustomCards.length,
  );

  useEffect(() => {
    const syncIfOnline = () => {
      if (isViteNetworkOnline() && cloudEnabled && ownerUserId && !cloudLoading) {
        void syncOfflinePendingCards();
      }
    };
    syncIfOnline();

    const unsubscribe = subscribeViteNetworkStatus(syncIfOnline);
    const interval = window.setInterval(syncIfOnline, RETRY_INTERVAL_MS);
    const handleVisible = () => {
      if (document.visibilityState === "visible") syncIfOnline();
    };
    document.addEventListener("visibilitychange", handleVisible);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [cloudEnabled, cloudLoading, ownerUserId, pendingCount, syncOfflinePendingCards]);

  return null;
}
