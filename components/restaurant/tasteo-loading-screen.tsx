"use client";

import { useEffect, useState } from "react";
import { TasteoLogo } from "@/components/ui/tasteo-logo";

interface TasteoLoadingScreenProps {
    isLoading: boolean;
    onAnimationComplete?: () => void;
    /** Optional message to display below the logo */
    message?: string;
}

export function TasteoLoadingScreen({
    isLoading,
    onAnimationComplete,
    message
}: TasteoLoadingScreenProps) {
    const [isVisible, setIsVisible] = useState(true);

    useEffect(() => {
        if (!isLoading) {
            // Start fade out after a brief delay
            const timer = setTimeout(() => {
                setIsVisible(false);

                // Complete animation after fade completes
                const completeTimer = setTimeout(() => {
                    onAnimationComplete?.();
                }, 800); // Match fade duration

                return () => clearTimeout(completeTimer);
            }, 300); // Small delay before starting fade

            return () => clearTimeout(timer);
        }
    }, [isLoading, onAnimationComplete]);

    return (
        <div
            className={`fixed inset-0 z-50 flex items-center justify-center transition-opacity duration-800 ease-out ${
                isVisible ? 'opacity-100' : 'opacity-0'
            }`}
            style={{
                background: 'linear-gradient(135deg, #FF944D 0%, #F74557 100%)',
                pointerEvents: isVisible ? 'all' : 'none',
            }}
        >
            {/* Animated Tasteo Logo - positioned absolutely so message doesn't shift it */}
            <div className="animate-pulse-smooth">
                <TasteoLogo
                    className="w-20 h-20 text-white drop-shadow-2xl"
                />
            </div>

            {/* Optional message - positioned absolutely below the logo */}
            {message && (
                <p className="absolute top-1/2 mt-16 text-white/90 text-sm font-medium tracking-wide">
                    {message}
                </p>
            )}

            {/* Custom CSS animations */}
            <style jsx>{`
                @keyframes pulse-smooth {
                    0%, 100% {
                        transform: scale(1);
                        opacity: 0.9;
                    }
                    50% {
                        transform: scale(1.05);
                        opacity: 1;
                    }
                }

                .animate-pulse-smooth {
                    animation: pulse-smooth 2.5s ease-in-out infinite;
                }
            `}</style>
        </div>
    );
}