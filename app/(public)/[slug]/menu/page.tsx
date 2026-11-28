import { LinkError } from "@/components/restaurant/link-error";
import { PublicMenuView } from "../menu-view";
import { TokenHandler } from "../token-handler";
import { SessionJoinButton } from "@/components/restaurant/session-join-button";
import { PaymentStatus } from "../payment-status";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";

const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

interface MenuPageProps {
    params: Promise<{
        slug: string;
    }>;
    searchParams: Promise<{
        token?: string;
        success?: string;
        session_id?: string;
        canceled?: string;
    }>;
}

export default async function MenuPage({
    params,
    searchParams,
}: MenuPageProps) {
    const { slug } = await params;
    const { token, success, session_id, canceled } = await searchParams;

    let tokenData = null;
    let tokenError = null;

    // Server-side token validation if token exists
    if (token) {
        try {
            // Validate the QR token via Convex
            const result = await convex.query(api.public.validateQRToken, {
                token,
                expectedSlug: slug,
            });

            if (!result.valid) {
                tokenError = result.error || "Invalid token";
            } else {
                // Create tokenData in the expected format
                tokenData = {
                    id: result.tableId,
                    table_id: result.tableId,
                    restaurant_tables: {
                        id: result.tableId,
                        table_number: result.tableNumber,
                        capacity: result.capacity,
                        restaurants: result.restaurant,
                    },
                };
            }
        } catch (error) {
            console.error("Server-side token validation error:", error);
            tokenError = "Token validation failed";
        }
    }

    // Handle token errors
    if (token && tokenError) {
        return <LinkError kind="session" />;
    }

    // Handle payment success
    if (success === 'true' && session_id) {
        return <PaymentStatus type="success" slug={slug} sessionId={session_id} />;
    }

    // Handle payment cancellation
    if (canceled === 'true') {
        return <PaymentStatus type="canceled" slug={slug} />;
    }

    return (
        <>
            {/* Client component to handle token exchange and fingerprinting */}
            {tokenData && (
                <TokenHandler
                    token={token!}
                    restaurantSlug={slug}
                />
            )}

            {/* Persistent session join button */}
            <SessionJoinButton />

            {/* Main menu component */}
            <PublicMenuView restaurantSlug={slug} />
        </>
    );
}
