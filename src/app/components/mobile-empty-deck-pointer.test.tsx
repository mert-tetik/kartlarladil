import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileEmptyDeckPointer } from "@/app/components/mobile-empty-deck-pointer";

function setRect(element: HTMLElement, rect: Partial<DOMRect>) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    bottom: 50,
    height: 40,
    left: 120,
    right: 160,
    top: 10,
    width: 40,
    x: 120,
    y: 10,
    toJSON: () => ({}),
    ...rect,
  } as DOMRect);
}

describe("MobileEmptyDeckPointer", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("marks the draw action without capturing its pointer events", async () => {
    render(<MobileEmptyDeckPointer enabled />);

    const pointer = await screen.findByTestId("mobile-empty-deck-pointer");
    expect(pointer).toHaveClass("pointer-events-none", "absolute");
    expect(pointer).toHaveClass("empty-deck-pointer-anchor");
    expect(pointer.querySelector("img")).toHaveClass("empty-deck-pointer-image");
    expect(pointer.querySelector("img")).toHaveAttribute("src", expect.stringContaining("pointer-icon.webp"));
  });

  it("hides while the landing tutorial is open", async () => {
    const dialog = document.createElement("div");
    dialog.dataset.landingTutorial = "";
    setRect(dialog, { height: 200, width: 200 });
    document.body.append(dialog);

    render(<MobileEmptyDeckPointer enabled />);

    await waitFor(() => {
      expect(screen.queryByTestId("mobile-empty-deck-pointer")).not.toBeInTheDocument();
    });
  });

  it("keeps the pointer non-interactive under the non-modal purchase success toast", async () => {
    const toast = document.createElement("div");
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.dataset.appMessage = "success";
    toast.textContent = "Subscription activated.";
    setRect(toast, { height: 56, width: 320 });
    document.body.append(toast);

    render(<MobileEmptyDeckPointer enabled />);

    const pointer = await screen.findByTestId("mobile-empty-deck-pointer");
    expect(pointer).toHaveClass("pointer-events-none");
  });

  it("hides while any visible modal dialog is open", async () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    setRect(dialog, { height: 200, width: 200 });
    document.body.append(dialog);

    render(<MobileEmptyDeckPointer enabled />);

    await waitFor(() => {
      expect(screen.queryByTestId("mobile-empty-deck-pointer")).not.toBeInTheDocument();
    });
  });

  it("portals the production pointer above the mobile bottom bar", async () => {
    const anchor = document.createElement("div");
    setRect(anchor, { left: 230, top: 722, width: 40, height: 46 });
    document.body.append(anchor);

    const { unmount } = render(<MobileEmptyDeckPointer enabled anchorRef={{ current: anchor }} />);

    const pointer = await screen.findByTestId("mobile-empty-deck-pointer");
    expect(pointer.parentElement).toBe(document.body);
    expect(pointer).toHaveClass("fixed", "z-[80]");
    expect(pointer).toHaveStyle({ left: "225.4px", top: "744px" });

    unmount();
  });

  it("can point to a close button inside the tutorial's active modal", async () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    setRect(dialog, { height: 200, width: 200 });
    const closeButton = document.createElement("button");
    setRect(closeButton, { left: 320, top: 16, width: 48, height: 48 });
    dialog.append(closeButton);
    document.body.append(dialog);

    const { unmount } = render(
      <MobileEmptyDeckPointer
        enabled
        anchorRef={{ current: closeButton }}
        allowWithinBlockingLayer
      />,
    );

    const pointer = await screen.findByTestId("mobile-empty-deck-pointer");
    expect(pointer.parentElement).toBe(document.body);
    expect(pointer).toHaveClass("fixed", "z-[1100]");
    expect(pointer).toHaveStyle({ left: "319.4px", top: "38px" });

    unmount();
    dialog.remove();
  });
});
