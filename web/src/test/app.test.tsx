import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../app";

describe("preview workspace", () => {
  it("submits the header search to the order list", async () => {
    window.history.replaceState({}, "", "/");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Explore the design" }));
    fireEvent.change(screen.getByLabelText("Search orders"), {
      target: { value: "10487" },
    });
    fireEvent.submit(screen.getByRole("search"));
    expect(
      await screen.findByRole("link", { name: "#10487" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "#10488" }),
    ).not.toBeInTheDocument();
  });
  it("has an explicit synthetic preview and preserves guarded actions", async () => {
    window.history.replaceState({}, "", "/");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Explore the design" }));
    expect(
      await screen.findByRole("heading", {
        name: "A clear view. A better day.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Synthetic preview")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "#10488" }));
    expect(
      await screen.findByRole("button", { name: "Approve dispatch" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Screenshots alone never verify payment."),
    ).toBeInTheDocument();
  });
  it("switches Urdu direction and navigation labels", async () => {
    window.history.replaceState({}, "", "/");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Explore the design" }));
    const languageButton = screen.getByRole("button", {
      name: /Switch to Urdu/,
    });
    expect(languageButton).toHaveAccessibleName(/^اردو/);
    fireEvent.click(languageButton);
    await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
    expect(screen.getByRole("link", { name: /SellerOS/ })).toHaveTextContent(
      "SellerOS",
    );
    expect(screen.getByRole("link", { name: "آج" })).toBeInTheDocument();
  });
  it("clears the workspace on sign-out", async () => {
    window.history.replaceState({}, "", "/");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Explore the design" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      await screen.findByRole("heading", { name: "Sign in to your workspace" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Synthetic preview")).not.toBeInTheDocument();
  });
  it("provides Urdu names for owner-policy form controls in RTL", async () => {
    window.history.replaceState({}, "", "/");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Explore the design" }));
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    const languageButton = screen.getByRole("button", {
      name: /Switch to Urdu/,
    });
    expect(languageButton).toHaveAccessibleName(/^اردو/);
    fireEvent.click(languageButton);
    await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
    expect(
      screen.getByRole("heading", { name: "کاروباری پالیسی" }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("مرچنٹ ریکارڈ ملانے کی مدت (سیکنڈ)"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "کاروباری پالیسی محفوظ کریں" }),
    ).toBeDisabled();
  });
  it("links the menu control to navigation and closes it even for the current route", () => {
    window.history.replaceState({}, "", "/");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Explore the design" }));
    const toggle = screen.getByRole("button", { name: "Open navigation" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(
      document.getElementById(toggle.getAttribute("aria-controls")!),
    ).toContainElement(screen.getByRole("link", { name: "Today" }));
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("link", { name: "Today" }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
  it("keeps the inventory scroll region keyboard reachable and edit names localized", async () => {
    window.history.replaceState({}, "", "/");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Explore the design" }));
    fireEvent.click(screen.getByRole("link", { name: "Inventory" }));
    expect(
      await screen.findByRole("region", { name: "Inventory" }),
    ).toHaveAttribute("tabindex", "0");
    fireEvent.click(screen.getByRole("button", { name: /Switch to Urdu/ }));
    const editButtons = await screen.findAllByRole("button", {
      name: /^ترمیم /,
    });
    expect(editButtons).toHaveLength(3);
    for (const button of editButtons) {
      expect(button).toHaveTextContent("ترمیم");
      expect(button).toBeDisabled();
    }
  });
});
