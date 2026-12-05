import type { Metadata } from "next";
import { requireAuthUser } from "@/features/auth/auth-session";
import { createTranslator } from "@/i18n/dictionaries";
import { getServerLocale } from "@/i18n/server";
import { buildMetadata } from "@/lib/seo/metadata";
import { ImageTranslatePageClient } from "@/features/cards/components/image-translate-page-client";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = createTranslator(locale);

  return buildMetadata({
    locale,
    title: t("imageTranslate.title"),
    description: t("imageTranslate.description"),
    pathname: "/image-translate",
    noIndex: true,
  });
}

export default async function ImageTranslatePage() {
  await requireAuthUser("/image-translate");
  return <ImageTranslatePageClient />;
}
