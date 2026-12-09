import { describe, expect, it } from "vitest";
import { getContrastRatio } from "@mui/material/styles";
import { appTheme, printTheme } from "./appTheme";

describe("shared console theme", () => {
  it("uses Geek'd brand green and background blue", () => {
    expect(appTheme.palette.primary.main).toBe('#46E83D');
    expect(appTheme.palette.background.default).toBe('#00072A');
  });
  it("keeps text and the primary action readable on dark surfaces", () => {
    const { palette } = appTheme;
    expect(palette.mode).toBe("dark");
    expect(getContrastRatio(palette.text.primary, palette.background.paper)).toBeGreaterThan(4.5);
    expect(getContrastRatio(palette.text.secondary, palette.background.paper)).toBeGreaterThan(4.5);
    expect(getContrastRatio(palette.primary.contrastText, palette.primary.main)).toBeGreaterThan(4.5);
    expect(appTheme.typography.h1.fontFamily).toContain("Geist Pixel");
    expect(appTheme.typography.body1.fontFamily).toBe("Arial, sans-serif");
  });

  it("keeps printed sheets on a separate light theme", () => {
    expect(printTheme.palette.mode).toBe("light");
    expect(printTheme.palette.background.paper).toBe("#fff");
    expect(printTheme.typography.h2.fontFamily).toBe("Arial, sans-serif");
  });
});
