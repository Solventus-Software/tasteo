"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useStartSessionConvex, useCheckTableSessionConvex } from "@/lib/hooks/use-session";
import { SessionChoiceModal } from "@/components/restaurant/session-choice-modal";
import { AutoJoinBanner } from "@/components/restaurant/auto-join-banner";

interface TokenHandlerProps {
    token: string;
    restaurantSlug: string;
}

export function TokenHandler({ token, restaurantSlug }: TokenHandlerProps) {
    const router = useRouter();
    const [isExchanging, setIsExchanging] = useState(false);
    const [exchanged, setExchanged] = useState(false);
    const [showSessionModal, setShowSessionModal] = useState(false);
    const [sessionModalData, setSessionModalData] = useState<{
        sessionId: string;
        isLinkedTable?: boolean;
        primaryTableNumber?: string | null;
    } | null>(null);
    const [showAutoJoinBanner, setShowAutoJoinBanner] = useState(false);
    const [autoJoinCode, setAutoJoinCode] = useState<string | null>(null);

    // Guard against double execution in React Strict Mode (dev)
    const hasAttemptedExchange = useRef(false);

    // Check if we already have a guest JWT token in localStorage
    const getStoredGuestToken = useCallback(() => {
        try {
            const guestToken = localStorage.getItem(`guest_token_${restaurantSlug}`);
            if (guestToken) {
                // Verify JWT token structure (header.payload.signature)
                const parts = guestToken.split('.');
                if (parts.length === 3) {
                    try {
                        // Decode payload (middle part)
                        const payload = JSON.parse(
                            atob(parts[1].replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - parts[1].length % 4) % 4))
                        );

                        // Check expiration using 'exp' field (unix timestamp)
                        const now = Math.floor(Date.now() / 1000);
                        if (payload.exp && payload.exp > now) {
                            return guestToken;
                        }

                        // Clean up expired token
                        localStorage.removeItem(`guest_token_${restaurantSlug}`);
                    } catch (decodeError) {
                        console.error('Failed to decode JWT payload:', decodeError);
                        localStorage.removeItem(`guest_token_${restaurantSlug}`);
                    }
                }
            }
        } catch (error) {
            console.error('Error reading guest token:', error);
        }
        return null;
    }, [restaurantSlug]);

    // Use Convex hooks for session management
    const { data: tableSessionData, hasActiveSession, isLinkedTable, primaryTableNumber, isLoading: isCheckingSession } = useCheckTableSessionConvex(token);
    const startSessionMutation = useStartSessionConvex();

    // Handle session creation response
    const handleSessionCreated = useCallback((sessionData: { sessionId: string; sessionCode: string; deviceSessionId: string; guestToken: string; tableNumber?: string }) => {
        try {
            localStorage.setItem(`guest_token_${restaurantSlug}`, sessionData.guestToken);
            localStorage.removeItem(`session_id_${restaurantSlug}`);
            localStorage.removeItem(`device_session_id_${restaurantSlug}`);

            // Store session code for display (only for creators)
            if (sessionData.sessionCode) {
                localStorage.setItem(`session_code_${restaurantSlug}`, sessionData.sessionCode);
            }

            // Dispatch custom event to notify useSession hook
            window.dispatchEvent(new CustomEvent('guestTokenUpdated'));
        } catch (error) {
            console.error('Failed to store session info:', error);
        }

        setAutoJoinCode(sessionData.sessionCode);
        setShowAutoJoinBanner(true);
        setExchanged(true);
        router.replace(`/${restaurantSlug}`, { scroll: false });
    }, [restaurantSlug, router]);

    // Handle session creation error
    const handleSessionError = useCallback((error: Error) => {

        // Check if it's an active session exists error
        if (error.message.includes('Active session already exists') || error.message.includes('CONFLICT')) {

            // Get session ID from table session data
            if (tableSessionData?.session?._id) {
                const sessionInfo = {
                    sessionId: tableSessionData.session._id,
                };
                setSessionModalData(sessionInfo);
                setShowSessionModal(true);

                // Store pending session for persistent join button
                const pendingSession = {
                    sessionId: tableSessionData.session._id,
                    tableToken: token,
                };
                localStorage.setItem(`pending_session_${restaurantSlug}`, JSON.stringify(pendingSession));

                // Dispatch event for SessionJoinButton component
                window.dispatchEvent(new CustomEvent('pendingSessionJoin', {
                    detail: pendingSession
                }));

                setIsExchanging(false);
                return;
            }
        }

        // For other errors, log and let the user continue viewing the menu
        console.error("Token exchange failed:", error.message);
        setExchanged(true);
        router.replace(`/${restaurantSlug}`, { scroll: false });
    }, [tableSessionData, token, restaurantSlug, router]);

    const exchangeTokenForSession = useCallback(async () => {
        setIsExchanging(true);

        try {
            // Use Convex startSession mutation
            const result = await startSessionMutation.mutateAsync({
                qrToken: token,
                userAgent: navigator.userAgent,
                deviceType: getDeviceType(),
            });

            handleSessionCreated({
                sessionId: result.sessionId,
                sessionCode: result.sessionCode,
                deviceSessionId: result.deviceSessionId,
                guestToken: result.guestToken,
                tableNumber: result.tableNumber,
            });
        } catch (error) {
            handleSessionError(error instanceof Error ? error : new Error('Unknown error'));
        } finally {
            setIsExchanging(false);
        }
    }, [token, startSessionMutation, handleSessionCreated, handleSessionError]);

    useEffect(() => {
        // Guard against double execution in React Strict Mode (dev)
        if (hasAttemptedExchange.current) {
            return;
        }

        // Wait for the table session check to complete before deciding what to do
        if (isCheckingSession) {
            return;
        }

        if (!isExchanging && !exchanged) {
            // Check for stored guest JWT token first
            const storedGuestToken = getStoredGuestToken();
            if (storedGuestToken) {
                hasAttemptedExchange.current = true;
                setExchanged(true);
                router.replace(`/${restaurantSlug}`, { scroll: false });
                return;
            }

            // If table already has an active session, show join modal instead of trying to create a new one
            if (hasActiveSession && tableSessionData?.session?._id) {
                hasAttemptedExchange.current = true;
                const sessionInfo = {
                    sessionId: tableSessionData.session._id,
                    isLinkedTable: isLinkedTable,
                    primaryTableNumber: primaryTableNumber,
                };
                setSessionModalData(sessionInfo);
                setShowSessionModal(true);

                // Store pending session for persistent join button
                const pendingSession = {
                    sessionId: tableSessionData.session._id,
                    tableToken: token,
                };
                localStorage.setItem(`pending_session_${restaurantSlug}`, JSON.stringify(pendingSession));

                // Dispatch event for SessionJoinButton component
                window.dispatchEvent(new CustomEvent('pendingSessionJoin', {
                    detail: pendingSession
                }));
                return;
            }

            // No active session - create a new one
            hasAttemptedExchange.current = true;
            exchangeTokenForSession();
        }
    }, [isExchanging, exchanged, restaurantSlug, router, getStoredGuestToken, exchangeTokenForSession, isCheckingSession, hasActiveSession, isLinkedTable, primaryTableNumber, tableSessionData, token]);

    const getDeviceType = (): 'mobile' | 'tablet' | 'desktop' => {
        const ua = navigator.userAgent;
        if (/iPad|Tablet/i.test(ua)) return 'tablet';
        if (/Mobile|Android|iPhone|iPod|BlackBerry|IEMobile/i.test(ua)) return 'mobile';
        return 'desktop';
    };

    // Silent operation - no loading UI shown to user
    // User can browse menu while session is being created in background
    return (
        <>
            {showAutoJoinBanner && autoJoinCode && (
                <AutoJoinBanner
                    sessionCode={autoJoinCode}
                    tableToken={token}
                    restaurantSlug={restaurantSlug}
                    onDismiss={() => {
                        setShowAutoJoinBanner(false);
                        setAutoJoinCode(null);
                    }}
                />
            )}

            {showSessionModal && sessionModalData && (
                <SessionChoiceModal
                    isOpen={showSessionModal}
                    sessionId={sessionModalData.sessionId}
                    tableToken={token}
                    restaurantSlug={restaurantSlug}
                    isLinkedTable={sessionModalData.isLinkedTable}
                    primaryTableNumber={sessionModalData.primaryTableNumber}
                    onClose={() => {
                        setShowSessionModal(false);
                        // Don't clear sessionModalData - keep it for reopening
                        // Still allow user to browse menu
                        setExchanged(true);
                        router.replace(`/${restaurantSlug}`, { scroll: false });
                    }}
                />
            )}

        </>
    );
}
