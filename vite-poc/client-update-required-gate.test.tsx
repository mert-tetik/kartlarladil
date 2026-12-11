import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportClientUpdateRequired } from "./compat/client-update-required";
import { ClientUpdateRequiredGate } from "./client-update-required-gate";

vi.mock("@/i18n/locale-provider", () => ({
  useT: () => (key: string, values?: Record<string, string | number>) =>
    key === "mobileUpdate.required.description"
      ? `Update to version ${values?.minimumVersionCode} or later.`
      : key,
}));

describe("ClientUpdateRequiredGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stays absent normally and presents a blocking Play Store update action after a 426 policy", () => {
    render(<ClientUpdateRequiredGate />);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    act(() => {
      reportClientUpdateRequired({ currentVersionCode: 204, minimumVersionCode: 205 });
    });

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "mobileUpdate.required.title" })).toBeInTheDocument();
    expect(screen.getByText("Update to version 205 or later.")).toBeInTheDocument();
    const updateLink = screen.getByRole("link", { name: "mobileUpdate.required.action" });
    expect(updateLink).toHaveAttribute(
      "href",
      "https://play.google.com/store/apps/details?id=com.LigidTools.Glidecore",
    );
    expect(updateLink).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Tab" });
    expect(updateLink).toHaveFocus();
  });
});
