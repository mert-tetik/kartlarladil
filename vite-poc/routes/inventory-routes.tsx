import { PageHeader } from "@/components/page-header";
import { InventoryDashboard } from "@/features/inventory/components/inventory-dashboard";
import { useT } from "@/i18n/locale-provider";
import { AuthRequiredRoute } from "./auth-required-route";

export function MyCardsRoute() {
  return (
    <AuthRequiredRoute>
      <section
        className="animate-screen-pop mx-auto flex min-h-[calc(100dvh-4rem)] max-w-7xl flex-col px-4 py-10 max-lg:h-[calc(100dvh-8rem)] max-lg:min-h-0 max-lg:px-4 max-lg:pt-4 max-lg:pb-0 sm:px-6 lg:px-8"
        data-my-cards-page
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <InventoryDashboard showHeader />
        </div>
      </section>
    </AuthRequiredRoute>
  );
}

export function LearnedCardsRoute() {
  const t = useT();

  return (
    <AuthRequiredRoute>
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <PageHeader title={t("page.learned.title")} description={t("page.learned.description")} />
        <div className="mt-8">
          <InventoryDashboard learnedOnly />
        </div>
      </section>
    </AuthRequiredRoute>
  );
}
