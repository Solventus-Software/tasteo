/**
 * Timezone-aware date utility functions for analytics.
 *
 * These utilities convert timestamps to the restaurant's local timezone
 * for accurate analytics reporting. Uses Intl.DateTimeFormat which is
 * supported in Convex's V8 runtime with full IANA timezone database.
 *
 * Key insight: Orders are stored with UTC timestamps (Date.now()), but
 * restaurants operate in local timezones. An order placed at 15:00 Madrid
 * time should appear in the 15:00 analytics bucket, not the UTC hour.
 */

// Default timezone for restaurants (used as fallback)
export const DEFAULT_TIMEZONE = "Europe/Madrid";

// Common European timezones we explicitly support
const SUPPORTED_TIMEZONES = new Set([
  "Europe/Madrid",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Brussels",
  "Europe/Lisbon",
  "Europe/Vienna",
  "Europe/Zurich",
  "UTC",
]);

/**
 * Constructing Intl.DateTimeFormat is ~1000x more expensive than calling
 * format() on an existing instance. Analytics queries call these helpers once
 * per order, so formatters must be reused or large ranges blow Convex's 1s
 * execution limit.
 */
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getCachedFormatter(
  locale: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(key, formatter);
  }
  return formatter;
}

/**
 * Validates if a timezone string is supported.
 * Falls back to DEFAULT_TIMEZONE if invalid.
 */
export function getValidTimezone(timezone: string | undefined | null): string {
  if (!timezone) {
    return DEFAULT_TIMEZONE;
  }

  // Check if it's in our explicitly supported list first
  if (SUPPORTED_TIMEZONES.has(timezone)) {
    return timezone;
  }

  // Try to validate using Intl (catches other valid IANA timezones)
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return timezone;
  } catch {
    console.warn(
      `Invalid timezone "${timezone}", falling back to ${DEFAULT_TIMEZONE}`
    );
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Gets the hour (0-23) of a timestamp in the specified timezone.
 *
 * @param timestamp - Unix timestamp in milliseconds
 * @param timezone - IANA timezone string (e.g., "Europe/Madrid")
 * @returns Hour (0-23) in the specified timezone
 *
 * @example
 * // UTC timestamp for 14:30 UTC
 * const timestamp = new Date('2024-01-01T14:30:00Z').getTime();
 * getHourInTimezone(timestamp, 'Europe/Madrid'); // Returns 15 (UTC+1 in winter)
 * getHourInTimezone(timestamp, 'Europe/London'); // Returns 14 (UTC+0 in winter)
 */
export function getHourInTimezone(timestamp: number, timezone: string): number {
  const tz = getValidTimezone(timezone);

  const formatter = getCachedFormatter("en-US", {
    timeZone: tz,
    hour: "numeric",
    hour12: false,
  });

  const parts = formatter.formatToParts(new Date(timestamp));
  const hourPart = parts.find((p) => p.type === "hour");

  if (!hourPart) {
    // Fallback: use local server time if formatting fails
    return new Date(timestamp).getUTCHours();
  }

  // Handle midnight case: hour12: false with "en-US" can return "24" for midnight
  const hour = parseInt(hourPart.value, 10);
  return hour === 24 ? 0 : hour;
}

/**
 * Gets the day of week (0-6, where 0 = Sunday) of a timestamp in the specified timezone.
 *
 * @param timestamp - Unix timestamp in milliseconds
 * @param timezone - IANA timezone string (e.g., "Europe/Madrid")
 * @returns Day of week (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
 *
 * @example
 * // A timestamp at 23:30 Monday Madrid time
 * getDayOfWeekInTimezone(timestamp, 'Europe/Madrid'); // Returns 1 (Monday)
 */
export function getDayOfWeekInTimezone(
  timestamp: number,
  timezone: string
): number {
  const tz = getValidTimezone(timezone);

  // Get the date parts in the target timezone
  const formatter = getCachedFormatter("en-US", {
    timeZone: tz,
    weekday: "short",
  });

  const parts = formatter.formatToParts(new Date(timestamp));
  const weekdayPart = parts.find((p) => p.type === "weekday");

  if (!weekdayPart) {
    // Fallback: use UTC
    return new Date(timestamp).getUTCDay();
  }

  // Map weekday name to index
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return weekdayMap[weekdayPart.value] ?? new Date(timestamp).getUTCDay();
}

/**
 * Gets the start of day (midnight) timestamp for a date in the specified timezone.
 *
 * @param date - The date to get start of day for
 * @param timezone - IANA timezone string (e.g., "Europe/Madrid")
 * @returns Unix timestamp (ms) for midnight in the specified timezone
 *
 * @example
 * // Get start of Jan 15, 2024 in Madrid timezone
 * const date = new Date('2024-01-15T10:30:00Z');
 * getStartOfDayInTimezone(date, 'Europe/Madrid');
 * // Returns timestamp for 2024-01-15 00:00:00 Europe/Madrid
 * // Which is 2024-01-14T23:00:00Z (since Madrid is UTC+1 in winter)
 */
export function getStartOfDayInTimezone(date: Date, timezone: string): number {
  const tz = getValidTimezone(timezone);

  // Get the date parts in the target timezone
  const formatter = getCachedFormatter("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  // Format gives us "YYYY-MM-DD" in the target timezone
  const dateString = formatter.format(date);

  // Parse as midnight in the target timezone
  // Create a date string that represents midnight in that timezone
  const [year, month, day] = dateString.split("-").map(Number);

  // Use a helper to find the exact UTC timestamp for midnight in that timezone
  // We do this by creating a date and adjusting based on timezone offset
  const midnightLocal = new Date(
    Date.UTC(year, month - 1, day, 0, 0, 0, 0)
  );

  // Get the offset at that time in the target timezone
  const offsetMs = getTimezoneOffsetMs(midnightLocal.getTime(), tz);

  // Midnight in target TZ = UTC midnight minus the offset
  // If TZ is UTC+1, midnight local is 23:00 UTC the day before
  return midnightLocal.getTime() - offsetMs;
}

/**
 * Gets the end of day (23:59:59.999) timestamp for a date in the specified timezone.
 *
 * @param date - The date to get end of day for
 * @param timezone - IANA timezone string (e.g., "Europe/Madrid")
 * @returns Unix timestamp (ms) for 23:59:59.999 in the specified timezone
 */
export function getEndOfDayInTimezone(date: Date, timezone: string): number {
  // End of day is start of day + 24 hours - 1 millisecond
  const startOfDay = getStartOfDayInTimezone(date, timezone);
  return startOfDay + 24 * 60 * 60 * 1000 - 1;
}

/**
 * Gets the timezone offset in milliseconds for a given timestamp.
 *
 * @param timestamp - Unix timestamp in milliseconds
 * @param timezone - IANA timezone string
 * @returns Offset from UTC in milliseconds (positive = ahead of UTC)
 *
 * @example
 * // In winter, Madrid is UTC+1 (3600000 ms)
 * getTimezoneOffsetMs(winterTimestamp, 'Europe/Madrid'); // Returns 3600000
 * // In summer (DST), Madrid is UTC+2 (7200000 ms)
 * getTimezoneOffsetMs(summerTimestamp, 'Europe/Madrid'); // Returns 7200000
 */
export function getTimezoneOffsetMs(timestamp: number, timezone: string): number {
  const tz = getValidTimezone(timezone);
  const date = new Date(timestamp);

  // Get the date/time parts in the target timezone
  const formatter = getCachedFormatter("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const getValue = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    return part ? parseInt(part.value, 10) : 0;
  };

  const year = getValue("year");
  const month = getValue("month") - 1; // JS months are 0-indexed
  const day = getValue("day");
  let hour = getValue("hour");
  const minute = getValue("minute");
  const second = getValue("second");

  // Handle midnight case
  if (hour === 24) hour = 0;

  // Create a UTC date with the same numeric values
  const localAsUtc = Date.UTC(year, month, day, hour, minute, second);

  // The difference is the offset
  return localAsUtc - timestamp;
}

/**
 * Gets the date string (YYYY-MM-DD) for a timestamp in the specified timezone.
 *
 * @param timestamp - Unix timestamp in milliseconds
 * @param timezone - IANA timezone string
 * @returns Date string in YYYY-MM-DD format
 */
export function getDateStringInTimezone(
  timestamp: number,
  timezone: string
): string {
  const tz = getValidTimezone(timezone);

  const formatter = getCachedFormatter("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return formatter.format(new Date(timestamp));
}

/**
 * Gets the year, month, and day components of a timestamp in the specified timezone.
 *
 * @param timestamp - Unix timestamp in milliseconds
 * @param timezone - IANA timezone string
 * @returns Object with year, month (1-12), and day components
 */
export function getDatePartsInTimezone(
  timestamp: number,
  timezone: string
): { year: number; month: number; day: number } {
  const tz = getValidTimezone(timezone);

  const formatter = getCachedFormatter("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });

  const parts = formatter.formatToParts(new Date(timestamp));
  const getValue = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    return part ? parseInt(part.value, 10) : 0;
  };

  return {
    year: getValue("year"),
    month: getValue("month"),
    day: getValue("day"),
  };
}

/** Default start of the business day: sales after midnight belong to the night before. */
export const DEFAULT_BUSINESS_DAY_START_HOUR = 6;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Milliseconds after midnight at which a restaurant's business day starts
 * (decision D13). Subtract it from a timestamp to find its business day; add it
 * to calendar-day boundaries to get business-day boundaries.
 */
export function businessDayOffsetMs(restaurant: { business_day_start_hour?: number } | null | undefined): number {
  return (restaurant?.business_day_start_hour ?? DEFAULT_BUSINESS_DAY_START_HOUR) * HOUR_MS;
}

/** [start, end] of the business day containing `date`. */
export function getBusinessDayRange(date: Date, timezone: string, offsetMs: number): { start: number; end: number } {
  const start = getStartOfDayInTimezone(new Date(date.getTime() - offsetMs), timezone) + offsetMs;
  return { start, end: start + 24 * HOUR_MS - 1 };
}
