import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { withApiTelemetry } from "@/lib/observability/with-api-telemetry";

/**
 * GET /api/user/me
 * Returns the current user's information from the database
 */
export const GET = withApiTelemetry(
  {
    routeKey: "/api/user/me",
  },
  async () => {
  try {
    // Get Clerk user ID and token
    const { userId: clerkUserId, getToken } = await auth();

    if (!clerkUserId) {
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

    // Fetch user from Convex
    const user = await convex.query(api.users.getCurrentUserQuery);

    if (!user) {
      return NextResponse.json(
        { error: "User not found in database" },
        { status: 404 }
      );
    }

    return NextResponse.json(user);
  } catch (error) {
    console.error("Error fetching user:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
  }
);
