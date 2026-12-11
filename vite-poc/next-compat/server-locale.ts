import { DEFAULT_LOCALE } from "@/i18n/config";

export async function getServerLocale() {
  return DEFAULT_LOCALE;
}

export async function getServerTextDirection() {
  return "ltr" as const;
}
