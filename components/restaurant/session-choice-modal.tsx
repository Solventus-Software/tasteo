"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useExchangeToken } from "@/lib/hooks/use-guest-orders";
import { X, Users, Link2 } from "lucide-react";
import {
    InputOTP,
    InputOTPGroup,
    InputOTPSlot,
} from "@/components/ui/input-otp";

interface SessionChoiceModalProps {
    isOpen: boolean;
    sessionId: string;
    tableToken: string;
    restaurantSlug: string;
    isLinkedTable?: boolean;
    primaryTableNumber?: string | null;
    onClose: () => void;
}

export function SessionChoiceModal({
    isOpen,
    sessionId,
    tableToken,
    restaurantSlug,
    isLinkedTable,
    primaryTableNumber,
    onClose,
}: SessionChoiceModalProps) {
    const t = useTranslations("session");
    const router = useRouter();
    const [isProcessing, setIsProcessing] = useState(false);
    const [sessionCodeInput, setSessionCodeInput] = useState("");
    const [showCodeInput, setShowCodeInput] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const exchangeTokenMutation = useExchangeToken();

    const handleMutationSuccess = (sessionData: {
        token: string;
        session_id: string;
        restaurant: { id: string; name: string; slug: string };
        table: { id: string; table_number: string };
        tableSession: { id: string; session_code: string | null; is_new: boolean };
    }) => {
        // Store guest token
        if (sessionData.token) {
            localStorage.setItem(`guest_token_${restaurantSlug}`, sessionData.token);
            window.dispatchEvent(new CustomEvent('guestTokenUpdated'));
        }

        // Clear pending session since we've successfully joined
        localStorage.removeItem(`pending_session_${restaurantSlug}`);

        // Notify SessionJoinButton to hide the banner
        window.dispatchEvent(new CustomEvent('sessionJoined'));

        setError(null);
        setIsProcessing(false);
        onClose();
        router.replace(`/${restaurantSlug}`, { scroll: false });
    };

    const handleMutationError = (error: Error) => {
        console.error("Session choice failed:", error.message);
        setIsProcessing(false);

        // Show user-friendly error message
        if (error.message.includes("Invalid session code")) {
            setError(t("modal.errors.incorrectCode"));
        } else if (error.message.includes("Too many attempts")) {
            setError(t("modal.errors.tooManyAttempts"));
        } else if (error.message.includes("Session not found")) {
            setError(t("modal.errors.sessionInactive"));
        } else {
            setError(t("modal.errors.joinFailed"));
        }
    };

    const getDeviceType = (): 'mobile' | 'tablet' | 'desktop' => {
        const ua = navigator.userAgent;
        if (/iPad|Tablet/i.test(ua)) return 'tablet';
        if (/Mobile|Android|iPhone|iPod|BlackBerry|IEMobile/i.test(ua)) return 'mobile';
        return 'desktop';
    };

    const handleJoin = async () => {
        if (isProcessing) return;

        // If code input not shown yet, show it
        if (!showCodeInput) {
            setShowCodeInput(true);
            setError(null);
            return;
        }

        // Validate session code is entered
        if (!sessionCodeInput.trim()) {
            setError(t("modal.join.codeRequired"));
            return;
        }

        setError(null);
        setIsProcessing(true);
        exchangeTokenMutation.mutate(
            {
                token: tableToken,
                user_agent: navigator.userAgent,
                device_type: getDeviceType(),
                screen_resolution: `${screen.width}x${screen.height}`,
                joinSessionId: sessionId, // Explicit join
                sessionCode: sessionCodeInput.trim(), // SECURITY: Required to validate access
            },
            {
                onSuccess: handleMutationSuccess,
                onError: handleMutationError,
            }
        );
    };

    // Start new session handler - currently commented out in UI but kept for future use
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const handleStartNew = async () => {
        if (isProcessing) return;

        setIsProcessing(true);
        exchangeTokenMutation.mutate(
            {
                token: tableToken,
                user_agent: navigator.userAgent,
                device_type: getDeviceType(),
                screen_resolution: `${screen.width}x${screen.height}`,
                createNew: true, // Explicit new session
            },
            {
                onSuccess: handleMutationSuccess,
                onError: handleMutationError,
            }
        );
    };

    // Slide-up animation state
    const [translateY, setTranslateY] = useState(1000);
    const [backdropOpacity, setBackdropOpacity] = useState(0);

    // Trigger slide-up animation
    useEffect(() => {
        if (isOpen) {
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    setTranslateY(0);
                    setBackdropOpacity(1);
                });
            });
        } else {
            setTranslateY(1000);
            setBackdropOpacity(0);
        }
    }, [isOpen]);

    // Prevent body scroll when modal is open
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = "hidden";
        } else {
            document.body.style.overflow = "";
        }
        return () => {
            document.body.style.overflow = "";
        };
    }, [isOpen]);

    if (!isOpen) {
        return null;
    }

    return (
        <div className="fixed inset-0 z-[60]">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-black/30 backdrop-blur-sm"
                style={{
                    opacity: backdropOpacity,
                    transition: "opacity 0.3s ease-out",
                }}
                onClick={onClose}
            />

            {/* Modal - Mobile-first bottom sheet style */}
            <div
                className="absolute inset-x-0 bottom-0 rounded-t-3xl md:rounded-2xl md:top-1/2 md:left-1/2 md:bottom-auto md:max-w-md md:w-full md:mx-4 bg-white shadow-2xl"
                style={{
                    transform: translateY > 0 ? `translateY(${translateY}px)` : (window.innerWidth >= 768 ? 'translate(-50%, -50%)' : 'translateY(0)'),
                    transition: "transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)",
                }}
            >
                {/* Drag Handle (mobile only) */}
                <div className="md:hidden flex justify-center pt-3 pb-2">
                    <div className="w-10 h-1 bg-gray-300 rounded-full" />
                </div>

                {/* Close button (desktop) */}
                <button
                    onClick={onClose}
                    className="hidden md:block absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors z-10"
                    disabled={isProcessing}
                >
                    <X className="h-5 w-5" />
                </button>

                {/* Content */}
                <div className="px-6 pb-6 md:pt-6 max-h-[85vh] md:max-h-[90vh] overflow-y-auto">
                    {/* Header */}
                    <div className="text-center mb-6">
                        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-gray-100 mb-3">
                            <Users className="h-6 w-6 text-gray-600" />
                        </div>
                        <h2 className="text-xl font-bold text-gray-900 mb-2">
                            {t("modal.title")}
                        </h2>
                        <p className="text-gray-500 text-sm">
                            {t("modal.description")}
                        </p>
                        {isLinkedTable && primaryTableNumber && (
                            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-full text-sm">
                                <Link2 className="h-4 w-4" />
                                <span>{t("modal.linkedTable", { tableNumber: primaryTableNumber })}</span>
                            </div>
                        )}
                    </div>

                    {/* Options */}
                    <div className="space-y-3">
                        {/* Join Option - Expandable Card */}
                        {!showCodeInput ? (
                            <button
                                onClick={handleJoin}
                                disabled={isProcessing}
                                className="w-full p-4 text-left border-2 border-gray-200 rounded-xl hover:border-gray-300 hover:bg-gray-50 transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-gray-100 group-hover:bg-gray-200 flex items-center justify-center transition-colors">
                                            <Users className="h-5 w-5 text-gray-600" />
                                        </div>
                                        <div className="flex-1">
                                            <div className="font-semibold text-gray-900 mb-0.5">
                                                {t("modal.join.title")}
                                            </div>
                                            <div className="text-sm text-gray-500">
                                                {t("modal.join.description")}
                                            </div>
                                        </div>
                                    </div>
                                    <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                    </svg>
                                </div>
                            </button>
                        ) : (
                            <div className="border-2 border-gray-200 rounded-xl p-4 bg-gray-50">
                                <div className="flex items-center gap-3 mb-4">
                                    <button
                                        onClick={() => setShowCodeInput(false)}
                                        className="flex-shrink-0 w-8 h-8 rounded-full hover:bg-gray-200 flex items-center justify-center transition-colors"
                                    >
                                        <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                        </svg>
                                    </button>
                                    <div className="flex-1">
                                        <div className="font-semibold text-gray-900">
                                            {t("modal.join.title")}
                                        </div>
                                    </div>
                                </div>

                                <div className="mb-4">
                                    <label className="block text-sm font-medium text-gray-700 mb-3 text-center">
                                        {t("modal.join.codeLabel")}
                                    </label>
                                    <div className="flex justify-center">
                                        <InputOTP
                                            maxLength={4}
                                            value={sessionCodeInput}
                                            onChange={(value) => {
                                                setSessionCodeInput(value);
                                                setError(null); // Clear error on input change
                                            }}
                                            autoFocus
                                            disabled={isProcessing}
                                        >
                                            <InputOTPGroup>
                                                <InputOTPSlot index={0} />
                                                <InputOTPSlot index={1} />
                                                <InputOTPSlot index={2} />
                                                <InputOTPSlot index={3} />
                                            </InputOTPGroup>
                                        </InputOTP>
                                    </div>

                                    {/* Error message */}
                                    {error && (
                                        <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                                            <p className="text-sm text-red-600 text-center font-medium">
                                                {error}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                <button
                                    onClick={handleJoin}
                                    disabled={isProcessing || sessionCodeInput.length !== 4}
                                    className="w-full bg-gray-900 hover:bg-gray-800 active:bg-gray-700 disabled:bg-gray-400 disabled:cursor-not-allowed py-3 rounded-lg font-semibold text-white transition-colors duration-200"
                                >
                                    {isProcessing ? t("modal.processing") : t("modal.join.submit")}
                                </button>
                            </div>
                        )}

                        {/* Divider - HIDDEN FOR NOW */}
                        {/* {!showCodeInput && (
                            <div className="relative py-2">
                                <div className="absolute inset-0 flex items-center">
                                    <div className="w-full border-t border-gray-200" />
                                </div>
                                <div className="relative flex justify-center text-xs">
                                    <span className="px-3 bg-white text-gray-400">or</span>
                                </div>
                            </div>
                        )} */}

                        {/* Start New Option - Card Button - HIDDEN FOR NOW */}
                        {/* {!showCodeInput && (
                            <button
                                onClick={handleStartNew}
                                disabled={isProcessing}
                                className="w-full p-4 text-left border-2 border-gray-200 rounded-xl hover:border-gray-300 hover:bg-gray-50 transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-gray-100 group-hover:bg-gray-200 flex items-center justify-center transition-colors">
                                            <UserPlus className="h-5 w-5 text-gray-600" />
                                        </div>
                                        <div className="flex-1">
                                            <div className="font-semibold text-gray-900 mb-0.5">
                                                {t("modal.startNew.title")}
                                            </div>
                                            <div className="text-sm text-gray-500">
                                                {t("modal.startNew.description")}
                                            </div>
                                        </div>
                                    </div>
                                    <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                    </svg>
                                </div>
                            </button>
                        )} */}
                    </div>

                    {/* Mobile safe area */}
                    <div className="h-6 md:hidden" />
                </div>
            </div>
        </div>
    );
}

