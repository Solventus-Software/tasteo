import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Free menu tier: archive free restaurants that never got a dish.
crons.daily(
  "archive-idle-free-restaurants",
  { hourUTC: 4, minuteUTC: 0 },
  internal.planAccess.archiveIdleFreeRestaurants,
  {}
);

// Retention cleanup for telemetry tables.
crons.daily(
  "cleanup-platform-telemetry",
  {
    hourUTC: 3,
    minuteUTC: 0,
  },
  internal.platformTechnical.cleanupTelemetryDataInternal,
  {}
);

// Table sessions idle for 2 hours with nothing due are closed (spec 5.3).
// Runs every 15 minutes in bounded batches; nothing on the client triggers it.
crons.interval(
  "auto-close-stale-sessions",
  { minutes: 15 },
  internal.sessions.autoCloseStaleSessionsInternal,
  {}
);

// Bounded retention sweep across every table with a time index (spec 6.7
// RetentionRun). Reschedules itself while batches are full.
crons.daily(
  "retention-sweep",
  { hourUTC: 4, minuteUTC: 0 },
  internal.retention.runRetentionSweepInternal,
  {}
);

// Pending invitations past their expiry become `expired` (spec 5.8).
crons.daily(
  "expire-staff-invitations",
  { hourUTC: 4, minuteUTC: 30 },
  internal.staff.expirePendingInvitationsInternal,
  {}
);

export default crons;

