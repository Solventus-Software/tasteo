import { ConvexHttpClient } from "convex/browser";
import { NextRequest } from "next/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

type TelemetrySource = "next_api";
type RestaurantId = Id<"restaurants">;

type TelemetryContext<Context = unknown> = {
  request: NextRequest;
  context?: Context;
};

type RestaurantIdResolver<Context = unknown> = (
  input: TelemetryContext<Context>
) => Promise<RestaurantId | undefined> | RestaurantId | undefined;

type ApiRouteHandler<Context = unknown> = (
  request: NextRequest,
  context?: Context
) => Promise<Response> | Response;

interface WithApiTelemetryOptions<Context = unknown> {
  routeKey: string;
  source?: TelemetrySource;
  resolveRestaurantId?: RestaurantIdResolver<Context>;
}

const DEFAULT_SOURCE: TelemetrySource = "next_api";
const platformTechnicalApi = api.platformTechnical;

function getTelemetryConfig() {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  const ingestSecret = process.env.TELEMETRY_INGEST_SECRET?.trim();
  const off = ["0", "false", "off", "no"].includes(process.env.TELEMETRY_ENABLED?.trim().toLowerCase() ?? "");
  const doNotTrack = ["1", "true", "yes"].includes(process.env.DO_NOT_TRACK?.trim().toLowerCase() ?? "");
  if (off || doNotTrack) return { convexUrl: null, ingestSecret: null };
  return {
    convexUrl: convexUrl || null,
    ingestSecret: ingestSecret || null,
  };
}

async function ingestApiMetric(input: {
  routeKey: string;
  method: string;
  statusCode: number;
  durationMs: number;
  source: TelemetrySource;
  restaurantId?: RestaurantId;
}) {
  const { convexUrl, ingestSecret } = getTelemetryConfig();
  if (!convexUrl || !ingestSecret) {
    return;
  }

  try {
    const convex = new ConvexHttpClient(convexUrl);
    await convex.mutation(platformTechnicalApi.ingestRequestMetric, {
      ingestSecret,
      source: input.source,
      routeKey: input.routeKey,
      method: input.method,
      statusCode: input.statusCode,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      restaurantId: input.restaurantId,
      timestamp: Date.now(),
    });
  } catch (error) {
    // Do not break API routes when telemetry is unavailable.
    console.warn("[api-telemetry] failed to ingest metric", error);
  }
}

function parseRestaurantId(value: unknown): RestaurantId | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? (trimmed as RestaurantId) : undefined;
}

function getRestaurantIdFromSearchParams(request: NextRequest): RestaurantId | undefined {
  const searchParams = request.nextUrl.searchParams;
  return (
    parseRestaurantId(searchParams.get("restaurantId")) ||
    parseRestaurantId(searchParams.get("restaurant_id"))
  );
}

async function getRestaurantIdFromJsonBody(
  request: NextRequest
): Promise<RestaurantId | undefined> {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return undefined;
    }
    const body = await request.clone().json();
    return (
      parseRestaurantId(body?.restaurantId) ||
      parseRestaurantId(body?.restaurant_id) ||
      parseRestaurantId(body?.metadata?.restaurantId)
    );
  } catch {
    return undefined;
  }
}

export async function getRestaurantIdFromRequest(
  request: NextRequest
): Promise<RestaurantId | undefined> {
  return getRestaurantIdFromSearchParams(request) || (await getRestaurantIdFromJsonBody(request));
}

export function withApiTelemetry<Context = unknown>(
  options: WithApiTelemetryOptions<Context>,
  handler: ApiRouteHandler<Context>
) {
  return async (request: NextRequest, context?: Context): Promise<Response> => {
    const startedAt = Date.now();
    const source = options.source ?? DEFAULT_SOURCE;
    let restaurantId: RestaurantId | undefined;
    let statusCode = 500;

    try {
      if (options.resolveRestaurantId) {
        restaurantId = await options.resolveRestaurantId({ request, context });
      }

      const response = await handler(request, context);
      statusCode = response.status || 200;
      return response;
    } catch (error) {
      statusCode = 500;
      throw error;
    } finally {
      const durationMs = Date.now() - startedAt;
      void ingestApiMetric({
        routeKey: options.routeKey,
        method: request.method.toUpperCase(),
        statusCode,
        durationMs,
        source,
        restaurantId,
      });
    }
  };
}
