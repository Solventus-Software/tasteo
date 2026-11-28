"use client";

import { msg } from "@/lib/i18n/msg"
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { X, Users } from "lucide-react";
import { useExchangeToken } from "@/lib/hooks/use-guest-orders";
import { Button } from "@/components/ui/button";

interface AutoJoinBannerProps {
    sessionCode: string;
    tableToken: string;
    restaurantSlug: string;
    onDismiss: () => void;
}

export function AutoJoinBanner({
    sessionCode,
    tableToken,
    restaurantSlug,
    onDismiss,
}: AutoJoinBannerProps) {
    const t = useTranslations("session");
    const router = useRouter();
    const [isVisible, setIsVisible] = useState(false); // Start hidden to prevent flash
    const [isStartingNew, setIsStartingNew] = useState(false);

    // Show banner after mount (prevents flash on page load)
    useEffect(() => {
        // Small delay to ensure component is ready
        const showTimer = setTimeout(() => setIsVisible(true), 50);
        return () => clearTimeout(showTimer);
    }, []);

    // Auto-dismiss after 10 seconds
    useEffect(() => {
        const timer = setTimeout(() => {
            setIsVisible(false);
            onDismiss();
        }, 10000);

        return () => clearTimeout(timer);
    }, [onDismiss]);

    const exchangeTokenMutation = useExchangeToken();

    const handleStartNew = () => {
        setIsStartingNew(true);
        exchangeTokenMutation.mutate(
            {
                token: tableToken,
                user_agent: navigator.userAgent,
                device_type: getDeviceType(),
                screen_resolution: `${screen.width}x${screen.height}`,
                createNew: true,
            },
            {
                onSuccess: (sessionData) => {
                    if (sessionData.token) {
                        localStorage.setItem(`guest_token_${restaurantSlug}`, sessionData.token);

                        // Store new session code
                        if (sessionData.tableSession?.session_code) {
                            localStorage.setItem(`session_code_${restaurantSlug}`, sessionData.tableSession.session_code);
                        }

                        window.dispatchEvent(new CustomEvent('guestTokenUpdated'));
                    }

                    setIsStartingNew(false);
                    onDismiss();
                    router.replace(`/${restaurantSlug}`, { scroll: false });
                },
                onError: (error) => {
                    console.error("Failed to start new session:", error.message);
                    setIsStartingNew(false);
                    alert(t("autoJoin.startFailed"));
                },
            }
        );
    };

    const getDeviceType = (): 'mobile' | 'tablet' | 'desktop' => {
        const ua = navigator.userAgent;
        if (/iPad|Tablet/i.test(ua)) return 'tablet';
        if (/Mobile|Android|iPhone|iPod|BlackBerry|IEMobile/i.test(ua)) return 'mobile';
        return 'desktop';
    };

    if (!isVisible) return null;

    return (
        <div className="fixed top-0 left-0 right-0 z-50 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-blue-200 shadow-md animate-in slide-in-from-top duration-300">
            <div className="max-w-screen-xl mx-auto px-4 py-3">
                <div className="flex items-center justify-between gap-4">
                    {/* Left: Status */}
                    <div className="flex items-center gap-3 flex-1">
                        <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                            <Users className="h-5 w-5 text-blue-600" />
                        </div>
                        <div className="flex-1">
                            <p className="text-sm font-semibold text-gray-900">
                                {t("autoJoin.title")}
                            </p>
                            <p className="text-xs text-gray-600">
                                {t("autoJoin.description", { code: sessionCode })}
                            </p>
                        </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-2">
                        <Button
                            onClick={handleStartNew}
                            disabled={isStartingNew}
                            variant="outline"
                            size="sm"
                            className="border-blue-600 text-blue-700 hover:bg-blue-100 font-medium whitespace-nowrap"
                        >
                            {isStartingNew ? t("autoJoin.starting") : t("autoJoin.startNewTab")}
                        </Button>
                        <button
                            onClick={() => {
                                setIsVisible(false);
                                onDismiss();
                            }}
                            className="text-gray-400 hover:text-gray-600 transition-colors p-1"
                            aria-label={msg("Cerrar")}
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
