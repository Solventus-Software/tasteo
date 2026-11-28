"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { X, Award, Plus, Minus } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { AllergenTrigger } from "../ui/allergen-trigger";
import { ItemOptions } from "./item-options";
import { useCartStore } from "@/lib/store/cart-store";
import { useSession } from "@/lib/hooks/use-session";
import { usePublicItemOptionsConvex, type PublicItemOptionGroup } from "@/lib/hooks/use-public-menu";
import type { CartItemOption } from "@/lib/store/cart-store";
// ItemOptionGroup type from menu/types is not used - PublicItemOptionGroup is used instead
import { formatCurrency } from "@/lib/utils/currency";

import type { Id } from "@/convex/_generated/dataModel";

// Helper to get ID (supports both _id and id, handles Convex Id types)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getId = (obj: { _id?: any; id?: any } | null | undefined): string =>
    String(obj?._id || obj?.id || '');

interface OptionSelection {
    optionId: string;
    quantity: number;
}

interface OptionGroupSelections {
    [groupId: string]: OptionSelection[];
}

// Menu item type supporting both Convex Id types and string ids
interface MenuItem {
    _id?: Id<"items"> | string;
    id?: Id<"items"> | string;
    name: string;
    description: string | undefined;
    price: number;
    image_url?: string | undefined;
    is_available: boolean;
    is_popular?: boolean | undefined;
    preparation_time?: number | undefined;
    allergens?: string[];
    dietary_restrictions?: string[];
}

interface ItemDetailModalProps {
    isVisible: boolean;
    selectedItem: MenuItem | null;
    restaurantSlug: string;
    onClose: () => void;
    openedFromQuickAdd?: boolean;
    canOrder?: boolean;
}

export function ItemDetailModal({
    isVisible,
    selectedItem,
    restaurantSlug,
    onClose,
    openedFromQuickAdd = false,
    canOrder: canOrderProp,
}: ItemDetailModalProps) {
    const t = useTranslations("itemModal");
    const currentLocale = useLocale();

    // Client-side check for portal
    const [mounted, setMounted] = useState(false);
    const [restaurantBgColor, setRestaurantBgColor] =
        useState("rgb(248, 250, 252)");

    // Cart functionality
    const { addItem } = useCartStore();
    const { canOrder: sessionCanOrder } = useSession(restaurantSlug);

    // Use prop if provided (combines restaurant.can_order + session), fallback to session only
    const canOrder = canOrderProp !== undefined ? canOrderProp : sessionCanOrder;
    const [quantity, setQuantity] = useState(1);
    const [selectedOptions, setSelectedOptions] = useState<OptionGroupSelections>({});
    const [priceAdjustment, setPriceAdjustment] = useState(0);

    // Fetch option groups for validation
    const selectedItemId = selectedItem ? getId(selectedItem) : undefined;
    const { optionGroups } = usePublicItemOptionsConvex(
        restaurantSlug,
        selectedItemId,
        currentLocale
    );

    // Button animation states - initialize based on modal visibility
    const [isPressed, setIsPressed] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    const [showTick, setShowTick] = useState(false);
    const [isAdding, setIsAdding] = useState(false);

    // Reset button states immediately when modal becomes visible or item changes
    useEffect(() => {
        if (isVisible && selectedItem) {
            // Reset immediately to prevent flash
            setIsPressed(false);
            setShowSuccess(false);
            setShowTick(false);
            setIsAdding(false);
            setQuantity(1);
            setSelectedOptions({});
            setPriceAdjustment(0);
        }
    }, [isVisible, selectedItem]); // Use selectedItem to reset when different items

    // Animation state - start offscreen for slide-up animation
    const [translateY, setTranslateY] = useState(1000);
    const [backdropOpacity, setBackdropOpacity] = useState(0);
    const [headerHeight, setHeaderHeight] = useState(280);
    const [imageOpacity, setImageOpacity] = useState(1);
    const [imageScale, setImageScale] = useState(1);
    const [scrollProgress, setScrollProgress] = useState(0);
    // const [dragIntensity, setDragIntensity] = useState(0);

    // Touch state
    const [isDragging, setIsDragging] = useState(false);
    const [touchStartY, setTouchStartY] = useState(0);
    // const [lastTouchTime, setLastTouchTime] = useState(0);
    // const [lastTouchY, setLastTouchY] = useState(0);

    // Refs
    const modalRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const headerRef = useRef<HTMLDivElement>(null);
    const optionsRef = useRef<HTMLDivElement>(null);
    const isAnimatingRef = useRef(false);

    // Constants - exact same as Vue original
    const HEADER_MIN_HEIGHT = 100;
    const HEADER_MAX_HEIGHT = 280;
    const TRANSITION_DISTANCE = 140;
    const DRAG_THRESHOLD = 0.125;
    const MIN_DRAG_DISTANCE = 5;

    // Trigger slide-up animation when modal becomes visible
    useEffect(() => {
        if (isVisible) {
            // Small delay to ensure browser registers initial state
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    setTranslateY(0);
                    setBackdropOpacity(1);
                });
            });
        } else {
            // Reset to offscreen when hidden
            setTranslateY(1000);
            setBackdropOpacity(0);
        }
    }, [isVisible]);

    // Validation function - same logic as ItemOptions component
    const isGroupValid = useCallback((group: PublicItemOptionGroup): boolean => {
        const selectionCount = selectedOptions[group.id]?.length || 0;
        return (
            selectionCount >= group.min_selections &&
            selectionCount <= group.max_selections
        );
    }, [selectedOptions]);

    // Check if all option groups are valid - memoized to prevent excessive recalculation
    const areAllOptionsValid = useMemo(() => {
        if (!optionGroups || optionGroups.length === 0) {
            return true; // No options means valid
        }

        return optionGroups.every((group: PublicItemOptionGroup) => isGroupValid(group));
    }, [optionGroups, isGroupValid]);

    // Close modal with same animation as Vue original
    const closeModal = useCallback(() => {
        isAnimatingRef.current = true;

        // Start modal slide down immediately
        setTranslateY(window.innerHeight);

        // Fade backdrop slightly slower to create dead zone
        setTimeout(() => {
            setBackdropOpacity(0);
        }, 50);

        // Close after animation completes + dead zone
        setTimeout(() => {
            onClose();
            isAnimatingRef.current = false;
        }, 350);

        // No state reset here - let opening effect handle it
    }, [onClose]);

    // Throttled scroll handler with RAF for smooth performance
    const rafRef = useRef<number | null>(null);
    const lastScrollProgress = useRef(0);

    const handleScroll = useCallback(() => {
        if (!contentRef.current) return;

        if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
        }

        rafRef.current = requestAnimationFrame(() => {
            if (!contentRef.current) return;

            const scrollTop = contentRef.current.scrollTop;
            const linearProgress = Math.min(scrollTop / TRANSITION_DISTANCE, 1);

            // Only update if progress changed significantly (reduces re-renders)
            const progressDiff = Math.abs(
                linearProgress - lastScrollProgress.current,
            );
            if (
                progressDiff < 0.005 &&
                linearProgress !== 0 &&
                linearProgress !== 1
            )
                return;

            lastScrollProgress.current = linearProgress;

            setScrollProgress(linearProgress);
            setHeaderHeight(
                HEADER_MAX_HEIGHT -
                    linearProgress * (HEADER_MAX_HEIGHT - HEADER_MIN_HEIGHT),
            );
            setImageOpacity(Math.max(0, 1 - linearProgress * 1));
            setImageScale(1 + linearProgress * 0.1);
        });
    }, []);

    // Touch handling - exact same as Vue original
    const handleModalTouchStart = useCallback((e: React.TouchEvent) => {
        const target = e.target as HTMLElement;
        if (
            target?.closest("button") ||
            target?.classList.contains("pointer-events-auto")
        ) {
            return;
        }

        const touchY = e.touches[0].clientY;
        setTouchStartY(touchY);
        // setLastTouchY(touchY);
        // setLastTouchTime(Date.now());
        setIsDragging(true);
        // setDragIntensity(0);

        // Remove conflicting JavaScript transition manipulation
    }, []);

    const handleModalTouchMove = useCallback(
        (e: React.TouchEvent) => {
            if (!isDragging) return;

            const currentY = e.touches[0].clientY;
            const deltaY = currentY - touchStartY;
            if (deltaY <= 0 || deltaY < MIN_DRAG_DISTANCE) return;

            // Update velocity tracking
            // setLastTouchY(currentY);
            // setLastTouchTime(Date.now());

            // Apply drag resistance directly
            const resistance = 0.8;
            // setDragIntensity(Math.min(deltaY, 100));
            setTranslateY(deltaY * resistance);
            setBackdropOpacity(Math.max(0.3, 1 - deltaY * 0.003));
        },
        [isDragging, touchStartY],
    );

    const handleModalTouchEnd = useCallback(() => {
        setIsDragging(false);
        // setDragIntensity(0);

        const shouldClose = translateY > window.innerHeight * DRAG_THRESHOLD;

        if (shouldClose) {
            // Use the same closeModal logic - no conflicting timeouts
            closeModal();
        } else {
            // Return: animate to top
            setTranslateY(0);
            setBackdropOpacity(1);
        }
    }, [translateY, closeModal]);

    // Client-side mount check for portal
    useEffect(() => {
        setMounted(true);

        // Get restaurant background color from CSS custom properties
        if (typeof window !== "undefined") {
            const testElement = document.createElement("div");
            testElement.className = "restaurant-theme";
            testElement.style.cssText =
                "position: absolute; visibility: hidden; pointer-events: none;";
            document.body.appendChild(testElement);

            const computedStyle = getComputedStyle(testElement);
            const bgColorValue = computedStyle
                .getPropertyValue("--restaurant-background-primary")
                .trim();

            if (bgColorValue) {
                setRestaurantBgColor(`rgb(${bgColorValue})`);
            }

            document.body.removeChild(testElement);
        }
    }, []);

    // Reset modal state when opening
    useEffect(() => {
        if (isVisible && selectedItem) {
            // If currently animating, force immediate stop by disabling transitions
            if (isAnimatingRef.current && modalRef.current) {
                modalRef.current.style.transition = "none";
                // Force reflow
                void modalRef.current.offsetHeight;
                isAnimatingRef.current = false;
            }

            // INSTANTLY reset all states
            setIsDragging(false);
            // setDragIntensity(0);
            setScrollProgress(0);
            setHeaderHeight(HEADER_MAX_HEIGHT);
            setImageOpacity(1);
            setImageScale(1);

            // Button states already reset in separate useEffect above

            // Always start fresh with slide animation
            setTranslateY(window.innerHeight);
            setBackdropOpacity(0);

            // Then animate to open position
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    setTranslateY(0);
                    setBackdropOpacity(1);
                });
            });

            // Re-enable transitions after state is set
            if (modalRef.current) {
                requestAnimationFrame(() => {
                    if (modalRef.current) {
                        modalRef.current.style.transition =
                            "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)";
                    }
                });
            }

            // Prevent body scroll immediately
            document.body.style.overflow = "hidden";
            document.body.style.overscrollBehavior = "none";

            // Reset scroll position of content container
            if (contentRef.current) {
                contentRef.current.scrollTop = 0;
            }

            // If opened from quick add, scroll to options while modal is animating
            if (openedFromQuickAdd && contentRef.current) {
                // Wait for options data AND rendering before scrolling
                let attempts = 0;
                const maxAttempts = 40; // 2 seconds max (40 * 50ms)

                const scrollToOptions = () => {
                    attempts++;

                    if (!optionsRef.current || !contentRef.current) {
                        if (attempts < maxAttempts) {
                            setTimeout(scrollToOptions, 50);
                        }
                        return;
                    }

                    // Check if options data is loaded
                    if (!optionGroups || optionGroups.length === 0) {
                        if (attempts < maxAttempts) {
                            setTimeout(scrollToOptions, 50);
                        }
                        return;
                    }

                    // Check if options have been rendered (have children)
                    if (optionsRef.current.children.length === 0) {
                        if (attempts < maxAttempts) {
                            setTimeout(scrollToOptions, 50);
                        }
                        return;
                    }

                    // Everything is ready, scroll to options section
                    const optionsTop = optionsRef.current.offsetTop;
                    contentRef.current.scrollTo({
                        top: optionsTop - 100, // Offset for better visibility
                        behavior: 'smooth'
                    });
                };

                // Start checking after modal begins opening
                setTimeout(scrollToOptions, 165);
            }
        } else {
            // Cleanup when hiding
            document.body.style.overflow = "";
            document.body.style.overscrollBehavior = "";
        }
    }, [isVisible, selectedItem, openedFromQuickAdd, optionGroups]);

    // Simplified drag bar - no width/height animations to avoid conflicts
    const dragBarStyle = {
        backgroundColor:
            scrollProgress > 0.4
                ? `rgba(156, 163, 175, 1)`
                : `rgba(255, 255, 255, 0.9)`,
        width: "48px", // Fixed width
        height: "4px", // Fixed height
    };

    const headerStyle = {
        height: `${headerHeight}px`,
        backgroundColor:
            scrollProgress > 0.2
                ? `rgba(255, 255, 255, ${Math.max(0, (scrollProgress - 0.2) * 1.25)})`
                : restaurantBgColor,
        backdropFilter:
            scrollProgress > 0.3 ? "saturate(180%) blur(20px)" : "none",
        WebkitBackdropFilter:
            scrollProgress > 0.3 ? "saturate(180%) blur(20px)" : "none",
        boxShadow:
            scrollProgress > 0.4 ? "0 1px 0 rgba(0, 0, 0, 0.08)" : "none",
        borderRadius: scrollProgress > 0.6 ? "0px" : "0 0 24px 24px",
    };

    const imageLayerStyle = {
        opacity: imageOpacity,
        borderRadius: scrollProgress > 0.6 ? "0px" : "0 0 24px 24px",
    };

    const imageGradientOpacity = Math.max(0, 1 - scrollProgress * 1.2);

    const actionButtonStyle = {
        backgroundColor:
            scrollProgress > 0.4
                ? "rgba(0, 0, 0, 0.04)"
                : "rgba(255, 255, 255, 0.15)",
        border: scrollProgress > 0.4 ? "1px solid rgba(0, 0, 0, 0.06)" : "none",
    };

    const iconColor = scrollProgress > 0.75 ? "#374151" : "#ffffff";

    const compactTitleContainerStyle = {
        opacity: Math.max(0, scrollProgress - 0.3) * 2.5,
        transform: `translateY(${Math.max(0, (0.5 - scrollProgress) * 20)}px)`,
    };

    const compactTitleStyle = {
        color: scrollProgress > 0.4 ? "#1f2937" : "#6b7280",
        fontSize: "16px",
        lineHeight: "1.25",
    };

    const compactPriceStyle = {
        color: scrollProgress > 0.4 ? "#6b7280" : "#9ca3af",
        fontSize: "14px",
        opacity: Math.max(0, scrollProgress - 0.4) * 2,
    };

    const expandedTitleContainerStyle = {
        opacity: Math.max(0, 1 - scrollProgress * 1.5),
        transform: `translateY(${scrollProgress * 30}px)`,
    };

    const expandedTitleStyle = {
        color: "#ffffff",
        fontSize: "30px",
        lineHeight: "1.2",
    };

    const expandedMetaStyle = {
        opacity: Math.max(0, 1 - scrollProgress * 2),
    };

    if (!isVisible || !selectedItem || !mounted) {
        return null;
    }

    const modalContent = (
        <>
            {/* Backdrop with progressive fade-in */}
            <div
                className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[98]"
                style={{
                    opacity: backdropOpacity,
                    transition: "opacity 0.25s ease-out",
                    touchAction: "none",
                    overscrollBehavior: "none",
                }}
                onTouchMove={(e) => e.preventDefault()}
                onTouchStart={(e) => e.preventDefault()}
            />

            {/* Modal Container */}
            <div
                className="fixed inset-0 z-[99] flex items-end justify-center"
                onClick={closeModal}
                style={{ touchAction: "none" }}
                onTouchMove={(e) => e.stopPropagation()}
            >
                <div
                    ref={modalRef}
                    className="item-modal relative w-full rounded-t-[24px] overflow-hidden shadow-2xl flex flex-col"
                    style={{
                        transform: `translateY(${translateY}px)`,
                        backgroundColor: restaurantBgColor,
                        height: "calc(100dvh - 80px)",
                        maxHeight: "calc(100dvh - 80px)",
                        paddingBottom: "env(safe-area-inset-bottom)",
                        willChange: "transform",
                        backfaceVisibility: "hidden",
                        WebkitBackfaceVisibility: "hidden",
                        transition: isDragging
                            ? "none"
                            : "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Single Morphing Header - Draggable */}
                    <div
                        ref={headerRef}
                        className="header-overlay absolute top-0 left-0 right-0 z-40 overflow-hidden cursor-grab active:cursor-grabbing"
                        style={headerStyle}
                        onTouchStart={handleModalTouchStart}
                        onTouchMove={handleModalTouchMove}
                        onTouchEnd={handleModalTouchEnd}
                    >
                        {/* Drag Handle Indicator */}
                        <div className="absolute top-0 left-0 right-0 h-12 z-50 pointer-events-none">
                            <div className="flex justify-center items-center h-full">
                                <div
                                    className="bg-gray-300 rounded-full"
                                    style={dragBarStyle}
                                />
                            </div>
                        </div>

                        {/* Background Image Layer */}
                        <div
                            className="absolute inset-0 transition-all duration-500 ease-out"
                            style={imageLayerStyle}
                        >
                            {!selectedItem.image_url?.startsWith("http") && (
                                <div
                                    className="absolute inset-0 bg-gradient-to-b from-gray-500 to-gray-800 transition-opacity duration-500"
                                    style={{ opacity: imageGradientOpacity }}
                                />
                            )}
                            {selectedItem.image_url &&
                                selectedItem.image_url.startsWith("http") && (
                                    <>
                                        <Image
                                            src={selectedItem.image_url}
                                            alt={selectedItem.name}
                                            fill
                                            className="object-cover transition-transform duration-500"
                                            style={{
                                                transform: `scale(${imageScale})`,
                                            }}
                                            sizes="100vw"
                                            quality={85}
                                            priority={true}
                                            placeholder="blur"
                                            blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAhEAACAQMDBQAAAAAAAAAAAAABAgMABAUGIWGRkrHB0f/EABUBAQEAAAAAAAAAAAAAAAAAAAMF/8QAGhEAAgIDAAAAAAAAAAAAAAAAAAECEgMRkf/aAAwDAQACEQMRAD8AltJagyeH0AthI5xdrLcNM91BF5pX2HaH9bcfaSXWGaRmknyJckliyjqTzSlT54b6bk+h0R+Wj7+AA4weeU1j32GNW/c9p0g1aOzPSG4SgFJYl/Jql2ARg8Ag="
                                        />
                                        <div
                                            className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/60 transition-opacity duration-500"
                                            style={{
                                                opacity: imageGradientOpacity,
                                            }}
                                        />
                                    </>
                                )}
                        </div>

                        {/* Header Content Container */}
                        <div className="relative h-full flex flex-col">
                            {/* Top Section: Buttons and Compact Title */}
                            <div className="flex items-center justify-between px-4 pt-12 h-16">
                                {/* Center: Compact Title (visible when collapsed) */}
                                <div
                                    className="flex-1 mx-4 transition-all duration-500 ease-out pointer-events-none"
                                    style={compactTitleContainerStyle}
                                >
                                    <h2
                                        className="font-semibold truncate transition-all duration-500"
                                        style={compactTitleStyle}
                                    >
                                        {selectedItem.name}
                                    </h2>
                                    <p
                                        className="text-sm transition-all duration-500"
                                        style={compactPriceStyle}
                                    >
                                        {formatCurrency(selectedItem.price)}
                                    </p>
                                </div>

                                {/* Right: Action Buttons */}
                                <div className="flex gap-2">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            closeModal();
                                        }}
                                        className="touch-target flex items-center justify-center w-11 h-11 rounded-full backdrop-blur-md active:scale-95 transition-all duration-300 pointer-events-auto"
                                        style={actionButtonStyle}
                                    >
                                        <X
                                            className="w-5 h-5 transition-colors duration-300"
                                            style={{ color: iconColor }}
                                        />
                                    </button>
                                </div>
                            </div>

                            {/* Bottom Section: Expanded Title */}
                            <div
                                className="flex-1 flex items-end p-4 pb-6 transition-all duration-500 ease-out pointer-events-none"
                                style={expandedTitleContainerStyle}
                            >
                                <div className="w-full">
                                    <h1
                                        className="font-bold mb-2 transition-all duration-500 ease-out"
                                        style={expandedTitleStyle}
                                    >
                                        {selectedItem.name}
                                    </h1>
                                    <div
                                        className="flex items-center justify-between transition-all duration-500 ease-out"
                                        style={expandedMetaStyle}
                                    >
                                        <div className="flex items-center gap-1">
                                            {selectedItem.allergens &&
                                            selectedItem.allergens.length >
                                                0 ? (
                                                <AllergenTrigger
                                                    allergens={
                                                        selectedItem.allergens
                                                    }
                                                    variant="icons"
                                                    iconSize={20}
                                                    className="pointer-events-auto"
                                                />
                                            ) : (
                                                <span className=""></span>
                                            )}
                                        </div>
                                        <span className="text-2xl font-bold text-white">
                                            {formatCurrency(selectedItem.price)}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Scrollable Content */}
                    <div
                        ref={contentRef}
                        className="flex-1 overflow-y-auto overscroll-none restaurant-theme"
                        style={{
                            paddingTop: "280px",
                            paddingBottom: "50px",
                            WebkitOverflowScrolling: "touch",
                            overscrollBehavior: "contain",
                            touchAction: "pan-y",
                        }}
                        onScroll={handleScroll}
                        onTouchMove={(e) => e.stopPropagation()}
                    >
                        <div className="min-h-full flex flex-col">
                            {/* Quick Info Pills */}
                            <div className="px-4 pt-4">
                                <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                                    {selectedItem.is_popular && (
                                        <div className="pill-badge">
                                            <Award className="w-3.5 h-3.5" />
                                            <span>{t("popular")}</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Description */}
                            <div className="px-4 py-4">
                                <p
                                    className="leading-relaxed"
                                    style={{
                                        color: "rgb(var(--restaurant-text-secondary))",
                                    }}
                                >
                                    {selectedItem.description}
                                </p>
                            </div>

                            {/* Item Options */}
                            <div ref={optionsRef}>
                                <ItemOptions
                                    itemId={getId(selectedItem)}
                                    restaurantSlug={restaurantSlug}
                                    languageCode={currentLocale}
                                    disabled={!canOrder}
                                    onSelectionChange={(
                                        selections,
                                        adjustment,
                                    ) => {
                                        setSelectedOptions(selections);
                                        setPriceAdjustment(adjustment);
                                    }}
                                />
                            </div>

                            {/* Extra padding below item options */}
                            <div className="h-8" />

                            {/* Bottom padding for scroll content - account for fixed footer */}
                            <div className="h-32" />
                        </div>
                    </div>

                    {/* Fixed Add to Cart Section - Outside scrollable content - Only show when ordering is enabled */}
                    {canOrder && (
                    <div className="fixed left-0 right-0 bottom-0 bg-white border-t border-gray-200 px-4 pt-4 pb-4 pointer-events-none z-[100] item-modal-footer" style={{
                        paddingBottom: `max(1rem, env(safe-area-inset-bottom) + 1rem)`,
                        boxShadow: '0 -4px 6px -1px rgba(0, 0, 0, 0.1), 0 -2px 4px -1px rgba(0, 0, 0, 0.06)',
                        // iOS Safari fixed positioning fix - force GPU acceleration to prevent shifting
                        transform: 'translateZ(0)',
                        WebkitTransform: 'translateZ(0)',
                        willChange: 'transform',
                        WebkitBackfaceVisibility: 'hidden',
                        backfaceVisibility: 'hidden',
                    }}>
                        {/* Quantity Selector */}
                        <div className="flex items-center justify-between mb-3 pointer-events-auto">
                            <span className="font-medium text-gray-900">
                                {t("quantity")}
                            </span>
                            <div className="flex items-center gap-3">
                                <button
                                    onClick={() =>
                                        setQuantity(
                                            Math.max(
                                                1,
                                                quantity - 1,
                                            ),
                                        )
                                    }
                                    className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                                    disabled={quantity <= 1}
                                >
                                    <Minus className="w-4 h-4 text-gray-600" />
                                </button>
                                <span className="font-semibold text-lg min-w-[2rem] text-center">
                                    {quantity}
                                </span>
                                <button
                                    onClick={() =>
                                        setQuantity(
                                            quantity + 1,
                                        )
                                    }
                                    className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                                >
                                    <Plus className="w-4 h-4 text-gray-600" />
                                </button>
                            </div>
                        </div>

                                        {/* Add to Cart Button */}
                                        <button
                                            onClick={async () => {
                                                if (!selectedItem || isAdding || !areAllOptionsValid)
                                                    return;

                                                    setIsAdding(true);
                                                    setIsPressed(true);

                                                // Convert selections to cart format
                                                const cartOptions: CartItemOption[] =
                                                    [];
                                                Object.entries(
                                                    selectedOptions,
                                                ).forEach(
                                                    ([groupId, selections]: [
                                                        string,
                                                        OptionSelection[],
                                                    ]) => {
                                                        // Find the group data
                                                        const group = optionGroups?.find((g: PublicItemOptionGroup) => g.id === groupId);

                                                        selections.forEach(
                                                            (
                                                                selection: OptionSelection,
                                                            ) => {
                                                                // Find the option data
                                                                const option = group?.options?.find((opt: { _id?: string; id?: string; name?: string; price_adjustment?: number }) => getId(opt) === selection.optionId);

                                                                cartOptions.push(
                                                                    {
                                                                        groupId,
                                                                        groupName: group?.name || "Option",
                                                                        optionId: selection.optionId,
                                                                        optionName: option?.name || "Option",
                                                                        priceAdjustment: option?.price_adjustment || 0,
                                                                        quantity: selection.quantity || 1,
                                                                    },
                                                                );
                                                            },
                                                        );
                                                    },
                                                );

                                                // Add to cart
                                                addItem({
                                                    type: 'item',
                                                    menuItemId: getId(selectedItem),
                                                    name: selectedItem.name,
                                                    price: selectedItem.price,
                                                    image_url:
                                                        selectedItem.image_url,
                                                    quantity,
                                                    options: cartOptions,
                                                    restaurantSlug,
                                                });

                                                // Brief delay for press animation
                                                await new Promise((resolve) =>
                                                    setTimeout(resolve, 150),
                                                );

                                                // Show green button instantly (no animation)
                                                setShowSuccess(true);

                                                // Small delay, then show tick animation
                                                await new Promise((resolve) =>
                                                    setTimeout(resolve, 150),
                                                );
                                                setShowTick(true);

                                                // Wait for tick animation to complete
                                                await new Promise((resolve) =>
                                                    setTimeout(resolve, 500),
                                                );

                                                // Close modal with proper slide-down animation
                                                closeModal();
                                            }}
                                            onMouseDown={() =>
                                                !isAdding && setIsPressed(true)
                                            }
                                            onMouseUp={() =>
                                                setIsPressed(false)
                                            }
                                            onMouseLeave={() =>
                                                setIsPressed(false)
                                            }
                                            onTouchStart={() => {
                                                if (!isAdding) {
                                                    setTimeout(
                                                        () =>
                                                            setIsPressed(true),
                                                        16,
                                                    ); // RAF delay for smoother feel
                                                }
                                            }}
                                            onTouchEnd={() => {
                                                setTimeout(
                                                    () => setIsPressed(false),
                                                    50,
                                                ); // Slight delay for premium feel
                                            }}
                                            disabled={isAdding || !areAllOptionsValid}
                                            className={`
                                                w-full font-semibold py-4 px-4 rounded-xl flex items-center justify-center gap-3
                                                transition-all duration-200 ease-out transform pointer-events-auto
                                                min-h-[44px]
                                                ${
                                                    showSuccess
                                                        ? "bg-green-500 text-white scale-[1.02] shadow-lg shadow-green-500/25"
                                                        : !areAllOptionsValid
                                                          ? "bg-gray-400 text-white cursor-not-allowed"
                                                          : isPressed
                                                            ? "bg-gray-800 text-white scale-[0.98]"
                                                            : "bg-black hover:bg-gray-800 text-white"
                                                }
                                                ${isAdding ? "cursor-not-allowed" : areAllOptionsValid ? "cursor-pointer" : "cursor-not-allowed"}
                                            `}
                                        >
                                            {showSuccess ? (
                                                <div className="flex items-center gap-3">
                                                    {/* Animated SVG Checkmark */}
                                                    <div className="relative w-6 h-6">
                                                        <svg
                                                            width="24"
                                                            height="24"
                                                            viewBox="0 0 100 100"
                                                            fill="none"
                                                            className="animated-checkmark"
                                                        >
                                                            <polyline
                                                                fill="none"
                                                                stroke="white"
                                                                strokeWidth="8"
                                                                points="20,52 40,72 78,32"
                                                                strokeLinecap="round"
                                                                strokeLinejoin="round"
                                                                className="checkmark-path"
                                                                style={{
                                                                    strokeDasharray:
                                                                        "100",
                                                                    strokeDashoffset:
                                                                        showTick
                                                                            ? "0"
                                                                            : "100",
                                                                    transition:
                                                                        "stroke-dashoffset 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
                                                                }}
                                                            />
                                                        </svg>
                                                    </div>
                                                    <span className="animate-pulse font-medium">
                                                        {t("added")}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span
                                                    className={`transition-all duration-300 ease-out ${isPressed ? "scale-[0.99]" : "scale-100"}`}
                                                >
                                                    {!areAllOptionsValid
                                                        ? t("completeRequiredOptions")
                                                        : `${t("addToOrder")} • ${formatCurrency((selectedItem.price + priceAdjustment) * quantity)}`
                                                    }
                                                </span>
                                            )}
                        </button>
                    </div>
                    )}

                </div>
            </div>
        </>
    );

    // Render modal using portal to document body
    return createPortal(modalContent, document.body);
}
