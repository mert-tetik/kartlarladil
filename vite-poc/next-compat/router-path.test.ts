import { describe, expect, it } from "vitest";
import { resolveViteRouterDestination } from "./router-path";

const currentHref = "https://www.foxiesdeck.com/_vite-poc/card-draw";

describe("Vite router destination compatibility", () => {
  it("keeps app-relative paths ready for React Router's basename", () => {
    expect(resolveViteRouterDestination("/my-cards", currentHref)).toEqual({
      kind: "internal",
      to: "/my-cards",
    });
  });

  it("removes the packaged basename from browser URLs before router navigation", () => {
    expect(resolveViteRouterDestination(
      "https://www.foxiesdeck.com/_vite-poc/my-cards?filter=learned#cards",
      currentHref,
    )).toEqual({
      kind: "internal",
      to: "/my-cards?filter=learned#cards",
    });
  });

  it("does not strip similarly prefixed application routes", () => {
    expect(resolveViteRouterDestination("/_vite-poc-old/page", currentHref)).toEqual({
      kind: "internal",
      to: "/_vite-poc-old/page",
    });
  });

  it("keeps external destinations outside the local router", () => {
    expect(resolveViteRouterDestination("https://support.example.org/help", currentHref)).toEqual({
      kind: "external",
      href: "https://support.example.org/help",
    });
  });
});
