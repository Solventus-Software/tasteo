/**
 * Tests for timezone utility functions.
 *
 * These tests verify that timezone conversions work correctly for
 * restaurant analytics, particularly for European timezones with DST.
 */

import { describe, it, expect } from "vitest";
import {
  getHourInTimezone,
  getDayOfWeekInTimezone,
  getStartOfDayInTimezone,
  getEndOfDayInTimezone,
  getTimezoneOffsetMs,
  getDateStringInTimezone,
  getDatePartsInTimezone,
  getValidTimezone,
  DEFAULT_TIMEZONE,
} from "../timezone";

describe("timezone utilities", () => {
  describe("getValidTimezone", () => {
    it("returns default timezone for null/undefined", () => {
      expect(getValidTimezone(null)).toBe(DEFAULT_TIMEZONE);
      expect(getValidTimezone(undefined)).toBe(DEFAULT_TIMEZONE);
    });

    it("returns valid timezone strings unchanged", () => {
      expect(getValidTimezone("Europe/Madrid")).toBe("Europe/Madrid");
      expect(getValidTimezone("Europe/London")).toBe("Europe/London");
      expect(getValidTimezone("UTC")).toBe("UTC");
    });

    it("falls back to default for invalid timezone", () => {
      expect(getValidTimezone("Invalid/Timezone")).toBe(DEFAULT_TIMEZONE);
      expect(getValidTimezone("NotATimezone")).toBe(DEFAULT_TIMEZONE);
    });
  });

  describe("getHourInTimezone", () => {
    it("returns correct hour for Europe/Madrid in winter (UTC+1)", () => {
      // 2024-01-01 14:30:00 UTC
      const timestamp = new Date("2024-01-01T14:30:00Z").getTime();

      // Madrid is UTC+1 in winter, so 14:30 UTC = 15:30 Madrid
      expect(getHourInTimezone(timestamp, "Europe/Madrid")).toBe(15);

      // London is UTC+0 in winter, so 14:30 UTC = 14:30 London
      expect(getHourInTimezone(timestamp, "Europe/London")).toBe(14);

      // UTC stays at 14
      expect(getHourInTimezone(timestamp, "UTC")).toBe(14);
    });

    it("returns correct hour for Europe/Madrid in summer DST (UTC+2)", () => {
      // 2024-07-01 14:30:00 UTC (summer time)
      const timestamp = new Date("2024-07-01T14:30:00Z").getTime();

      // Madrid is UTC+2 in summer (DST), so 14:30 UTC = 16:30 Madrid
      expect(getHourInTimezone(timestamp, "Europe/Madrid")).toBe(16);

      // London is UTC+1 in summer (BST), so 14:30 UTC = 15:30 London
      expect(getHourInTimezone(timestamp, "Europe/London")).toBe(15);
    });

    it("handles midnight correctly", () => {
      // 2024-01-01 23:30:00 UTC
      const timestamp = new Date("2024-01-01T23:30:00Z").getTime();

      // Madrid is UTC+1, so 23:30 UTC = 00:30 Madrid (next day)
      expect(getHourInTimezone(timestamp, "Europe/Madrid")).toBe(0);
    });

    it("handles hour before midnight", () => {
      // 2024-01-01 22:30:00 UTC
      const timestamp = new Date("2024-01-01T22:30:00Z").getTime();

      // Madrid is UTC+1, so 22:30 UTC = 23:30 Madrid
      expect(getHourInTimezone(timestamp, "Europe/Madrid")).toBe(23);
    });
  });

  describe("getDayOfWeekInTimezone", () => {
    it("returns correct day of week in timezone", () => {
      // 2024-01-15 (Monday) 12:00:00 UTC
      const mondayNoon = new Date("2024-01-15T12:00:00Z").getTime();

      expect(getDayOfWeekInTimezone(mondayNoon, "Europe/Madrid")).toBe(1); // Monday
      expect(getDayOfWeekInTimezone(mondayNoon, "UTC")).toBe(1); // Monday
    });

    it("handles day boundary correctly for Madrid late night", () => {
      // 2024-01-15 (Monday) 23:30:00 UTC
      // In Madrid (UTC+1), this is 2024-01-16 (Tuesday) 00:30:00
      const mondayLateUTC = new Date("2024-01-15T23:30:00Z").getTime();

      // UTC: still Monday
      expect(getDayOfWeekInTimezone(mondayLateUTC, "UTC")).toBe(1);

      // Madrid: already Tuesday
      expect(getDayOfWeekInTimezone(mondayLateUTC, "Europe/Madrid")).toBe(2);
    });

    it("returns Sunday as 0", () => {
      // 2024-01-14 (Sunday) 12:00:00 UTC
      const sundayNoon = new Date("2024-01-14T12:00:00Z").getTime();

      expect(getDayOfWeekInTimezone(sundayNoon, "Europe/Madrid")).toBe(0);
    });

    it("returns Saturday as 6", () => {
      // 2024-01-13 (Saturday) 12:00:00 UTC
      const saturdayNoon = new Date("2024-01-13T12:00:00Z").getTime();

      expect(getDayOfWeekInTimezone(saturdayNoon, "Europe/Madrid")).toBe(6);
    });
  });

  describe("getTimezoneOffsetMs", () => {
    it("returns UTC+1 offset for Madrid in winter", () => {
      const winterTimestamp = new Date("2024-01-15T12:00:00Z").getTime();
      const offset = getTimezoneOffsetMs(winterTimestamp, "Europe/Madrid");

      // UTC+1 = 1 hour = 3600000 ms
      expect(offset).toBe(3600000);
    });

    it("returns UTC+2 offset for Madrid in summer (DST)", () => {
      const summerTimestamp = new Date("2024-07-15T12:00:00Z").getTime();
      const offset = getTimezoneOffsetMs(summerTimestamp, "Europe/Madrid");

      // UTC+2 = 2 hours = 7200000 ms
      expect(offset).toBe(7200000);
    });

    it("returns 0 offset for UTC", () => {
      const timestamp = new Date("2024-01-15T12:00:00Z").getTime();
      const offset = getTimezoneOffsetMs(timestamp, "UTC");

      expect(offset).toBe(0);
    });
  });

  describe("getStartOfDayInTimezone", () => {
    it("returns midnight in Madrid timezone", () => {
      // Any time on Jan 15, 2024
      const date = new Date("2024-01-15T10:30:00Z");
      const startOfDay = getStartOfDayInTimezone(date, "Europe/Madrid");

      // Midnight Madrid on Jan 15 = 23:00 UTC on Jan 14 (since Madrid is UTC+1)
      const expectedMidnight = new Date("2024-01-14T23:00:00Z").getTime();
      expect(startOfDay).toBe(expectedMidnight);
    });

    it("returns midnight in UTC", () => {
      const date = new Date("2024-01-15T10:30:00Z");
      const startOfDay = getStartOfDayInTimezone(date, "UTC");

      const expectedMidnight = new Date("2024-01-15T00:00:00Z").getTime();
      expect(startOfDay).toBe(expectedMidnight);
    });

    it("handles DST correctly for summer dates", () => {
      // July 15, 2024
      const date = new Date("2024-07-15T10:30:00Z");
      const startOfDay = getStartOfDayInTimezone(date, "Europe/Madrid");

      // Midnight Madrid on Jul 15 = 22:00 UTC on Jul 14 (since Madrid is UTC+2 in summer)
      const expectedMidnight = new Date("2024-07-14T22:00:00Z").getTime();
      expect(startOfDay).toBe(expectedMidnight);
    });
  });

  describe("getEndOfDayInTimezone", () => {
    it("returns 23:59:59.999 in Madrid timezone", () => {
      const date = new Date("2024-01-15T10:30:00Z");
      const endOfDay = getEndOfDayInTimezone(date, "Europe/Madrid");

      // End of day Madrid on Jan 15 = 23:59:59.999 Madrid = 22:59:59.999 UTC
      // (since Madrid is UTC+1 in winter)
      const expectedEndOfDay = new Date("2024-01-15T22:59:59.999Z").getTime();
      expect(endOfDay).toBe(expectedEndOfDay);
    });

    it("end of day is exactly 24h - 1ms after start of day", () => {
      const date = new Date("2024-01-15T10:30:00Z");
      const startOfDay = getStartOfDayInTimezone(date, "Europe/Madrid");
      const endOfDay = getEndOfDayInTimezone(date, "Europe/Madrid");

      expect(endOfDay - startOfDay).toBe(24 * 60 * 60 * 1000 - 1);
    });
  });

  describe("getDateStringInTimezone", () => {
    it("returns YYYY-MM-DD format", () => {
      const timestamp = new Date("2024-01-15T12:00:00Z").getTime();
      expect(getDateStringInTimezone(timestamp, "Europe/Madrid")).toBe(
        "2024-01-15"
      );
    });

    it("handles day boundary correctly", () => {
      // 23:30 UTC on Jan 15 = 00:30 Madrid on Jan 16
      const timestamp = new Date("2024-01-15T23:30:00Z").getTime();

      expect(getDateStringInTimezone(timestamp, "UTC")).toBe("2024-01-15");
      expect(getDateStringInTimezone(timestamp, "Europe/Madrid")).toBe(
        "2024-01-16"
      );
    });
  });

  describe("getDatePartsInTimezone", () => {
    it("returns correct year, month, day", () => {
      const timestamp = new Date("2024-07-15T12:00:00Z").getTime();
      const parts = getDatePartsInTimezone(timestamp, "Europe/Madrid");

      expect(parts.year).toBe(2024);
      expect(parts.month).toBe(7); // July (1-indexed)
      expect(parts.day).toBe(15);
    });

    it("handles year boundary correctly", () => {
      // 23:30 UTC on Dec 31 = 00:30 Madrid on Jan 1
      const timestamp = new Date("2024-12-31T23:30:00Z").getTime();
      const parts = getDatePartsInTimezone(timestamp, "Europe/Madrid");

      expect(parts.year).toBe(2025);
      expect(parts.month).toBe(1);
      expect(parts.day).toBe(1);
    });
  });
});
