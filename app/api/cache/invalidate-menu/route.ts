import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { invalidateMenuLanguage } from '@/lib/cache/menu-cache';
import {
  getRestaurantIdFromRequest,
  withApiTelemetry,
} from '@/lib/observability/with-api-telemetry';

/**
 * POST /api/cache/invalidate-menu
 * Invalidate menu cache for a specific restaurant and language
 * 
 * Body: { restaurantId: string, languageCode: string }
 */
export const POST = withApiTelemetry(
  {
    routeKey: '/api/cache/invalidate-menu',
    resolveRestaurantId: async ({ request }) => getRestaurantIdFromRequest(request),
  },
  async (request: NextRequest) => {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { restaurantId, languageCode } = body;

    if (!restaurantId || !languageCode) {
      return NextResponse.json(
        { error: 'restaurantId and languageCode are required' },
        { status: 400 }
      );
    }

    await invalidateMenuLanguage(restaurantId, languageCode);

    return NextResponse.json({
      success: true,
      message: `Cache invalidated for restaurant ${restaurantId}, language ${languageCode}`,
      cacheKey: `menu:restaurant:${restaurantId}:lang:${languageCode}`
    });
  } catch (error) {
    console.error('Error invalidating menu cache:', error);
    return NextResponse.json(
      { error: 'Failed to invalidate cache' },
      { status: 500 }
    );
  }
  }
);

/**
 * GET /api/cache/invalidate-menu?restaurantId=...&languageCode=...
 * Invalidate menu cache for a specific restaurant and language (query params)
 */
export const GET = withApiTelemetry(
  {
    routeKey: '/api/cache/invalidate-menu',
    resolveRestaurantId: async ({ request }) => getRestaurantIdFromRequest(request),
  },
  async (request: NextRequest) => {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const restaurantId = searchParams.get('restaurantId');
    const languageCode = searchParams.get('languageCode');

    if (!restaurantId || !languageCode) {
      return NextResponse.json(
        { error: 'restaurantId and languageCode query parameters are required' },
        { status: 400 }
      );
    }

    await invalidateMenuLanguage(restaurantId, languageCode);

    return NextResponse.json({
      success: true,
      message: `Cache invalidated for restaurant ${restaurantId}, language ${languageCode}`,
      cacheKey: `menu:restaurant:${restaurantId}:lang:${languageCode}`
    });
  } catch (error) {
    console.error('Error invalidating menu cache:', error);
    return NextResponse.json(
      { error: 'Failed to invalidate cache' },
      { status: 500 }
    );
  }
  }
);

