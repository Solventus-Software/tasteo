import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import {
  getRestaurantIdFromRequest,
  withApiTelemetry,
} from "@/lib/observability/with-api-telemetry";

export const POST = withApiTelemetry(
  {
    routeKey: "/api/stripe/connect/dashboard",
    resolveRestaurantId: async ({ request }) => getRestaurantIdFromRequest(request),
  },
  async (request: NextRequest) => {
  try {
    // Authenticate user
    const { userId, getToken } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get Convex auth token
    const token = await getToken({ template: "convex" });
    if (!token) {
      return NextResponse.json(
        { error: "Failed to get authentication token" },
        { status: 401 }
      );
    }
    // One client per request: it carries this user's credentials.
    const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
    convex.setAuth(token);

    const body = await request.json();
    const { accountId } = body;

    if (!accountId) {
      return NextResponse.json(
        { error: "Account ID is required" },
        { status: 400 }
      );
    }

    // Create dashboard link via Convex action
    const result = await convex.action(api.stripeConnect.createDashboardLink, {
      accountId,
    });

    if (!result.success) {
      const statusCode =
        result.error === "Unauthorized" ||
        result.error === "Access denied to this restaurant"
          ? 403
          : result.error === "Restaurant not found for this account" ||
              result.error === "User not found"
            ? 404
            : 500;
      return NextResponse.json({ error: result.error }, { status: statusCode });
    }

    return NextResponse.json({
      url: result.url,
      accountType: result.accountType,
    });
  } catch (error) {
    console.error("Stripe dashboard link creation error:", error);

    // Extract more detailed error information
    const errorMessage =
      error instanceof Error ? error.message : "Failed to create dashboard link";
    const stripeError =
      error && typeof error === "object" && "raw" in error
        ? (error.raw as { message?: string })?.message || errorMessage
        : errorMessage;

    console.error("Detailed error:", {
      message: errorMessage,
      stripeError,
      type:
        error && typeof error === "object" && "type" in error
          ? error.type
          : undefined,
      code:
        error && typeof error === "object" && "code" in error
          ? error.code
          : undefined,
    });

    return NextResponse.json(
      { error: stripeError || errorMessage },
      { status: 500 }
    );
  }
  }
);
