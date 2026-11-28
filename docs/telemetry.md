# Telemetry

Tasteo measures its own speed and errors so the person who runs an
installation can see when something is slow or broken. All of it stays in that
installation's own Convex database. **Nothing is sent to the Tasteo authors or
to any third party.**

## What is recorded

| What | When | Table |
| --- | --- | --- |
| Duration and status of API requests | Only if `TELEMETRY_INGEST_SECRET` is set on both Convex and Next.js | `platform_request_minute_metrics` |
| How long dashboard data takes to load | Signed-in staff | `platform_request_minute_metrics` |
| Register responsiveness (INP) | Staff on the register, at most once per value every 5 minutes | `platform_web_vital_events` |
| Browser errors | Staff in the dashboard and admins | `platform_client_error_events` |

Request and loading times are counted per minute and route, with the
restaurant id. Register speed and errors also keep the user id. Guests and the
public menu are never recorded. No IP addresses or form contents are stored; errors keep the message and stack the browser reports.

Rows are deleted after `PLATFORM_TELEMETRY_RETENTION_DAYS` days (30 by
default). Platform admins see them in **Admin → Analytics**.

The cost panel in the same place reads your Stripe fees and, if you set
`VERCEL_API_TOKEN` (and `VERCEL_TEAM_ID`), your Vercel bill. It only runs when
an admin opens it. Without those tokens it shows "unavailable".

## Turning it off

Set either of these on the Convex deployment, and on the Next.js host for API
request timing:

```bash
npx convex env set TELEMETRY_ENABLED false
# or the common convention
npx convex env set DO_NOT_TRACK 1
```

The browser then stops sending, and the backend also refuses to store
anything. The register keeps working the same way.
