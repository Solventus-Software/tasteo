import { describe, it, expect } from 'vitest';
import { cn, normalizeUrl } from '../utils';

describe('lib/utils', () => {
  describe('cn (className merger)', () => {
    it('should merge Tailwind classes correctly', () => {
      expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
    });

    it('should handle conditional classes', () => {
      expect(cn('base-class', true && 'active', false && 'inactive')).toBe('base-class active');
    });

    it('should handle arrays of classes', () => {
      expect(cn(['class1', 'class2'], 'class3')).toBe('class1 class2 class3');
    });

    it('should handle undefined and null values', () => {
      expect(cn('class1', undefined, null, 'class2')).toBe('class1 class2');
    });

    it('should merge conflicting Tailwind classes properly', () => {
      // Later class should override earlier class
      expect(cn('text-sm', 'text-lg')).toBe('text-lg');
      expect(cn('bg-red-500', 'bg-blue-500')).toBe('bg-blue-500');
    });
  });

  describe('normalizeUrl', () => {
    it('should add https:// to URLs without protocol', () => {
      expect(normalizeUrl('example.com')).toBe('https://example.com');
      expect(normalizeUrl('www.example.com')).toBe('https://www.example.com');
    });

    it('should preserve existing https:// protocol', () => {
      expect(normalizeUrl('https://example.com')).toBe('https://example.com');
    });

    it('should preserve existing http:// protocol', () => {
      expect(normalizeUrl('http://example.com')).toBe('http://example.com');
    });

    it('should return undefined for empty strings', () => {
      expect(normalizeUrl('')).toBeUndefined();
      expect(normalizeUrl('   ')).toBeUndefined();
    });

    it('should return undefined for undefined input', () => {
      expect(normalizeUrl(undefined)).toBeUndefined();
    });

    it('should trim whitespace before processing', () => {
      expect(normalizeUrl('  example.com  ')).toBe('https://example.com');
      expect(normalizeUrl('  https://example.com  ')).toBe('https://example.com');
    });

    it('should handle URLs with paths and query strings', () => {
      expect(normalizeUrl('example.com/path?query=1')).toBe('https://example.com/path?query=1');
      expect(normalizeUrl('https://example.com/path?query=1')).toBe('https://example.com/path?query=1');
    });
  });
});

