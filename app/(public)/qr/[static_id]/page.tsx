import { LinkError } from "@/components/restaurant/link-error";
import { redirect } from "next/navigation";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";

const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

interface QREntryPageProps {
    params: Promise<{
        static_id: string;
    }>;
}

export default async function QREntryPage({ params }: QREntryPageProps) {
    const { static_id } = await params;
    // static_id is now the UUID token directly

    let redirectPath: string | null = null;

    try {

        // Look up table by QR token UUID via Convex
        const table = await convex.query(api.public.getTableByQRToken, {
            token: static_id,
        });

        if (!table) {
            // Don't return here, let it fall through to the error JSX
        } else {
            // Use the UUID directly as the token (no separate token generation needed)
            const token = static_id;

            // Set redirect path
            redirectPath = `/${table.restaurantSlug}/menu?token=${token}`;
        }
    } catch (error: unknown) {
        console.error("QR processing error:", error);
        console.error("Error type:", (error as Error)?.constructor?.name);
        console.error("Error message:", (error as Error)?.message);
    } finally {
        // Call redirect in finally block if we have a redirect path
        if (redirectPath) {
            redirect(redirectPath);
        }
    }

    // Show error UI if we reach here (no redirect occurred)
    return <LinkError kind="qr" />;
}
