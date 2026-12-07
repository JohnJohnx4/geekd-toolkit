import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import NumericTextField from "./NumericTextField";

function Field({ initial = "0", decimal = false }: { initial?: string; decimal?: boolean }) {
  const [value, setValue] = useState(initial);
  return <NumericTextField label="Quantity" type="number" value={value} onChange={(event) => setValue(event.target.value)} inputProps={decimal ? { step: "0.01" } : undefined} />;
}

describe("numeric placeholders and keypads", () => {
  it("shows zero as an empty placeholder without a leading zero when typing", async () => {
    const user = userEvent.setup();
    render(<Field />);
    const input = screen.getByLabelText("Quantity");
    expect(input).toHaveValue(null);
    expect(input).toHaveAttribute("placeholder", "0");
    expect(input).toHaveAttribute("inputmode", "numeric");
    await user.click(input);
    await user.type(input, "12");
    expect(input).toHaveValue(12);
  });
  it("allows decimals beginning with zero", async () => {
    const user = userEvent.setup();
    render(<Field decimal />);
    const input = screen.getByLabelText("Quantity");
    expect(input).toHaveAttribute("inputmode", "decimal");
    await user.type(input, "0.50");
    expect(input).toHaveValue(0.5);
    await user.tab();
    expect(input).toHaveValue(0.5);
  });
  it("keeps an explicitly typed zero until blur and permits clearing it again", async () => {
    const user = userEvent.setup();
    render(<Field />);
    const input = screen.getByLabelText("Quantity");
    await user.type(input, "0");
    expect(input).toHaveValue(0);
    await user.tab();
    expect(input).toHaveValue(null);
    await user.click(input);
    await user.type(input, "7");
    await user.keyboard("{Backspace}");
    expect(input).toHaveValue(null);
  });
  it("preserves saved nonzero values and caller input constraints", async () => {
    const user = userEvent.setup();
    const onFocus = vi.fn();
    render(<NumericTextField label="Amount" type="number" value="16" onChange={vi.fn()} onFocus={onFocus} slotProps={{ htmlInput: { inputMode: "decimal", min: 0, max: 100 } }} />);
    const input = screen.getByLabelText("Amount");
    await user.click(input);
    expect(input).toHaveValue(16);
    expect(input).toHaveAttribute("max", "100");
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(onFocus).toHaveBeenCalledOnce();
  });
  it("does not change text fields or multiline inputs", () => {
    render(<NumericTextField label="Notes" multiline value="0" onChange={vi.fn()} />);
    const input = screen.getByLabelText("Notes");
    expect(input.tagName).toBe("TEXTAREA");
    expect(input).toHaveValue("0");
  });
});
