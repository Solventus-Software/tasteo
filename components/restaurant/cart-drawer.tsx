"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { X, Plus, Minus, ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCartStore, type AnyCartItem, type StructuredMenuCartItem } from "@/lib/store/cart-store";
import { useSession } from "@/lib/hooks/use-session";
import { useParams } from "next/navigation";
import { usePublicRestaurantConvex } from "@/lib/hooks/use-public-menu";
import { useCreatePendingOrder, useCancelOrder } from "@/lib/hooks/use-guest-orders";
import { v4 as uuidv4 } from "uuid";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { formatCurrency } from "@/lib/utils/currency";

// Cancellation countdown duration in seconds
const CANCELLATION_WINDOW_SECONDS = 10;

interface CartDrawerProps {
    isOpen: boolean;
    onClose: () => void;
}

export function CartDrawer({ isOpen, onClose }: CartDrawerProps) {
    const t = useTranslations("cart");
    const params = useParams();
    const restaurantSlug = params.slug as string;

    // Session management
    const { guestToken, canOrder } = useSession(restaurantSlug);

    // Cart functionality
    const {
        items,
        updateItemQuantity,
        removeItem,
        getTotalPrice,
        clearCart,
        pendingOrder,
        setPendingOrder,
        clearPendingOrder,
        restoreFromPendingOrder
    } = useCartStore();
    const cartItems = items as AnyCartItem[];

    // Get restaurant data to check payment settings
    const { restaurant } = usePublicRestaurantConvex(restaurantSlug);
    const canPayTable = restaurant?.can_pay_table ?? false;

    // Order creation mutation
    const [idempotencyKey, setIdempotencyKey] = useState(() => uuidv4());
    const createPendingOrderMutation = useCreatePendingOrder();
    const cancelOrderMutation = useCancelOrder();

    // Cancellation countdown state
    const [countdownSeconds, setCountdownSeconds] = useState(CANCELLATION_WINDOW_SECONDS);
    const [isInCountdownMode, setIsInCountdownMode] = useState(false);
    const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);

    // Client-side mount check for portal
    const [mounted, setMounted] = useState(false);

    // Animation state - start offscreen for slide-up animation
    const [translateY, setTranslateY] = useState(1000);
    const [backdropOpacity, setBackdropOpacity] = useState(0);

    // Touch state
    const [isDragging, setIsDragging] = useState(false);
    const [touchStartY, setTouchStartY] = useState(0);
    const [currentTranslateY, setCurrentTranslateY] = useState(0);
    const [isContentDrag, setIsContentDrag] = useState(false);
    const [dragThresholdMet, setDragThresholdMet] = useState(false);
    const [preventOverscroll, setPreventOverscroll] = useState(false);

    // Refs
    const drawerRef = useRef<HTMLDivElement>(null);
    const dragHandleRef = useRef<HTMLDivElement>(null);
    const isAnimatingRef = useRef(false);

    // Constants
    const DRAG_THRESHOLD = 0.15; // Lower threshold = easier to close
    const MIN_DRAG_DISTANCE = 5;

    // Trigger slide-up animation when drawer becomes visible
    useEffect(() => {
        if (isOpen) {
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
    }, [isOpen]);

    // Reset idempotency key when cart changes
    useEffect(() => {
        if (cartItems.length > 0) {
            setIdempotencyKey(uuidv4());
        }
    }, [cartItems.length]);

    // Calculate totals
    const total = getTotalPrice(); // This already includes all prices and adjustments

    // Translations for cancellation UI
    const tCancellation = useTranslations("cart.cancellation");

    // Track if countdown finished to trigger drawer close
    const [countdownFinished, setCountdownFinished] = useState(false);

    // Start countdown after order is created
    const startCountdown = useCallback(() => {
        setIsInCountdownMode(true);
        setCountdownSeconds(CANCELLATION_WINDOW_SECONDS);
        setCountdownFinished(false);

        countdownIntervalRef.current = setInterval(() => {
            setCountdownSeconds((prev) => {
                if (prev <= 1) {
                    // Only update state and clear interval here - side effects handled in useEffect
                    if (countdownIntervalRef.current) {
                        clearInterval(countdownIntervalRef.current);
                        countdownIntervalRef.current = null;
                    }
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
    }, []);

    // Handle countdown completion side effects - MUST be outside setState updater
    // React setState updaters must be pure; calling external state updates (like Zustand's clearPendingOrder)
    // inside them causes "state update during render" errors
    useEffect(() => {
        if (countdownSeconds === 0 && isInCountdownMode) {
            setIsInCountdownMode(false);
            clearPendingOrder();
            setCountdownFinished(true);
        }
    }, [countdownSeconds, isInCountdownMode, clearPendingOrder]);

    // Handle cancel button click during countdown
    const handleCancelOrder = useCallback(async () => {
        if (!pendingOrder || !guestToken) return;

        // Stop the countdown
        if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
        }

        try {
            await cancelOrderMutation.mutateAsync({
                orderId: pendingOrder.orderId,
                guestToken,
            });

            // Restore items to cart
            restoreFromPendingOrder();

            // Exit countdown mode
            setIsInCountdownMode(false);
            setCountdownSeconds(CANCELLATION_WINDOW_SECONDS);

            // Generate new idempotency key for next order
            setIdempotencyKey(uuidv4());

            toast.success(tCancellation("orderCancelled"));
            toast.info(tCancellation("itemsRestored"));
        } catch {
            toast.error(tCancellation("cancelFailed"));
            // Continue countdown if cancel failed
            startCountdown();
        }
    }, [pendingOrder, guestToken, cancelOrderMutation, restoreFromPendingOrder, tCancellation, startCountdown]);

    // Cleanup countdown on unmount
    useEffect(() => {
        return () => {
            if (countdownIntervalRef.current) {
                clearInterval(countdownIntervalRef.current);
            }
        };
    }, []);

    // Handle checkout - redirect to checkout page (only if can_pay_table is enabled)
    const handleCheckout = useCallback(() => {
        if (!guestToken || !canOrder || cartItems.length === 0) {
            return;
        }

        // Only redirect to checkout if table payment is enabled
        if (canPayTable) {
            window.location.href = `/${restaurantSlug}/checkout`;
        }
    }, [guestToken, canOrder, cartItems.length, restaurantSlug, canPayTable]);

    // Handle direct order (when can_pay_table is false - restaurant handles payment later)
    const handleDirectOrder = useCallback(async () => {
        if (!guestToken || !canOrder || cartItems.length === 0 || !restaurant) {
            return;
        }

        // Create order cart data
        const orderCartData = {
            items: cartItems.map((item) => {
                if (item.type === "item") {
                    // Convert options array to object format: { groupId: [optionId1, optionId2] }
                    const selectedOptions: Record<string, string[]> = {};
                    if (item.options && item.options.length > 0) {
                        item.options.forEach((option) => {
                            if (!selectedOptions[option.groupId]) {
                                selectedOptions[option.groupId] = [];
                            }
                            selectedOptions[option.groupId].push(option.optionId);
                        });
                    }
                    
                    return {
                        type: "item" as const,
                        menu_item_id: item.menuItemId,
                        name: item.name,
                        quantity: item.quantity,
                        unit_price: item.price,
                        total_price: item.totalPrice,
                        selected_options: selectedOptions,
                        special_instructions: null,
                    };
                } else {
                    // Structured menu
                    return {
                        type: "structured_menu" as const,
                        structured_menu_id: item.structuredMenuId,
                        name: item.name,
                        quantity: item.quantity,
                        unit_price: item.price,
                        total_price: item.totalPrice,
                        courses: (item as StructuredMenuCartItem).courses.map((course) => ({
                            id: course.id,
                            name: course.name,
                            selectedItems: course.selectedItems.map((selectedItem) => {
                                // Convert options array to object format
                                const selectedOptions: Record<string, string[]> = {};
                                if (selectedItem.options && selectedItem.options.length > 0) {
                                    selectedItem.options.forEach((option) => {
                                        if (!selectedOptions[option.groupId]) {
                                            selectedOptions[option.groupId] = [];
                                        }
                                        selectedOptions[option.groupId].push(option.optionId);
                                    });
                                }
                                
                                return {
                                    id: selectedItem.id,
                                    name: selectedItem.name,
                                    allergens: selectedItem.allergens || [],
                                    selected_options: selectedOptions,
                                };
                            }),
                        })),
                        special_instructions: null,
                    };
                }
            }),
            total: getTotalPrice(),
            tipAmount: 0, // No tip when paying at table later
        };

        try {
            const result = await createPendingOrderMutation.mutateAsync({
                restaurantId: restaurant.id,
                guestToken,
                idempotencyKey,
                cartData: orderCartData,
            });

            // Store pending order for potential cancellation
            setPendingOrder({
                orderId: result.orderId,
                items: [...cartItems], // Clone current cart items
                timestamp: Date.now(),
                restaurantSlug,
            });

            // Clear cart and start countdown
            clearCart();
            startCountdown();
        } catch (error: unknown) {
            // Check for SESSION_CLOSED error from the server
            const errorData = (error as { data?: { code?: string } })?.data;
            if (errorData?.code === "SESSION_CLOSED") {
                toast.error(t("sessionClosed"));
            } else {
                toast.error(t("orderError"));
            }
        }
    }, [guestToken, canOrder, cartItems, restaurant, getTotalPrice, idempotencyKey, createPendingOrderMutation, setPendingOrder, restaurantSlug, clearCart, startCountdown, t]);

    // Close drawer with animation
    const closeDrawer = useCallback(() => {
        isAnimatingRef.current = true;

        // Start drawer slide down
        setTranslateY(window.innerHeight);

        // Fade backdrop
        setTimeout(() => {
            setBackdropOpacity(0);
        }, 50);

        // Close after animation completes
        setTimeout(() => {
            onClose();
            isAnimatingRef.current = false;
        }, 300);
    }, [onClose]);

    // Handle countdown finished - close drawer and show success toast
    useEffect(() => {
        if (countdownFinished) {
            closeDrawer();
            toast.success(t("orderSuccess"));
            setCountdownFinished(false);
        }
    }, [countdownFinished, closeDrawer, t]);

    // Touch handling for drawer drag
    const handleTouchStart = useCallback((e: React.TouchEvent) => {
        const target = e.target as HTMLElement;

        // Don't drag if touching buttons
        if (target?.closest("button") ||
            target?.classList.contains("pointer-events-auto")) {
            return;
        }

        const touchY = e.touches[0].clientY;
        setTouchStartY(touchY);
        setIsDragging(true);

        // Only prevent default on the handle area, not on scrollable content
        if (!target?.closest(".overflow-y-auto")) {
            e.preventDefault();
        }
    }, []);

    // Touch handling for scrollable content
    const handleContentTouchStart = useCallback((e: React.TouchEvent) => {
        const target = e.target as HTMLElement;
        const scrollContainer = target.closest(".overflow-y-auto") as HTMLElement;

        // Don't drag if touching buttons
        if (target?.closest("button") ||
            target?.classList.contains("pointer-events-auto")) {
            return;
        }

        // Only prepare for potential drag if we're at the top of the scroll
        if (scrollContainer && scrollContainer.scrollTop === 0) {
            const touchY = e.touches[0].clientY;
            setTouchStartY(touchY);
            setIsContentDrag(true);
            setDragThresholdMet(false);
            // Don't prevent default yet - let the scroll start naturally
        }
    }, []);

    const handleTouchMove = useCallback((e: React.TouchEvent) => {
        const currentY = e.touches[0].clientY;
        const deltaY = currentY - touchStartY;

        // Handle content area drag (only when at scroll top)
        if (isContentDrag && !isDragging) {
            // If user drags down significantly, take over from scroll
            if (deltaY > MIN_DRAG_DISTANCE * 2) { // Higher threshold for content drag
                setIsDragging(true);
                setDragThresholdMet(true);
                setPreventOverscroll(true); // Switch to prevent overscroll
                e.preventDefault(); // Now prevent default
            }
            return;
        }

        // Handle active drawer drag
        if (!isDragging) return;

        // If dragging down (positive deltaY), allow drawer drag
        if (deltaY > MIN_DRAG_DISTANCE) {
            // Apply drag resistance
            const resistance = 0.8;
            const newTranslateY = deltaY * resistance;
            setTranslateY(newTranslateY);
            setBackdropOpacity(Math.max(0.3, 1 - deltaY * 0.003));
            setCurrentTranslateY(newTranslateY);

            // Only prevent default when we're actively dragging
            if (dragThresholdMet || !isContentDrag) {
                e.preventDefault();
                e.stopPropagation();
            }
        }
    }, [isDragging, isContentDrag, touchStartY, dragThresholdMet]);

    const handleTouchEnd = useCallback(() => {
        if (isDragging && drawerRef.current) {
            const drawerHeight = drawerRef.current.offsetHeight;
            const dragThreshold = drawerHeight * DRAG_THRESHOLD;

            if (currentTranslateY > dragThreshold) {
                closeDrawer();
            } else {
                // Snap back to open position
                setTranslateY(0);
                setBackdropOpacity(1);
                setCurrentTranslateY(0);
            }
        }

        // Reset all drag states
        setIsDragging(false);
        setIsContentDrag(false);
        setDragThresholdMet(false);
        setPreventOverscroll(false); // Restore bouncy scroll
    }, [isDragging, currentTranslateY, closeDrawer]);

    // Client-side mount check
    useEffect(() => {
        setMounted(true);
    }, []);

    // Global touch prevention - only for non-drawer elements
    useEffect(() => {
        if (!isOpen) return;

        const preventBackgroundTouch = (e: TouchEvent) => {
            const target = e.target as HTMLElement;

            // Always allow drawer container to handle its own events
            const isDrawerContent = target?.closest('[data-drawer-container]');

            // Only prevent if touching completely outside the drawer
            if (!isDrawerContent) {
                e.preventDefault();
                e.stopPropagation();
            }
        };

        // Only prevent touchmove for background - drawer handles all its own events
        document.addEventListener('touchmove', preventBackgroundTouch, { passive: false });

        return () => {
            document.removeEventListener('touchmove', preventBackgroundTouch);
        };
    }, [isOpen]);

    // Reset drawer state when opening
    useEffect(() => {
        if (isOpen) {
            // Reset states
            setIsDragging(false);
            setCurrentTranslateY(0);

            // Start with slide animation
            setTranslateY(window.innerHeight);
            setBackdropOpacity(0);

            // Animate to open position
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    setTranslateY(0);
                    setBackdropOpacity(1);
                });
            });

            // Simple approach like item modal - just prevent overscroll
            document.body.style.overflow = "hidden";
            document.body.style.overscrollBehavior = "none";

            document.documentElement.style.overflow = "hidden";
            document.documentElement.style.overscrollBehavior = "none";
        } else {
            // Cleanup when hiding
            document.body.style.overflow = "";
            document.body.style.overscrollBehavior = "";

            document.documentElement.style.overflow = "";
            document.documentElement.style.overscrollBehavior = "";
        }
    }, [isOpen]);

    if (!isOpen || !mounted) {
        return null;
    }

    const drawerContent = (
        <>
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[98]"
                style={{
                    opacity: backdropOpacity,
                    transition: "opacity 0.25s ease-out",
                }}
                onClick={closeDrawer}
                onTouchMove={(e) => e.preventDefault()} // Prevent background scroll
                onTouchStart={(e) => e.preventDefault()} // Prevent background interaction
            />

            {/* Cart Drawer */}
            <div
                ref={drawerRef}
                data-drawer-container
                className="fixed bottom-0 w-full z-[99] bg-white/95 backdrop-blur-xl border border-gray-200 rounded-t-2xl shadow-2xl max-h-[75vh] overflow-hidden"
                style={{
                    transform: `translateY(${translateY}px)`,
                    transition: isDragging ? "none" : "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
                    overscrollBehavior: preventOverscroll ? "none" : "auto", // Dynamic overscroll behavior
                    WebkitOverflowScrolling: "touch", // smooth on iOS
                    touchAction: "pan-y"             // only allow vertical scroll
                }}
                onClick={(e) => e.stopPropagation()} // Prevent event bubbling
                onTouchStart={(e) => e.stopPropagation()} // Isolate touch events
                onTouchMove={(e) => e.stopPropagation()} // Isolate scroll events
            >
                {/* Drag handle area */}
                <div
                    ref={dragHandleRef}
                    className="px-4 py-3 border-b border-gray-200 sticky top-0 bg-white/95 backdrop-blur-xl z-10 rounded-t-2xl cursor-grab active:cursor-grabbing"
                    style={{ touchAction: "none" }} // Only prevent touch on the handle area
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                >
                    <div className="flex items-center justify-between">
                        <h2 className="font-bold text-lg text-gray-900">
                            {t("title")}
                        </h2>
                        <button
                            onClick={closeDrawer}
                            className="rounded-full h-8 w-8 text-gray-600 hover:bg-gray-100 active:bg-gray-200 flex items-center justify-center transition-colors"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    {/* Interactive handle indicator */}
                    <div className="w-12 h-1 bg-gray-300 rounded-full mx-auto mt-2 transition-all duration-150" />
                </div>

                {/* Scrollable cart content */}
                <div
                    data-drawer-scrollable
                    className="overflow-y-auto max-h-[calc(75vh-70px)]"
                    style={{
                        touchAction: "auto", // Allow normal scrolling in content area
                        overscrollBehavior: preventOverscroll ? "none" : "auto" // Dynamic overscroll behavior
                    }}
                    onTouchStart={(e) => {
                        handleContentTouchStart(e);
                        // Always stop propagation to prevent background interaction
                        e.stopPropagation();
                    }}
                    onTouchMove={(e) => {
                        handleTouchMove(e);
                        // Stop propagation to keep events within drawer
                        e.stopPropagation();
                    }}
                    onTouchEnd={(e) => {
                        handleTouchEnd();
                        e.stopPropagation();
                    }}
                >
                    <div className="p-4">
                        {/* Countdown UI - shown after order is sent */}
                        {isInCountdownMode ? (
                            <div className="flex flex-col items-center justify-center py-12">
                                {/* Success checkmark */}
                                <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mb-6 animate-pulse">
                                    <CheckCircle2 className="w-12 h-12 text-green-600" />
                                </div>

                                {/* Success message */}
                                <h3 className="text-xl font-bold text-gray-900 mb-2">
                                    {tCancellation("orderSent")}
                                </h3>

                                {/* Progress bar */}
                                <div className="w-full max-w-xs mb-6">
                                    <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-brand-gradient transition-all duration-1000 ease-linear"
                                            style={{
                                                width: `${(countdownSeconds / CANCELLATION_WINDOW_SECONDS) * 100}%`,
                                            }}
                                        />
                                    </div>
                                </div>

                                {/* Cancel button with countdown */}
                                <button
                                    onClick={handleCancelOrder}
                                    disabled={cancelOrderMutation.isPending}
                                    className="w-full max-w-xs py-4 px-6 rounded-xl font-semibold text-white bg-red-500 hover:bg-red-600 active:bg-red-700 disabled:bg-gray-400 disabled:cursor-not-allowed shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 disabled:hover:scale-100 transition-all duration-200"
                                >
                                    {cancelOrderMutation.isPending
                                        ? t("buttons.processing")
                                        : tCancellation("cancelIn", { seconds: countdownSeconds })}
                                </button>
                            </div>
                        ) : cartItems.length > 0 ? (
                            <div className="grid gap-3">
                                {cartItems.map((item) => (
                                    <div
                                        key={item.id}
                                        className="overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900 shadow-sm"
                                    >
                                        <div className="p-3">
                                            <div className="flex items-center gap-3">
                                                {/* Show image only for regular items that have one, or structured menus without image frame */}
                                                {item.type === 'item' && (
                                                    <div className="relative flex-shrink-0">
                                                        {item.image_url ? (
                                                            <Image
                                                                src={item.image_url}
                                                                alt={item.name}
                                                                width={50}
                                                                height={50}
                                                                className="w-[50px] h-[50px] rounded-lg object-cover border border-gray-200"
                                                            />
                                                        ) : (
                                                            <div className="w-[50px] h-[50px] rounded-lg bg-gray-200 border border-gray-200" />
                                                        )}
                                                    </div>
                                                )}
                                                <div className="flex-1">
                                                    <h3 className="font-medium text-gray-900">
                                                        {item.name}
                                                    </h3>


                                                    {/* Option badges - only for regular items */}
                                                    {item.type === 'item' && item.options && item.options.length > 0 && (
                                                        <div className="flex flex-wrap gap-1 mt-1 mb-2">
                                                            {item.options.map((option, index) => (
                                                                <span
                                                                    key={`${option.groupId}-${option.optionId}-${index}`}
                                                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700"
                                                                >
                                                                    {option.optionName}
                                                                    {option.quantity > 1 && (
                                                                        <span className="ml-1 text-gray-500">
                                                                            ×{option.quantity}
                                                                        </span>
                                                                    )}
                                                                    {option.priceAdjustment !== 0 && (
                                                                        <span className="ml-1 text-green-600 font-medium">
                                                                            {option.priceAdjustment > 0 ? '+' : ''}{formatCurrency(option.priceAdjustment)}
                                                                        </span>
                                                                    )}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}

                                                    {/* Course selections for structured menus */}
                                                    {item.type === 'structured_menu' && (item as StructuredMenuCartItem).courses && (item as StructuredMenuCartItem).courses.length > 0 && (
                                                        <div className="mt-2 mb-2">
                                                            {(item as StructuredMenuCartItem).courses.map((course) => (
                                                                <div key={course.id} className="mb-2">
                                                                    <div className="text-xs font-medium text-gray-700 mb-0.5">
                                                                        {course.name}:
                                                                    </div>
                                                                    <div className="flex flex-col gap-1">
                                                                        {course.selectedItems.map((selectedItem) => (
                                                                            <div key={selectedItem.id} className="flex flex-col">
                                                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs bg-blue-50 text-blue-700 border border-blue-200 w-fit">
                                                                                    {selectedItem.name}
                                                                                </span>
                                                                                {/* Show item options if they exist */}
                                                                                {selectedItem.options && selectedItem.options.length > 0 && (
                                                                                    <div className="ml-3 mt-1 flex flex-wrap gap-1">
                                                                                        {selectedItem.options.map((option, optIndex) => (
                                                                                            <span
                                                                                                key={`${option.groupId}-${option.optionId}-${optIndex}`}
                                                                                                className="text-xs text-gray-600 bg-gray-50 px-1.5 py-0.5 rounded border border-gray-200"
                                                                                            >
                                                                                                {option.optionName}
                                                                                                {option.priceAdjustment !== 0 && (
                                                                                                    <span className={option.priceAdjustment > 0 ? "text-green-600 font-medium" : "text-red-600 font-medium"}>
                                                                                                        {' '}({option.priceAdjustment > 0 ? '+' : ''}{formatCurrency(option.priceAdjustment)})
                                                                                                    </span>
                                                                                                )}
                                                                                            </span>
                                                                                        ))}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}

                                                    <div className="flex items-center justify-between mt-1">
                                                        <p className="font-semibold text-gray-900">
                                                            {formatCurrency(item.totalPrice)}
                                                        </p>
                                                        <div className="flex items-center gap-1">
                                                            <button
                                                                onClick={() => updateItemQuantity(item.id, item.quantity - 1)}
                                                                className="h-7 w-7 rounded-full border-gray-300 bg-white hover:bg-gray-50 active:bg-gray-100 text-gray-600 hover:scale-105 active:scale-95 transition-all duration-200 flex items-center justify-center border"
                                                            >
                                                                <Minus className="h-3 w-3" />
                                                            </button>
                                                            <span className="text-sm font-medium w-6 text-center text-gray-900">
                                                                {item.quantity}
                                                            </span>
                                                            <button
                                                                onClick={() => updateItemQuantity(item.id, item.quantity + 1)}
                                                                className="h-7 w-7 rounded-full border-gray-300 bg-white hover:bg-gray-50 active:bg-gray-100 text-gray-600 hover:scale-105 active:scale-95 transition-all duration-200 flex items-center justify-center border"
                                                            >
                                                                <Plus className="h-3 w-3" />
                                                            </button>
                                                            <button
                                                                onClick={() => removeItem(item.id)}
                                                                className="h-7 w-7 rounded-full text-red-500 hover:bg-red-50 active:bg-red-100 hover:scale-105 active:scale-95 transition-all duration-200 flex items-center justify-center"
                                                            >
                                                                <X className="h-3 w-3" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}

                                {/* Order Summary */}
                                <div className="mt-4 border-t border-gray-200 pt-4">
                                  <div className="flex justify-between font-bold text-lg mt-2">
                                      <span className="text-gray-900">{t("summary.total")}</span>
                                      <span className="text-gray-900">
                                          {formatCurrency(total)}
                                      </span>
                                  </div>
                                </div>

                                {/* Action Button - Checkout or Send Order based on can_pay_table */}
                                {canPayTable ? (
                                    <button
                                        onClick={handleCheckout}
                                        disabled={!guestToken || !canOrder || cartItems.length === 0}
                                        className="w-full mt-4 mb-4 bg-brand-gradient disabled:cursor-not-allowed py-4 rounded-xl font-semibold text-white shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 disabled:hover:scale-100 transition-all duration-200"
                                    >
                                        {t("buttons.checkout")}
                                    </button>
                                ) : (
                                    <button
                                        onClick={handleDirectOrder}
                                        disabled={!guestToken || !canOrder || cartItems.length === 0 || createPendingOrderMutation.isPending}
                                        className="w-full mt-4 mb-4 bg-brand-gradient disabled:cursor-not-allowed py-4 rounded-xl font-semibold text-white shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 disabled:hover:scale-100 transition-all duration-200"
                                    >
                                        {createPendingOrderMutation.isPending ? t("buttons.processing") : t("buttons.sendOrder")}
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="text-center py-8">
                                <ShoppingBag className="h-10 w-10 mx-auto text-gray-400 mb-3" />
                                <h3 className="font-medium text-lg mb-1 text-gray-900">
                                    {t("empty.title")}
                                </h3>
                                <p className="text-gray-600">
                                    {t("empty.description")}
                                </p>
                                <button
                                    onClick={closeDrawer}
                                    className="mt-4 mb-4 bg-brand-gradient py-3 px-6 rounded-xl font-semibold text-white shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all duration-200"
                                >
                                    {t("empty.button")}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

        </>
    );

    // Render drawer using portal to document body
    return createPortal(drawerContent, document.body);
}
