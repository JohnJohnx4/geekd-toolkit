import { describe, expect, it } from "vitest";
import { getContrastRatio } from "@mui/material/styles";
import { appTheme, printTheme } from "./appTheme";

describe("shared workspace theme", () => {
  it("uses neutral light surfaces with a restrained accent", () => {
    expect(appTheme.palette.primary.main).toBe('#00072A');
    expect(appTheme.palette.secondary.main).toBe('#46e83d');
    expect(appTheme.palette.background.default).toBe('#f5f6fa');
    expect(appTheme.palette.background.paper).toBe('#ffffff');
    expect(appTheme.shape.borderRadius).toBe(8);
  });
  it("keeps text and the primary action readable on light surfaces", () => {
    const { palette } = appTheme;
    expect(palette.mode).toBe("light");
    expect(getContrastRatio(palette.text.primary, palette.background.paper)).toBeGreaterThan(4.5);
    expect(getContrastRatio(palette.text.secondary, palette.background.paper)).toBeGreaterThan(4.5);
    expect(getContrastRatio(palette.primary.contrastText, palette.primary.main)).toBeGreaterThan(4.5);
    expect(getContrastRatio(palette.secondary.contrastText, palette.secondary.main)).toBeGreaterThan(4.5);
    expect(appTheme.typography.fontFamily).toContain("Segoe UI");
    expect(appTheme.typography.h1.fontFamily).not.toContain("Pixel");
    expect(appTheme.typography.button.fontFamily).toBe(appTheme.typography.fontFamily);
  });

  it("keeps printed sheets on a separate light theme", () => {
    expect(printTheme.palette.mode).toBe("light");
    expect(printTheme.palette.background.paper).toBe("#fff");
    expect(printTheme.typography.h2.fontFamily).toBe("Arial, sans-serif");
  });
});
