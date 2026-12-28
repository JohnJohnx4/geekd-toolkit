import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BuyOfferFields, type BuyOfferValues } from "./BuyOfferFields";

function Form({ initial = { singlesMarket: "100", singlesOffer: "60", bulkMarket: "50", bulkOffer: "10" } }: { initial?: BuyOfferValues }) {
  const [values, setValues] = useState(initial);
  return <BuyOfferFields values={values} onChange={setValues} rates={[{id:'pokemon',name:'Pokemon',bulk_rate_per_1000:20}]} />;
}

describe("separate singles and bulk offers", () => {
  it('totals separate per-card lots and applies presets only to their own row', async () => {
    const user = userEvent.setup();
    render(<Form initial={{singlesMarket:'',singlesOffer:'',bulkMarket:'',bulkOffer:''}} />);
    expect(screen.getByRole('button',{name:'Per card'})).toHaveAttribute('aria-pressed','true');
    await user.type(screen.getByLabelText('Bulk card count'),'100');
    await user.type(screen.getByLabelText('Bulk price per card'),'0.10');
    await user.click(screen.getByRole('button',{name:'Add bulk lot'}));
    const second = within(screen.getByRole('group',{name:'Bulk lot 2'}));
    await user.type(second.getByLabelText('Bulk card count'),'2000');
    await user.type(second.getByLabelText('Bulk price per card'),'0.05');
    expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(110);
    await user.click(second.getByRole('button',{name:/Pokemon/}));
    expect(second.getByLabelText('Bulk price per card')).toHaveValue(0.02);
    expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(50);
    await user.click(second.getByRole('button',{name:'Remove lot 2'}));
    expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(10);
  });
  it('defaults unpriced categories to 60% and applies that rate when a market value is entered', async () => {
    const user = userEvent.setup(); render(<Form initial={{ singlesMarket: '', singlesOffer: '', bulkMarket: '', bulkOffer: '' }} />);
    expect(screen.getByLabelText('Singles offer percentage')).toHaveValue(60);
    await user.click(screen.getByRole('button',{name:'Percentage'}));
    expect(screen.getByLabelText('Bulk offer percentage')).toHaveValue(60);
    await user.click(screen.getByLabelText('Singles market value')); await user.paste('100');
    expect(screen.getByLabelText('Singles cash offer')).toHaveValue(60);
    await user.click(screen.getByLabelText('Bulk market value')); await user.paste('50');
    expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(30);
  });
  it('applies all quick presets independently and highlights the selected percentage', async () => {
    const user = userEvent.setup(); render(<Form />);
    const singles = within(screen.getByRole('group', { name: 'Singles percentage presets' }));
    for (const rate of [60,65,70,75,80,85]) {
      await user.click(singles.getByRole('button', { name: `${rate}%` }));
      expect(screen.getByLabelText('Singles offer percentage')).toHaveValue(rate);
      expect(screen.getByLabelText('Singles cash offer')).toHaveValue(rate);
      expect(singles.getByRole('button', { name: `${rate}%` })).toHaveAttribute('aria-pressed','true');
      expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(10);
    }
    const bulk = within(screen.getByRole('group', { name: 'Bulk percentage presets' }));
    await user.click(bulk.getByRole('button', { name: '85%' }));
    expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(42.5);
    expect(screen.getByLabelText('Singles cash offer')).toHaveValue(85);
  });
  it('adjusts each percentage by one point without changing the other category', async () => {
    const user = userEvent.setup(); render(<Form />);
    await user.click(screen.getByRole('button', { name: 'Increase Singles offer percentage' }));
    expect(screen.getByLabelText('Singles offer percentage')).toHaveValue(61);
    expect(screen.getByLabelText('Singles cash offer')).toHaveValue(61);
    expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(10);
    await user.click(screen.getByRole('button', { name: 'Decrease Singles offer percentage' }));
    expect(screen.getByLabelText('Singles offer percentage')).toHaveValue(60);
    await user.click(screen.getByRole('button', { name: 'Increase Bulk offer percentage' }));
    expect(screen.getByLabelText('Bulk offer percentage')).toHaveValue(21);
    expect(screen.getByLabelText('Bulk cash offer')).toHaveValue(10.5);
  });
  it('keeps percentage controls disabled for read-only buys and prevents negative rates', async () => {
    const { unmount } = render(<BuyOfferFields disabled values={{ singlesMarket: '100', singlesOffer: '60', bulkMarket: '50', bulkOffer: '10' }} onChange={() => {}} />);
    expect(screen.getByLabelText('Singles offer percentage')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Increase Singles offer percentage' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decrease Bulk offer percentage' })).toBeDisabled();
    for (const preset of within(screen.getByRole('group', { name: 'Singles percentage presets' })).getAllByRole('button')) expect(preset).toBeDisabled();
    unmount();
    const user = userEvent.setup(); render(<Form initial={{ singlesMarket: '100', singlesOffer: '0', bulkMarket: '0', bulkOffer: '0' }} />);
    expect(screen.getByRole('button', { name: 'Decrease Singles offer percentage' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Increase Singles offer percentage' }));
    expect(screen.getByLabelText('Singles cash offer')).toHaveValue(1);
  });
  it('groups Singles and Bulk into separate columns with vertically stacked fields', () => {
    render(<Form />);
    const categories = screen.getByLabelText('Pricing categories');
    expect(categories.children).toHaveLength(2);
    expect(categories.children[0]).toBe(screen.getByRole('region', { name: 'Singles pricing fields' }));
    const singles = screen.getByLabelText('Singles market value').closest('.MuiFormControl-root')!.parentElement!;
    const bulk = screen.getByLabelText('Bulk market value').closest('.MuiFormControl-root')!.parentElement!;
    expect(getComputedStyle(singles).gridTemplateColumns).toBe('minmax(0, 1fr)');
    expect(getComputedStyle(bulk).gridTemplateColumns).toBe('minmax(0, 1fr)');
    expect(categories).not.toContainElement(screen.getByLabelText('Combined offer totals'));
  });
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
    await user.click(screen.getByRole('button',{name:'Percentage'}));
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
