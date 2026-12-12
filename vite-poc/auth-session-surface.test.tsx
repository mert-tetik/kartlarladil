import { useState } from "react";
import { createPortal } from "react-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getMobileNavbarBackOverride, setMobileNavbarBackOverride } from "@/components/mobile-navbar-back";
import { useTutorialStore } from "@/features/tutorial/tutorial-store";
import { AuthSessionSurface } from "./auth-session-surface";

function AppOwnedMenu() {
  const [open, setOpen] = useState(false);

  return <>
    <button type="button" onClick={() => setOpen(true)}>Open menu</button>
    {open ? createPortal(
      <div role="dialog" aria-label="Old session menu">
        <button type="button" data-mobile-back-close onClick={() => setOpen(false)}>Close menu</button>
      </div>,
      document.body,
    ) : null}
  </>;
}

describe("AuthSessionSurface", () => {
  it("removes an Android Back closable portal when Google establishes a user session", () => {
    useTutorialStore.setState({ active: true, completed: false, introSeen: false, step: 1 });
    const view = render(<AuthSessionSurface userId={null}><AppOwnedMenu /></AuthSessionSurface>);
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("dialog", { name: "Old session menu" })).toBeInTheDocument();

    view.rerender(<AuthSessionSurface userId="signed-in-user"><AppOwnedMenu /></AuthSessionSurface>);

    expect(screen.queryByRole("dialog", { name: "Old session menu" })).not.toBeInTheDocument();
    expect(useTutorialStore.getState().active).toBe(true);
    expect(useTutorialStore.getState().step).toBe(1);
    useTutorialStore.getState().reset();
  });

  it("synchronously clears document-wide back and transition state on auth handoff", () => {
    const view = render(<AuthSessionSurface userId={null}><AppOwnedMenu /></AuthSessionSurface>);
    setMobileNavbarBackOverride(true);
    document.documentElement.dataset.routeTransition = "covering";
    document.documentElement.dataset.learnLeaderboardOverlayOpen = "true";
    document.documentElement.setAttribute("data-quiz-flow-reverse-transition", "true");

    view.rerender(<AuthSessionSurface userId="signed-in-user"><AppOwnedMenu /></AuthSessionSurface>);

    expect(getMobileNavbarBackOverride()).toBe(false);
    expect(document.documentElement.dataset.routeTransition).toBeUndefined();
    expect(document.documentElement.dataset.learnLeaderboardOverlayOpen).toBeUndefined();
    expect(document.documentElement.hasAttribute("data-quiz-flow-reverse-transition")).toBe(false);
  });
});
