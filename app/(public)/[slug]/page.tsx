import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { RestaurantLanding } from "@/components/restaurant/restaurant-landing";
import { notFound, redirect } from "next/navigation";

const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

interface RestaurantLandingPageProps {
    params: Promise<{
        slug: string;
    }>;
    searchParams: Promise<{
        token?: string;
        [key: string]: string | undefined;
    }>;
}

export default async function RestaurantLandingPage({
    params,
    searchParams,
}: RestaurantLandingPageProps) {
    const { slug } = await params;
    const queryParams = await searchParams;

    // Backward compatibility: if token is present, redirect to menu page
    // This handles old QR codes that point to /{slug}?token=xxx
    if (queryParams.token) {
        const queryString = new URLSearchParams(
            Object.entries(queryParams).filter(([, v]) => v !== undefined) as [string, string][]
        ).toString();
        redirect(`/${slug}/menu?${queryString}`);
    }

    let restaurant = null;

    try {
        // Fetch restaurant data via Convex
        const result = await convex.query(api.public.getRestaurant, {
            slug,
        });

        restaurant = {
            id: String(result.id),
            name: result.name,
            slug: result.slug,
            description: result.description || undefined,
            address: result.address || undefined,
            contact_phone: result.phone || undefined,
            logo_url: result.logo_url || undefined,
            cover_image_url: result.cover_image_url || undefined,
            google_place_id: result.google_place_id || undefined,
            // accent_color is not yet exposed in public query, will use default
        };
    } catch (error) {
        console.error("Error fetching restaurant:", error);
        // Restaurant not found or inactive
        notFound();
    }

    if (!restaurant) {
        notFound();
    }

    return <RestaurantLanding restaurant={restaurant} slug={slug} />;
}
