import { describe, expect, it } from "vitest";
import { brandPalette, brandCssVariables, contrastRatio, hexToOklch, normalizeBrandColor } from "../../convex/lib/brand/palette";

const samples = ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff69b4", "#00ffff", "#8b4513", "#ff8533", "#123456", "#000000", "#ffffff", "#808080"];

describe("brand palette", () => {
  it("keeps white text readable on every colour it makes", () => {
    for (const color of samples) {
      const palette = brandPalette(color)!;
      for (const shade of [palette.accent, palette.accentHover, palette.gradientFrom, palette.gradientTo]) {
        expect(contrastRatio(shade, "#ffffff"), `${color} → ${shade}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("tones down neon but keeps the hue", () => {
    const picked = hexToOklch("#ff0000");
    const accent = hexToOklch(brandPalette("#ff0000")!.accent);
    expect(accent.c).toBeLessThanOrEqual(0.171);
    expect(Math.abs(accent.h - picked.h)).toBeLessThan(4);
  });

  it("leaves a colour that already works as it is", () => {
    expect(brandPalette("#8b4513")!.accent).toBe("#8b4513");
    expect(brandPalette("#2e7d32")!.accent).toBe("#2e7d32");
  });

  it("keeps dark brands dark and makes greys a near-black", () => {
    expect(hexToOklch(brandPalette("#123456")!.accent).l).toBeLessThan(0.42);
    expect(hexToOklch(brandPalette("#808080")!.accent).c).toBeLessThan(0.02);
  });

  it("ignores anything that is not a #rrggbb colour", () => {
    expect(normalizeBrandColor(" #FF0000 ")).toBe("#ff0000");
    for (const value of ["red", "#f00", "#ff000080", "", null, undefined, "url(x)"]) {
      expect(brandPalette(value)).toBeNull();
    }
  });

  it("produces only colour values for the page", () => {
    const variables = brandCssVariables(brandPalette("#ff0000")!);
    for (const value of Object.values(variables)) {
      expect(value).toMatch(/^(#[0-9a-f]{6}|\d+, \d+, \d+|linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\))$/);
    }
  });
});
