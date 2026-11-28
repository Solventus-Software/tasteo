import { describe, it, expect } from 'vitest';
import { getDisplayPlanName, getPlanGroupKey } from '../subscription-utils';

describe('subscription-utils', () => {
  describe('getDisplayPlanName', () => {
    it('should map basic plan name correctly', () => {
      expect(getDisplayPlanName('Basic Monthly')).toBe('Basic');
      expect(getDisplayPlanName('Starter Monthly')).toBe('Basic');
    });

    it('should map pro plan name correctly', () => {
      expect(getDisplayPlanName('Pro Monthly')).toBe('Pro');
      expect(getDisplayPlanName('Pro Annual')).toBe('Pro');
    });

    it('should return original name for unknown plans', () => {
      expect(getDisplayPlanName('Enterprise Monthly')).toBe('Enterprise Monthly');
    });
  });

  describe('getPlanGroupKey', () => {
    it('should group basic plans correctly', () => {
      expect(getPlanGroupKey('Basic Monthly')).toBe('Basic');
      expect(getPlanGroupKey('Starter Annual')).toBe('Basic');
    });

    it('should group pro plans correctly', () => {
      expect(getPlanGroupKey('Pro Monthly')).toBe('Pro');
      expect(getPlanGroupKey('Professional Annual')).toBe('Pro');
    });

    it('should handle unknown plan names', () => {
      const result = getPlanGroupKey('Enterprise');
      expect(result).toBe('Enterprise');
    });
  });
});

