"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { TasteoLogo } from "@/components/ui/tasteo-logo";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import Image from "next/image";
import Link from "next/link";

interface RestaurantHeaderProps {
    restaurantSlug?: string;
    restaurant: {
        id: string;
        name: string;
        slug: string;
        description: string;
        address: string;
        phone: string;
        logo_url: string;
        cover_image_url?: string;
        supported_languages?: string[];
    };
    activeFilters?: string[];
    onFilterToggle?: (filterId: string) => void;
    onFiltersClear?: () => void;
    scrollY?: number;
}

export function RestaurantHeader({
    restaurantSlug,
    restaurant,
    scrollY = 0,
}: RestaurantHeaderProps) {
    const [loading] = useState(false);
    const [isScrolling, setIsScrolling] = useState(false);
    const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const infoCardRef = useRef<HTMLDivElement>(null);

    // Get restaurant initials for avatar fallback
    const getRestaurantInitials = (name: string) => {
        return name
            .split(" ")
            .map((word) => word.charAt(0))
            .join("")
            .toUpperCase()
            .slice(0, 2);
    };

    const cachedRestaurantName = restaurant.name;
    const cachedRestaurantDescription = restaurant.description;
    const cachedRestaurantLogo = restaurant.logo_url;
    const cachedRestaurantInitials = getRestaurantInitials(restaurant.name);

    // Memoized overlay opacity - prevents recreation on every scroll pixel
    const overlayOpacity = useMemo(() => {
        // Round scrollY to reduce calculation frequency (every 10px instead of every pixel for better performance)
        const throttledScrollY = Math.round(scrollY / 10) * 10;
        const clampedScrollY = Math.min(throttledScrollY, 1000);
        return Math.min(clampedScrollY / 200, 0.3);
    }, [scrollY]);

    // Track scrolling state for conditional blur optimization
    useEffect(() => {
        // Clear existing timeout
        if (scrollTimeoutRef.current) {
            clearTimeout(scrollTimeoutRef.current);
        }

        // Mark as scrolling
        setIsScrolling(true);

        // Remove scrolling state after scroll ends (debounced)
        scrollTimeoutRef.current = setTimeout(() => {
            setIsScrolling(false);
            // Add 'idle' class for subtle blur effect when not scrolling
            if (infoCardRef.current) {
                infoCardRef.current.classList.add('idle');
            }
        }, 300);

        // Cleanup
        return () => {
            if (scrollTimeoutRef.current) {
                clearTimeout(scrollTimeoutRef.current);
            }
        };
    }, [scrollY]);

    // Remove idle class when scrolling starts
    useEffect(() => {
        if (isScrolling && infoCardRef.current) {
            infoCardRef.current.classList.remove('idle');
        }
    }, [isScrolling]);

    return (
        <header className="fixed top-0 left-0 right-0 z-10 overflow-hidden restaurant-text-header restaurantHeader pb-32" style={{ contain: 'layout style paint' }}>
            {/* Background Image - Static, No Animation */}
            <div
                className="absolute inset-0"
                style={{
                    backgroundImage: `url(${restaurant.cover_image_url || "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0"})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                    backgroundRepeat: "no-repeat",
                    // Extra coverage for iOS Safari viewport changes
                    top: "-7.5vh",
                    left: "-2.5%",
                    right: "-2.5%",
                    width: "105%",
                }}
            />

            {/* Themed Overlay */}
            <div className="absolute inset-0 restaurant-header-overlay z-0"></div>

            {/* Content Overlay Darkening - excludes Tasteo logo area */}
            <div
                className="absolute left-0 right-0 bg-black transition-opacity duration-200 ease-out z-5"
                style={{
                    opacity: overlayOpacity,
                    top: "0",
                    bottom: "0",
                }}
            ></div>

            {/* Tasteo Brand Section with Language Switcher */}
            <div className="relative z-10 px-4 py-4">
                <div className="relative flex items-center justify-between">
                    {/* Left spacer to keep logo centered */}
                    <div className="w-20"></div>

                    {/* Tasteo Logo - Centered */}
                    <div className="flex items-center gap-[0.4em] pb-4">
                        <TasteoLogo className="tasteo-logo-header h-6 w-6" />
                        <h1 className="tasteo-text-header">tasteo</h1>
                    </div>

                    {/* Language Switcher - Right side, aligned with header padding but moved inward, vertically aligned with brand */}
                    <div className="flex justify-end items-center w-20 pr-2 pb-4">
                        {(restaurant.supported_languages?.length || 0) > 1 && (
                            <LanguageSwitcher variant="light" />
                        )}
                    </div>
                </div>
            </div>

            {/* Restaurant Info Card */}
            <Link
                href={`/${restaurantSlug || restaurant.slug}`}
                className="relative z-10 px-4 pb-4 transition-transform duration-100 ease-out block"
            >
                <div
                    ref={infoCardRef}
                    className="restaurant-backdrop-optimized rounded-restaurant-2xl p-restaurant-md shadow-restaurant"
                >
                    <div className="flex items-center gap-restaurant-sm">
                        {/* Restaurant Avatar */}
                        <div className="flex-shrink-0 h-full">
                            <div className="w-14 h-14 rounded-restaurant-xl border-restaurant-accent overflow-hidden flex items-center justify-center">
                                {cachedRestaurantLogo ? (
                                    <Image
                                        src={cachedRestaurantLogo}
                                        alt={cachedRestaurantName}
                                        width={56}
                                        height={56}
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                            const target =
                                                e.target as HTMLImageElement;
                                            target.style.display = "none";
                                            if (target.nextElementSibling) {
                                                (
                                                    target.nextElementSibling as HTMLElement
                                                ).style.display = "flex";
                                            }
                                        }}
                                    />
                                ) : null}
                                <span
                                    className="restaurant-avatar-initials font-bold text-base font-restaurant-heading"
                                    style={{
                                        display:
                                            cachedRestaurantLogo &&
                                            cachedRestaurantLogo !==
                                                "/directus/assets/58b1576a-321a-4968-ba0a-ff72cdbdeae0.svg"
                                                ? "none"
                                                : "flex",
                                    }}
                                >
                                    {cachedRestaurantInitials}
                                </span>
                            </div>
                        </div>

                        {/* Restaurant Details */}
                        <div className="flex-1 min-w-0">
                            <h2
                                className="text-center mr-15 font-bold text-2xl restaurant-text-header mb-2 leading-tight font-restaurant-heading"
                                style={{
                                    viewTransitionName: "restaurant-name",
                                }}
                            >
                                {loading ? (
                                    <span className="animate-pulse restaurant-backdrop rounded h-8 w-48 block"></span>
                                ) : (
                                    <span>{cachedRestaurantName}</span>
                                )}
                            </h2>
                            <p className="restaurant-text-header opacity-95 text-xs leading-relaxed line-clamp-2 font-restaurant-body font-medium">
                                {loading ? (
                                    <span className="animate-pulse restaurant-backdrop rounded h-8 w-64 block mt-2"></span>
                                ) : (
                                    <span>{cachedRestaurantDescription}</span>
                                )}
                            </p>
                        </div>
                    </div>
                </div>
            </Link>

            {/* Dietary Filters moved to search bar */}
        </header>
    );
}
