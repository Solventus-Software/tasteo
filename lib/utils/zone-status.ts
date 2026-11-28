import type { ZoneStatus } from "@/components/pos/types"

/**
 * Get the status for a specific zone from the zone_statuses array.
 * Returns { preparing: false, ready: false } if the zone isn't found.
 */
export function getZoneStatus(
  zoneStatuses: ZoneStatus[] | undefined,
  zoneId: string
): { preparing: boolean; ready: boolean } {
  const entry = zoneStatuses?.find((z) => z.zone_id === zoneId)
  return {
    preparing: entry?.preparing ?? false,
    ready: entry?.ready ?? false,
  }
}

/**
 * Returns true if any zone is preparing but not yet ready.
 */
export function hasUnfinishedZones(
  zoneStatuses: ZoneStatus[] | undefined
): boolean {
  if (!zoneStatuses || zoneStatuses.length === 0) return false
  return zoneStatuses.some((z) => z.preparing && !z.ready)
}

/**
 * Returns true if any zone has started preparing.
 */
export function hasAnyZonePreparing(
  zoneStatuses: ZoneStatus[] | undefined
): boolean {
  if (!zoneStatuses || zoneStatuses.length === 0) return false
  return zoneStatuses.some((z) => z.preparing)
}
