import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BuyOfferFields, type BuyOfferValues } from "./BuyOfferFields";

function Form({ initial = { singlesMarket: "100", singlesOffer: "60", bulkMarket: "50", bulkOffer: "10" } }: { initial?: BuyOfferValues }) {
  const [values, setValues] = useState(initial);
  return <BuyOfferFields values={values} onChange={setValues} />;
}

describe("separate singles and bulk offers", () => {
  it("totals both categories using the weighted overall percentage", () => {
    render(<Form />);
    const totals = within(screen.getByLabelText("Combined offer totals"));
    expect(totals.getByText("$150.00")).toBeInTheDocument();
    expect(totals.getByText("$70.00")).toBeInTheDocument();
    expect(totals.getByText("46.67%")).toBeInTheDocument();
    expect(screen.getByLabelText("Singles offer percentage")).toHaveValue(60);
    expect(screen.getByLabelText("Bulk offer percentage")).toHaveValue(20);
  });

  it("applies each percentage only to its own category and supports cash-driven edits", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.clear(screen.getByLabelText("Singles offer percentage"));
    await user.type(screen.getByLabelText("Singles offer percentage"), "75");
    expect(screen.getByLabelText("Singles cash offer")).toHaveValue(75);
    expect(screen.getByLabelText("Bulk cash offer")).toHaveValue(10);
    await user.clear(screen.getByLabelText("Bulk cash offer"));
    await user.type(screen.getByLabelText("Bulk cash offer"), "25");
    expect(screen.getByLabelText("Bulk offer percentage")).toHaveValue(50);
    expect(screen.getByText("$100.00")).toBeInTheDocument();
    expect(screen.getByText("66.67%")).toBeInTheDocument();
  });

  it("preserves independent rates when market values change", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.clear(screen.getByLabelText("Singles market value"));
    await user.type(screen.getByLabelText("Singles market value"), "200");
    expect(screen.getByLabelText("Singles cash offer")).toHaveValue(120);
    expect(screen.getByLabelText("Bulk cash offer")).toHaveValue(10);
  });

  it("handles zero values and applies a percentage entered before the market value", async () => {
    const user = userEvent.setup();
    render(<Form initial={{ singlesMarket: "", singlesOffer: "", bulkMarket: "", bulkOffer: "" }} />);
    expect(screen.getByText("0.00%")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Bulk offer percentage"));
    await user.type(screen.getByLabelText("Bulk offer percentage"), "10");
    await user.type(screen.getByLabelText("Bulk market value"), "33.33");
    expect(screen.getByLabelText("Bulk cash offer")).toHaveValue(3.33);
    expect(screen.getByText("$3.33")).toBeInTheDocument();
  });

  it("calculates a per-card bulk offer without rounding fractional-cent rates early", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole("button", { name: "Per card" }));
    expect(screen.queryByLabelText("Bulk offer percentage")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Bulk price per card"), "0.005");
    await user.type(screen.getByLabelText("Bulk card count"), "1000");
    expect(screen.getByLabelText("Bulk cash offer")).toHaveValue(5);
    expect(screen.getByLabelText("Bulk cash offer")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Singles cash offer")).toHaveValue(60);
    expect(screen.getByLabelText("Bulk market value")).toHaveValue(50);
    expect(screen.getByText("$65.00")).toBeInTheDocument();
    expect(screen.getByText("43.33%")).toBeInTheDocument();
    expect(screen.getByLabelText("Bulk card count")).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByLabelText("Bulk price per card")).toHaveAttribute("inputmode", "decimal");
  });

  it("retains per-card drafts when switching modes and converts back to a percentage", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole("button", { name: "Per card" }));
    await user.type(screen.getByLabelText("Bulk price per card"), "0.03");
    await user.type(screen.getByLabelText("Bulk card count"), "500");
    await user.click(screen.getByRole("button", { name: "Percentage" }));
    expect(screen.getByLabelText("Bulk offer percentage")).toHaveValue(30);
    expect(screen.getByLabelText("Bulk cash offer")).toHaveValue(15);
    await user.click(screen.getByRole("button", { name: "Per card" }));
    expect(screen.getByLabelText("Bulk card count")).toHaveValue(500);
    expect(screen.getByLabelText("Bulk price per card")).toHaveValue(0.03);
    await user.clear(screen.getByLabelText("Bulk card count"));
    expect(screen.getByLabelText("Bulk cash offer")).toHaveValue(null);
    expect(screen.getByText("$60.00")).toBeInTheDocument();
  });
});
