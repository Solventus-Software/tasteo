import { Redis } from '@upstash/redis';

// Initialize Redis client (reads from env vars automatically)
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export interface CachedMenu {
  restaurant: {
    id: string;
    slug: string;
    name?: string;
  };
  categories: Array<{
    id: string;
    restaurant_id: string;
    name: string;
    description?: string;
    is_active: boolean;
    sort_order: number;
    items?: Array<{
      id: string;
      restaurant_id: string;
      category_id: string;
      name: string;
      description?: string;
      price: number;
      image_url?: string;
      is_available: boolean;
      is_popular: boolean;
      preparation_time?: number;
      allergens?: string[];
      is_menu_only: boolean;
    }>;
  }>;
  language: {
    code: string;
  };
  cached_at: string;
  version: number;
}

/**
 * Invalidate menu cache for specific language only
 * Use this when: only translations for one language are updated
 */
export async function invalidateMenuLanguage(
  restaurantId: string,
  languageCode: string
): Promise<void> {
  const cacheKey = `menu:restaurant:${restaurantId}:lang:${languageCode}`;

  try {
    await redis.del(cacheKey);
    await redis.srem(`menu:restaurant:${restaurantId}:cached-langs`, languageCode);
  } catch (error) {
    console.error(`[Cache ERROR] Failed to invalidate menu language:`, error);
  }
}
