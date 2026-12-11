import { afterEach, describe, expect, it, vi } from "vitest";
import { runAfterMobileAuthGatewayDismissed } from "./mobile-auth-gateway-visibility";

afterEach(() => {
  document.body.replaceChildren();
});

describe("runAfterMobileAuthGatewayDismissed", () => {
  it("runs immediately when the gateway is not mounted", () => {
    const callback = vi.fn();

    runAfterMobileAuthGatewayDismissed(callback);

    expect(callback).toHaveBeenCalledOnce();
  });

  it("waits for the gateway exit animation to remove its shell", async () => {
    const gateway = document.createElement("div");
    gateway.setAttribute("data-mobile-auth-gateway", "");
    document.body.append(gateway);
    const callback = vi.fn();

    runAfterMobileAuthGatewayDismissed(callback);

    expect(callback).not.toHaveBeenCalled();
    gateway.remove();

    await vi.waitFor(() => expect(callback).toHaveBeenCalledOnce());
  });

  it("does not run after the owning component cancels the deferred work", async () => {
    const gateway = document.createElement("div");
    gateway.setAttribute("data-mobile-auth-gateway", "");
    document.body.append(gateway);
    const callback = vi.fn();
    const cancel = runAfterMobileAuthGatewayDismissed(callback);

    cancel();
    gateway.remove();
    await Promise.resolve();

    expect(callback).not.toHaveBeenCalled();
  });
});
