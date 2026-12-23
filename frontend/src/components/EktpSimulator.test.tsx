import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EktpSimulator } from "./EktpSimulator";

describe("EktpSimulator", () => {
  it("renders dummy e-KTP simulator at 50% split by default", () => {
    render(<EktpSimulator />);

    expect(screen.getByText("Simulator Proteksi e-KTP")).toBeInTheDocument();
    expect(screen.getAllByText("3174 0000 0000 0001").length).toBeGreaterThan(0);

    const slider = screen.getByRole("slider", {
      name: "Geser perbandingan e-KTP mentah dan terproteksi",
    });
    expect(slider).toHaveAttribute("aria-valuenow", "50");
    expect(screen.getByTestId("ektp-raw-layer")).toHaveStyle({
      clipPath: "inset(0 50% 0 0)",
    });
  });

  it("updates split position and clipPath via keyboard arrow, Home, and End keys", () => {
    render(<EktpSimulator />);

    const slider = screen.getByRole("slider", {
      name: "Geser perbandingan e-KTP mentah dan terproteksi",
    });

    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider).toHaveAttribute("aria-valuenow", "45");
    expect(screen.getByTestId("ektp-raw-layer")).toHaveStyle({
      clipPath: "inset(0 55% 0 0)",
    });

    fireEvent.keyDown(slider, { key: "Home" });
    expect(slider).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByTestId("ektp-raw-layer")).toHaveStyle({
      clipPath: "inset(0 100% 0 0)",
    });

    fireEvent.keyDown(slider, { key: "End" });
    expect(slider).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByTestId("ektp-raw-layer")).toHaveStyle({
      clipPath: "inset(0 0% 0 0)",
    });
  });

  it("allows pausing and resuming the auto-sweep animation", () => {
    render(<EktpSimulator />);

    const toggleBtn = screen.getByRole("button", {
      name: "Jeda gerak otomatis simulator",
    });
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
    expect(toggleBtn).toHaveAccessibleName("Putar gerak otomatis simulator");
  });
});
