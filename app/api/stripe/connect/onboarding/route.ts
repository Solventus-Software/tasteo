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
    routeKey: "/api/stripe/connect/onboarding",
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
    const { accountId, type = "embedded" } = body;

    if (!accountId) {
      return NextResponse.json(
        { error: "Account ID is required" },
        { status: 400 }
      );
    }

    // Create onboarding session via Convex action
    const result = await convex.action(api.stripeConnect.createOnboardingSession, {
      accountId,
      type,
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

    // Return appropriate response based on onboarding type
    if (result.clientSecret) {
      return NextResponse.json({
        clientSecret: result.clientSecret,
        accountId: result.accountId,
      });
    } else {
      return NextResponse.json({
        url: result.url,
        accountId: result.accountId,
      });
    }
  } catch (error) {
    console.error("Stripe Connect onboarding error:", error);
    return NextResponse.json(
      { error: "Failed to create onboarding session" },
      { status: 500 }
    );
  }
  }
);

export const GET = withApiTelemetry(
  {
    routeKey: "/api/stripe/connect/onboarding",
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
    const result = await convex.action(api.stripeConnect.getConnectAccountStatus, {
      restaurantId: restaurantId as Id<"restaurants">,
    });

    if (!result.success) {
      const statusCode =
        result.error === "Unauthorized" ||
        result.error === "Access denied to this restaurant"
          ? 403
          : result.error === "Restaurant not found" ||
              result.error === "User not found"
            ? 404
            : 500;
      return NextResponse.json({ error: result.error }, { status: statusCode });
    }

    if (!result.hasAccount) {
      return NextResponse.json({
        error: "No Stripe account found for this restaurant",
      }, { status: 400 });
    }

    return NextResponse.json({
      accountId: result.accountId,
      onboardingComplete: result.accountStatus?.onboardingComplete,
      chargesEnabled: result.accountStatus?.chargesEnabled,
      payoutsEnabled: result.accountStatus?.payoutsEnabled,
      requirementsCurrentlyDue: result.accountStatus?.requirementsCurrentlyDue || [],
      requirementsEventuallyDue: result.accountStatus?.requirementsEventuallyDue || [],
    });
  } catch (error) {
    console.error("Stripe Connect onboarding status error:", error);
    return NextResponse.json(
      { error: "Failed to fetch onboarding status" },
      { status: 500 }
    );
  }
  }
);
