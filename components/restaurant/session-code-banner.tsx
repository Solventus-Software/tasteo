"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Users } from "lucide-react";

interface SessionCodeBannerProps {
    restaurantSlug: string;
}

export function SessionCodeBanner({ restaurantSlug }: SessionCodeBannerProps) {
    const t = useTranslations("session.codeBanner");
    const [sessionCode, setSessionCode] = useState<string | null>(null);
    const [isReady, setIsReady] = useState(false);

    useEffect(() => {
        const code = localStorage.getItem(`session_code_${restaurantSlug}`);
        setSessionCode(code);
        setIsReady(true); // Mark as ready after first check

        // Listen for token updates to refresh session code
        const handleTokenUpdate = () => {
            const updatedCode = localStorage.getItem(`session_code_${restaurantSlug}`);
            setSessionCode(updatedCode);
        };

        window.addEventListener("guestTokenUpdated", handleTokenUpdate);
        return () => window.removeEventListener("guestTokenUpdated", handleTokenUpdate);
    }, [restaurantSlug]);

    // Don't show anything until we've checked localStorage (prevents flash)
    if (!isReady || !sessionCode) return null;

    return (
        <div className="bg-primary/10 border border-primary/20 rounded-lg px-3 py-2 flex items-center gap-2 text-sm">
            <Users className="w-4 h-4 text-primary" />
            <span className="text-muted-foreground">{t("label")}</span>
            <span className="font-mono font-bold text-primary tracking-wider">{sessionCode}</span>
        </div>
    );
}

