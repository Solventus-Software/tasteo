/**
 * Turns the colour a restaurant picks into a menu palette that looks
 * deliberate: the same hue, toned down when it is neon, darkened until white
 * text on it is readable (WCAG AA, 4.5:1), and a matching hover and gradient.
 * Plain #ff0000 becomes a deep red; a grey or black becomes a near-black.
 *
 * The maths is done in OKLCH, where lightness and saturation behave the way
 * the eye sees them, so every hue is treated alike.
 */

export const BRAND_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export interface BrandPalette {
  /** Buttons, links, prices, focus rings. White text reads on it. */
  accent: string;
  accentHover: string;
  /** Light tint for selected cards and badges. */
  soft: string;
  gradientFrom: string;
  gradientTo: string;
  gradientFromHover: string;
  gradientToHover: string;
}

type Oklch = { l: number; c: number; h: number };

const MAX_CHROMA = 0.17;
const MIN_CHROMA = 0.05;
const NEUTRAL_CHROMA = 0.03;
const MIN_CONTRAST_WITH_WHITE = 4.5;

export function normalizeBrandColor(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase() ?? "";
  return BRAND_COLOR_PATTERN.test(trimmed) ? trimmed : null;
}

export function brandPalette(color: string | null | undefined): BrandPalette | null {
  const hex = normalizeBrandColor(color);
  if (!hex) return null;
  const picked = hexToOklch(hex);

  if (picked.c < NEUTRAL_CHROMA) {
    // Black, white or grey: an elegant near-black keeps the brand neutral.
    const accent = readable({ l: 0.3, c: Math.min(picked.c, 0.015), h: picked.h });
    const lift = readable({ ...accent, l: accent.l + 0.08 });
    return paletteFrom(accent, lift, picked.h);
  }

  const accent = readable({
    l: clamp(picked.l, 0.3, 0.6),
    c: clamp(picked.c, MIN_CHROMA, MAX_CHROMA),
    h: towardGold(picked.h),
  });
  // A short analogous gradient: a slightly lighter, warmer neighbour of the hue.
  const neighbour = readable({ l: accent.l + 0.04, c: accent.c, h: (accent.h - 14 + 360) % 360 });
  return paletteFrom(accent, neighbour, picked.h);
}

/** The custom properties the public pages read. */
export function brandCssVariables(palette: BrandPalette): Record<string, string> {
  const [r, g, b] = hexToRgb(palette.accent);
  return {
    "--color-primary": palette.accent,
    "--color-primary-foreground": "#ffffff",
    "--color-ring": palette.accent,
    "--tasteo-brand-primary": `${r}, ${g}, ${b}`,
    "--tasteo-gradient-primary": `linear-gradient(135deg, ${palette.gradientFrom}, ${palette.gradientTo})`,
    "--brand-gradient-from": palette.gradientFrom,
    "--brand-gradient-to": palette.gradientTo,
    "--brand-gradient-from-hover": palette.gradientFromHover,
    "--brand-gradient-to-hover": palette.gradientToHover,
    "--brand-soft": palette.soft,
  };
}

export function contrastRatio(a: string, b: string): number {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = hexToRgb(hex).map((channel) => toLinear(channel / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const c = Math.hypot(A, B);
  const h = c < 1e-6 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { l: L, c, h };
}

/** Darkened yellow turns olive; darkened gold still reads as yellow. */
function towardGold(hue: number): number {
  return hue >= 85 && hue <= 115 ? 80 + (hue - 85) / 6 : hue;
}

function paletteFrom(accent: Oklch, neighbour: Oklch, hue: number): BrandPalette {
  const darker = (color: Oklch) => readable({ ...color, l: color.l - 0.06 });
  return {
    accent: toHex(accent),
    accentHover: toHex(darker(accent)),
    soft: toHex({ l: 0.97, c: Math.min(accent.c, 0.025), h: hue }),
    gradientFrom: toHex(neighbour),
    gradientTo: toHex(accent),
    gradientFromHover: toHex(darker(neighbour)),
    gradientToHover: toHex(darker(accent)),
  };
}

/** Into the sRGB gamut, then dark enough for white text. */
function readable(color: Oklch): Oklch {
  let current = inGamut(color);
  while (current.l > 0.05 && contrastRatio(toHex(current), "#ffffff") < MIN_CONTRAST_WITH_WHITE) {
    current = inGamut({ ...current, l: current.l - 0.01 });
  }
  return current;
}

function inGamut(color: Oklch): Oklch {
  let current = { ...color, l: clamp(color.l, 0, 1) };
  while (current.c > 0 && !oklchToLinearRgb(current).every((channel) => channel >= -1e-4 && channel <= 1 + 1e-4)) {
    current = { ...current, c: Math.max(0, current.c - 0.005) };
  }
  return current;
}

function oklchToLinearRgb({ l: L, c, h }: Oklch): [number, number, number] {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function toHex(color: Oklch): string {
  return (
    "#" +
    oklchToLinearRgb(color)
      .map((channel) => Math.round(clamp(fromLinear(clamp(channel, 0, 1)), 0, 1) * 255))
      .map((channel) => channel.toString(16).padStart(2, "0"))
      .join("")
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => toLinear(channel / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function toLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function fromLinear(channel: number): number {
  return channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
