import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "@/i18n/dictionaries";
import type { LocaleCode } from "@/types/domain";

const locales = Object.keys(DICTIONARIES) as LocaleCode[];

describe("mobile navigation labels", () => {
  it("localizes the Ask tab in every supported UI language", () => {
    for (const locale of locales) {
      const label = DICTIONARIES[locale]["nav.askShort"];
      expect(label.trim(), `${locale} nav.askShort`).not.toBe("");
      if (locale !== "en") {
        expect(label, `${locale} should not fall back to English`).not.toBe("Ask");
      }
    }

    expect(DICTIONARIES.tr["nav.askShort"]).toBe("Sor");
    expect(DICTIONARIES.ja["nav.askShort"]).toBe("質問");
  });
});
