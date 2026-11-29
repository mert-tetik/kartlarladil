import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NativeAppLaunchContentGate } from "@/features/auth/components/native-app-launch-content-gate";

describe("NativeAppLaunchContentGate", () => {
  afterEach(() => cleanup());

  it("renders the local shell while native Auth restoration is pending", () => {
    render(
      <NativeAppLaunchContentGate enabled>
        <main>Landing page</main>
      </NativeAppLaunchContentGate>,
    );

    expect(screen.getByText("Landing page")).toBeInTheDocument();
  });

  it("does not decide account-owned visibility itself", () => {
    render(
      <NativeAppLaunchContentGate enabled>
        <main>Landing page</main>
      </NativeAppLaunchContentGate>,
    );

    expect(screen.getByText("Landing page")).toBeInTheDocument();
  });

  it("does not change regular website landing rendering", () => {
    render(
      <NativeAppLaunchContentGate enabled={false}>
        <main>Landing page</main>
      </NativeAppLaunchContentGate>,
    );

    expect(screen.getByText("Landing page")).toBeInTheDocument();
  });
});
