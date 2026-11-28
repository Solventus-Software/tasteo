import { describe, it, expect } from 'vitest';
import {
  eurosToCents,
  centsToEuros,
  formatCurrency,
  formatCentsAsDecimal,
  parseCurrencyInput,
  isValidCents,
  roundToCents,
  addCents,
  subtractCents,
  multiplyCents,
  calculatePercentage,
} from '../currency';

describe('currency utilities', () => {
  describe('eurosToCents', () => {
    it('converts standard euro amounts to cents', () => {
      expect(eurosToCents(41.50)).toBe(4150);
      expect(eurosToCents(0.01)).toBe(1);
      expect(eurosToCents(100)).toBe(10000);
      expect(eurosToCents(12.99)).toBe(1299);
    });

    it('handles zero', () => {
      expect(eurosToCents(0)).toBe(0);
    });

    it('handles negative values', () => {
      expect(eurosToCents(-5.00)).toBe(-500);
      expect(eurosToCents(-0.01)).toBe(-1);
    });

    it('handles floating point precision issues', () => {
      // 0.1 + 0.2 in JS is 0.30000000000000004
      expect(eurosToCents(0.1 + 0.2)).toBe(30);
      // 19.99 * 1 might have precision issues
      expect(eurosToCents(19.99)).toBe(1999);
    });

    it('handles edge cases', () => {
      expect(eurosToCents(NaN)).toBe(0);
      // @ts-expect-error Testing invalid input
      expect(eurosToCents(undefined)).toBe(0);
      // @ts-expect-error Testing invalid input
      expect(eurosToCents(null)).toBe(0);
      // @ts-expect-error Testing invalid input
      expect(eurosToCents('10.50')).toBe(0);
    });

    it('handles very small amounts', () => {
      expect(eurosToCents(0.005)).toBe(1); // Rounds up
      expect(eurosToCents(0.004)).toBe(0); // Rounds down
    });

    it('handles large amounts', () => {
      expect(eurosToCents(999999.99)).toBe(99999999);
    });
  });

  describe('centsToEuros', () => {
    it('converts cents to euros', () => {
      expect(centsToEuros(4150)).toBe(41.50);
      expect(centsToEuros(1)).toBe(0.01);
      expect(centsToEuros(10000)).toBe(100);
      expect(centsToEuros(1299)).toBe(12.99);
    });

    it('handles zero', () => {
      expect(centsToEuros(0)).toBe(0);
    });

    it('handles negative values', () => {
      expect(centsToEuros(-500)).toBe(-5.00);
    });

    it('handles edge cases', () => {
      expect(centsToEuros(NaN)).toBe(0);
      // @ts-expect-error Testing invalid input
      expect(centsToEuros(undefined)).toBe(0);
      // @ts-expect-error Testing invalid input
      expect(centsToEuros(null)).toBe(0);
    });
  });

  describe('formatCurrency', () => {
    it('formats cents as Spanish locale by default', () => {
      const result = formatCurrency(4150);
      // Spanish format: "41,50 €" (with non-breaking space potentially)
      expect(result).toMatch(/41[,.]50/);
      expect(result).toContain('€');
    });

    it('handles zero', () => {
      const result = formatCurrency(0);
      expect(result).toMatch(/0[,.]00/);
    });

    it('handles negative amounts', () => {
      const result = formatCurrency(-500);
      expect(result).toContain('-');
      expect(result).toMatch(/5[,.]00/);
    });

    it('handles edge cases', () => {
      expect(formatCurrency(NaN)).toMatch(/0[,.]00/);
      // @ts-expect-error Testing invalid input
      expect(formatCurrency(undefined)).toMatch(/0[,.]00/);
    });

    it('formats with custom locale', () => {
      const result = formatCurrency(4150, 'en-US');
      // US format: "$41.50" or "€41.50"
      expect(result).toContain('41.50');
    });

    it('handles small amounts correctly', () => {
      const result = formatCurrency(1);
      expect(result).toMatch(/0[,.]01/);
    });

    it('handles large amounts', () => {
      const result = formatCurrency(99999999);
      expect(result).toContain('999');
    });
  });

  describe('formatCentsAsDecimal', () => {
    it('formats cents as decimal string', () => {
      expect(formatCentsAsDecimal(4150)).toBe('41.50');
      expect(formatCentsAsDecimal(100)).toBe('1.00');
      expect(formatCentsAsDecimal(5)).toBe('0.05');
      expect(formatCentsAsDecimal(1299)).toBe('12.99');
    });

    it('handles zero', () => {
      expect(formatCentsAsDecimal(0)).toBe('0.00');
    });

    it('handles edge cases', () => {
      expect(formatCentsAsDecimal(NaN)).toBe('0.00');
      // @ts-expect-error Testing invalid input
      expect(formatCentsAsDecimal(undefined)).toBe('0.00');
    });
  });

  describe('parseCurrencyInput', () => {
    it('parses Spanish format (comma decimal)', () => {
      expect(parseCurrencyInput('41,50')).toBe(4150);
      expect(parseCurrencyInput('0,05')).toBe(5);
      expect(parseCurrencyInput('1,00')).toBe(100);
    });

    it('parses international format (period decimal)', () => {
      expect(parseCurrencyInput('41.50')).toBe(4150);
      expect(parseCurrencyInput('0.05')).toBe(5);
      expect(parseCurrencyInput('1.00')).toBe(100);
    });

    it('parses whole numbers', () => {
      expect(parseCurrencyInput('41')).toBe(4100);
      expect(parseCurrencyInput('100')).toBe(10000);
    });

    it('handles currency symbol', () => {
      expect(parseCurrencyInput('41,50 €')).toBe(4150);
      expect(parseCurrencyInput('€ 41.50')).toBe(4150);
      expect(parseCurrencyInput('41.50€')).toBe(4150);
    });

    it('handles whitespace', () => {
      expect(parseCurrencyInput('  41,50  ')).toBe(4150);
      expect(parseCurrencyInput(' 41 ')).toBe(4100);
    });

    it('handles empty input', () => {
      expect(parseCurrencyInput('')).toBe(0);
      expect(parseCurrencyInput('   ')).toBe(0);
    });

    it('handles invalid input', () => {
      expect(parseCurrencyInput('invalid')).toBe(0);
      expect(parseCurrencyInput('abc123')).toBe(0);
      // @ts-expect-error Testing invalid input
      expect(parseCurrencyInput(null)).toBe(0);
      // @ts-expect-error Testing invalid input
      expect(parseCurrencyInput(undefined)).toBe(0);
    });

    it('rounds fractional cents', () => {
      // "41.505" should round to 4151 cents
      expect(parseCurrencyInput('41.505')).toBe(4151);
      expect(parseCurrencyInput('41.504')).toBe(4150);
    });
  });

  describe('isValidCents', () => {
    it('returns true for valid cents values', () => {
      expect(isValidCents(4150)).toBe(true);
      expect(isValidCents(0)).toBe(true);
      expect(isValidCents(1)).toBe(true);
      expect(isValidCents(99999999)).toBe(true);
    });

    it('returns false for negative values', () => {
      expect(isValidCents(-100)).toBe(false);
      expect(isValidCents(-1)).toBe(false);
    });

    it('returns false for non-integers', () => {
      expect(isValidCents(41.50)).toBe(false);
      expect(isValidCents(0.5)).toBe(false);
    });

    it('returns false for invalid types', () => {
      expect(isValidCents(NaN)).toBe(false);
      // @ts-expect-error Testing invalid input
      expect(isValidCents(undefined)).toBe(false);
      // @ts-expect-error Testing invalid input
      expect(isValidCents(null)).toBe(false);
      // @ts-expect-error Testing invalid input
      expect(isValidCents('100')).toBe(false);
    });
  });

  describe('roundToCents', () => {
    it('rounds euro amounts to cents', () => {
      expect(roundToCents(10.999)).toBe(1100);
      expect(roundToCents(10.001)).toBe(1000);
      expect(roundToCents(10.005)).toBe(1001);
      expect(roundToCents(10.004)).toBe(1000);
    });
  });

  describe('addCents', () => {
    it('adds two cents amounts', () => {
      expect(addCents(1000, 500)).toBe(1500);
      expect(addCents(0, 100)).toBe(100);
    });

    it('handles edge cases', () => {
      expect(addCents(NaN, 100)).toBe(100);
      expect(addCents(100, NaN)).toBe(100);
      expect(addCents(NaN, NaN)).toBe(0);
    });
  });

  describe('subtractCents', () => {
    it('subtracts cents amounts', () => {
      expect(subtractCents(1000, 500)).toBe(500);
      expect(subtractCents(500, 1000)).toBe(-500);
    });

    it('handles edge cases', () => {
      expect(subtractCents(NaN, 100)).toBe(-100);
      expect(subtractCents(100, NaN)).toBe(100);
    });
  });

  describe('multiplyCents', () => {
    it('multiplies cents by quantity', () => {
      expect(multiplyCents(1000, 3)).toBe(3000);
      expect(multiplyCents(850, 2)).toBe(1700);
    });

    it('handles zero', () => {
      expect(multiplyCents(1000, 0)).toBe(0);
      expect(multiplyCents(0, 5)).toBe(0);
    });

    it('handles edge cases', () => {
      expect(multiplyCents(NaN, 3)).toBe(0);
      expect(multiplyCents(1000, NaN)).toBe(0);
    });
  });

  describe('calculatePercentage', () => {
    it('calculates percentage of cents amount', () => {
      expect(calculatePercentage(1000, 0.10)).toBe(100); // 10% of 10€
      expect(calculatePercentage(1000, 0.21)).toBe(210); // 21% VAT on 10€
    });

    it('handles zero percentage', () => {
      expect(calculatePercentage(1000, 0)).toBe(0);
    });

    it('handles 100% percentage', () => {
      expect(calculatePercentage(1000, 1)).toBe(1000);
    });

    it('handles edge cases', () => {
      expect(calculatePercentage(NaN, 0.10)).toBe(0);
      expect(calculatePercentage(1000, NaN)).toBe(0);
    });

    it('rounds to nearest cent', () => {
      // 33.33% of 100 cents = 33.33 cents, should round to 33
      expect(calculatePercentage(100, 0.3333)).toBe(33);
    });
  });

  describe('round-trip conversions', () => {
    it('maintains value through round-trip euro -> cents -> euro', () => {
      const original = 41.50;
      const cents = eurosToCents(original);
      const back = centsToEuros(cents);
      expect(back).toBe(original);
    });

    it('maintains value for edge cases', () => {
      const testValues = [0, 0.01, 0.99, 1.00, 99.99, 100.00];
      for (const value of testValues) {
        const cents = eurosToCents(value);
        const back = centsToEuros(cents);
        expect(back).toBe(value);
      }
    });

    it('parse -> format round-trip preserves value', () => {
      const input = '41,50';
      const cents = parseCurrencyInput(input);
      const decimal = formatCentsAsDecimal(cents);
      expect(decimal).toBe('41.50');
    });
  });
});
