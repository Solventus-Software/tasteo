import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import {
  getRestaurantIdFromRequest,
  withApiTelemetry,
} from "@/lib/observability/with-api-telemetry";

export const POST = withApiTelemetry(
  {
    routeKey: "/api/stripe/connect/account",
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
    const { restaurantId, country = "ES", email } = body;

    if (!restaurantId) {
      return NextResponse.json(
        { error: "Restaurant ID is required" },
        { status: 400 }
      );
    }

    // Create Stripe Connect account via Convex action
    const result = await convex.action(api.stripeConnect.createConnectAccount, {
      restaurantId: restaurantId as Id<"restaurants">,
      country,
      email,
    });

    if (!result.success) {
      const statusCode =
        result.error === "Restaurant already has a Stripe account"
          ? 400
          : result.error === "Unauthorized" ||
              result.error === "Access denied to this restaurant"
            ? 403
            : 500;
      return NextResponse.json({ error: result.error }, { status: statusCode });
    }

    return NextResponse.json({
      accountId: result.accountId,
      success: true,
    });
  } catch (error) {
    console.error("Stripe Connect account creation error:", error);
    return NextResponse.json(
      { error: "Failed to create Stripe Connect account" },
      { status: 500 }
    );
  }
  }
);

export const GET = withApiTelemetry(
  {
    routeKey: "/api/stripe/connect/account",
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

    const { searchParams } = new URL(request.url);
    const restaurantId = searchParams.get("restaurantId");

    if (!restaurantId) {
      return NextResponse.json(
        { error: "Restaurant ID is required" },
        { status: 400 }
      );
    }

    // Get account status via Convex action
    const result = await convex.action(
      api.stripeConnect.getConnectAccountStatus,
      {
        restaurantId: restaurantId as Id<"restaurants">,
      }
    );

    if (!result.success) {
      const statusCode =
        result.error === "Unauthorized" ||
        result.error === "Access denied to this restaurant"
          ? 403
          : 500;
      return NextResponse.json({ error: result.error }, { status: statusCode });
    }

    if (!result.hasAccount) {
      return NextResponse.json({
        hasAccount: false,
        accountStatus: null,
      });
    }

    return NextResponse.json({
      hasAccount: true,
      accountId: result.accountId,
      accountStatus: result.accountStatus,
    });
  } catch (error) {
    console.error("Stripe Connect account fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch Stripe Connect account" },
      { status: 500 }
    );
  }
  }
);
