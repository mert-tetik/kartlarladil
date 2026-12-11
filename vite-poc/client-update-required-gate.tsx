import { useEffect, useRef, useSyncExternalStore, type KeyboardEvent } from "react";
import { Download } from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { TWA_PLAY_STORE_URL } from "@/features/install-app/android-app-links";
import {
  getClientUpdateRequirement,
  subscribeToClientUpdateRequirement,
} from "./compat/client-update-required";

export function ClientUpdateRequiredGate() {
  const t = useT();
  const updateLinkRef = useRef<HTMLAnchorElement>(null);
  const requirement = useSyncExternalStore(
    subscribeToClientUpdateRequirement,
    getClientUpdateRequirement,
    () => null,
  );

  useEffect(() => {
    if (requirement) updateLinkRef.current?.focus({ preventScroll: true });
  }, [requirement]);

  function keepFocusInsideGate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      updateLinkRef.current?.focus();
    }
  }

  return requirement ? (
    <div
      className="fixed inset-0 z-[10000] grid place-items-center bg-black/75 px-5 py-8"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="client-update-required-title"
      aria-describedby="client-update-required-description"
      onKeyDown={keepFocusInsideGate}
    >
      <section className="w-full max-w-sm rounded-xl border border-border bg-background p-6 text-foreground shadow-sm">
        <div className="mb-4 flex size-11 items-center justify-center rounded-lg bg-brand/10 text-brand">
          <Download aria-hidden="true" className="size-5" />
        </div>
        <h1 id="client-update-required-title" className="text-xl font-semibold">
          {t("mobileUpdate.required.title")}
        </h1>
        <p id="client-update-required-description" className="mt-2 text-sm leading-6 text-muted-foreground">
          {t("mobileUpdate.required.description", { minimumVersionCode: requirement.minimumVersionCode })}
        </p>
        <a
          ref={updateLinkRef}
          className="mt-6 flex min-h-12 w-full items-center justify-center rounded-lg bg-brand px-4 py-3 text-center font-semibold text-brand-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          href={TWA_PLAY_STORE_URL}
        >
          {t("mobileUpdate.required.action")}
        </a>
      </section>
    </div>
  ) : null;
}
