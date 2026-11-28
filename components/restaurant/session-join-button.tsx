"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Users } from "lucide-react";
import { SessionChoiceModal } from "./session-choice-modal";

export function SessionJoinButton() {
    const t = useTranslations("session.banner");
    const params = useParams();
    const restaurantSlug = params.slug as string;

    const [showModal, setShowModal] = useState(false);
    const [sessionData, setSessionData] = useState<{
        sessionId: string;
        tableToken: string;
    } | null>(null);
    const [isReady, setIsReady] = useState(false);

    // Listen for pending session join events
    useEffect(() => {
        const handlePendingSession = (event: CustomEvent) => {
            setSessionData(event.detail);
            setIsReady(true);
        };

        const handleSessionJoined = () => {
            setSessionData(null);
            localStorage.removeItem(`pending_session_${restaurantSlug}`);
        };

        window.addEventListener('pendingSessionJoin', handlePendingSession as EventListener);
        window.addEventListener('sessionJoined', handleSessionJoined);

        // Check if user already has an active session - if so, clear pending
        const existingToken = localStorage.getItem(`guest_token_${restaurantSlug}`);
        if (existingToken) {
            // User already joined, clean up pending session
            localStorage.removeItem(`pending_session_${restaurantSlug}`);
            setIsReady(true);
            return;
        }

        // Check if there's already a pending session in localStorage
        const stored = localStorage.getItem(`pending_session_${restaurantSlug}`);
        if (stored) {
            try {
                const parsed = JSON.parse(stored);
                setSessionData(parsed);
            } catch (e) {
                console.error('[SessionJoinButton] Failed to parse stored session:', e);
            }
        }

        // Mark as ready after checking localStorage (prevents flash)
        setIsReady(true);

        return () => {
            window.removeEventListener('pendingSessionJoin', handlePendingSession as EventListener);
            window.removeEventListener('sessionJoined', handleSessionJoined);
        };
    }, [restaurantSlug]);

    // Don't show banner until we've checked localStorage and confirmed there's a pending session
    if (!isReady || !sessionData) {
        return null;
    }

    return (
        <>
            {/* Subtle Join Session Banner - Bottom of screen */}
            <div className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-200 shadow-lg">
                <div className="max-w-screen-xl mx-auto px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                        {/* Left: Icon and text */}
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className="flex-shrink-0 h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center">
                                <Users className="h-4 w-4 text-gray-600" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-900 truncate">
                                    {t("title")}
                                </p>
                                <p className="text-xs text-gray-500 truncate">
                                    {t("description")}
                                </p>
                            </div>
                        </div>

                        {/* Right: Join button */}
                        <button
                            onClick={() => setShowModal(true)}
                            className="flex-shrink-0 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 active:bg-gray-100 transition-colors"
                        >
                            {t("viewOptions")}
                        </button>
                    </div>
                </div>
            </div>

            {/* Session Choice Modal */}
            <SessionChoiceModal
                isOpen={showModal}
                sessionId={sessionData.sessionId}
                tableToken={sessionData.tableToken}
                restaurantSlug={restaurantSlug}
                onClose={() => {
                    setShowModal(false);
                    // Keep sessionData so banner remains visible
                }}
            />
        </>
    );
}
