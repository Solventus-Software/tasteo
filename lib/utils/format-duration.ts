/**
 * Format a session duration in minutes to a human-readable string.
 * - Under 60 minutes: "Xm" (e.g. "45m")
 * - 60+ minutes: "Xh Ym" (e.g. "1h 23m")
 */
export function formatSessionDuration(totalMinutes: number): string {
  const minutes = Math.floor(totalMinutes)
  if (minutes < 60) {
    return `${minutes}m`
  }
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${hours}h ${remainingMinutes}m`
}
