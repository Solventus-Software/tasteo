"use client";
import { useState, useRef, useEffect, useCallback, memo } from "react";
import { createPortal } from "react-dom";
import { useTranslations, useLocale } from 'next-intl';
import { Menu as MenuIcon, X } from "lucide-react";
import { MenuCourse } from "./menu-course";
import { useCartStore } from "@/lib/store/cart-store";
import { useSession } from "@/lib/hooks/use-session";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import type { Id } from "@/convex/_generated/dataModel";
import { formatCurrency } from "@/lib/utils/currency";
interface OptionSelection {
    optionId: string;
    quantity: number;
}
interface OptionGroupSelections {
    [groupId: string]: OptionSelection[];
}
interface MenuCourseItemSelection {
    courseItemId: string;
    selected: boolean;
    selectedOptions?: OptionGroupSelections;
    priceAdjustment?: number;
}
interface MenuCourseSelections {
    [courseId: string]: MenuCourseItemSelection[];
}
interface MenuCourseValidation {
    [courseId: string]: boolean;
}
interface Menu {
    id: Id<"structured_menus"> | string;
    name: string;
    description?: string | undefined;
    price: number;
    kind: "fixed" | "selection";
    is_active: boolean;
    sort_order?: number;
    menu_courses?: MenuCourseType[];
}
interface MenuCourseType {
    id: Id<"menu_courses"> | string;
    name: string;
    description?: string | undefined;
    course_type: string;
    course_order: number;
    is_required?: boolean | undefined;
    min_selections?: number | undefined;
    max_selections?: number | undefined;
    menu_course_items?: MenuCourseItemType[];
}
interface MenuCourseItemType {
    id: Id<"menu_course_items"> | string;
    sort_order?: number | undefined;
    item: {
        id: Id<"items"> | string;
        name: string;
        description?: string | undefined;
        price: number;
        image_url?: string | undefined;
        is_available: boolean;
        is_popular?: boolean | undefined;
        preparation_time?: number | undefined;
        allergens?: string[];
        dietary_restrictions?: string[];
        category?: {
            id: Id<"categories"> | string;
            name: string;
            description?: string | undefined;
        } | null;
    };
}
interface MenuContentProps {
    menus: Menu[];
    onMenuClick?: (menu: Menu) => void;
    onSelectMenu?: (menu: Menu) => void;
    canOrder?: boolean;
}
const MenuContentComponent = memo(function MenuContent({ menus, canOrder: canOrderProp }: MenuContentProps) {
    const structuredMenuT = useTranslations('structuredMenu');
    const commonT = useTranslations('publicCommon');
    useLocale(); // Used for context
    const params = useParams();
    const restaurantSlug = params.slug as string;
    const { canOrder: sessionCanOrder } = useSession(restaurantSlug);
    const canOrder = canOrderProp !== undefined ? canOrderProp : sessionCanOrder;
    const [cachedOptionsData, setCachedOptionsData] = useState<{
        [itemId: string]: Array<{
            id: string;
            name: string;
            options?: Array<{
                id: string;
                name: string;
                price_adjustment: number;
            }>;
        }>;
    }>({});
    const { addStructuredMenu, setRestaurant } = useCartStore();
    const [activeCardIndex, setActiveCardIndex] = useState(0);
    const [selectedMenuForDetails, setSelectedMenuForDetails] =
        useState<Menu | null>(null);
    const [mounted, setMounted] = useState(false);
    const [restaurantBgColor, setRestaurantBgColor] =
        useState("rgb(248, 250, 252)");
    const [isAdding, setIsAdding] = useState(false);
    const [isPressed, setIsPressed] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    const [showTick, setShowTick] = useState(false);
    const [courseSelections, setCourseSelections] = useState<MenuCourseSelections>({});
    const [courseValidations, setCourseValidations] = useState<MenuCourseValidation>({});
    const [translateY, setTranslateY] = useState(1000);
    const [backdropOpacity, setBackdropOpacity] = useState(0);
    const [modalHeight, setModalHeight] = useState("calc(100dvh - 80px)");
    const [isExpanded, setIsExpanded] = useState(false); // Track if modal has been expanded
    const [isDragging, setIsDragging] = useState(false);
    const [touchStartY, setTouchStartY] = useState(0);
    const [isScrollDragging, setIsScrollDragging] = useState(false);
    const [isAtScrollTop, setIsAtScrollTop] = useState(true);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const modalRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const isAnimatingRef = useRef(false);
    const DRAG_THRESHOLD = 0.125;
    const MIN_DRAG_DISTANCE = 5;
    const SCROLL_EXPANSION_THRESHOLD = 300; // Much larger threshold for gradual expansion
    useEffect(() => {
        setMounted(true);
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
    const getMenuTypeLabel = (kind: string): string => {
        const labels: Record<string, string> = {
            fixed: structuredMenuT("fixedMenu"),
            selection: structuredMenuT("selectionMenu"),
        };
        return labels[kind] || structuredMenuT("specialMenu");
    };
    const isAllInclusive = (menu: Menu): boolean => {
        return menu.kind === "fixed";
    };
    const hasVegetarianOptions = (menu: Menu): boolean => {
        return (
            menu.menu_courses?.some(
                (course) =>
                    course.name.toLowerCase().includes("vegetarian") ||
                    course.name.toLowerCase().includes("vegetariano") ||
                    course.name.toLowerCase().includes("vegano"),
            ) || false
        );
    };
    const [cardScales, setCardScales] = useState<number[]>([]);
    const updateActiveCard = useCallback(() => {
        if (!scrollContainerRef.current) return;
        const container = scrollContainerRef.current;
        const scrollLeft = container.scrollLeft;
        const cardWidth = 288 + 16; // w-72 + gap
        const newIndex = Math.round(scrollLeft / cardWidth);
        setActiveCardIndex(Math.max(0, Math.min(newIndex, menus.length - 1)));
    }, [menus.length]);
    const handleScroll = useCallback(() => {
        if (!scrollContainerRef.current) return;
        const container = scrollContainerRef.current;
        const scrollLeft = container.scrollLeft;
        const cardWidth = 288 + 16; // w-72 + gap
        const containerCenter = scrollLeft + container.offsetWidth / 2;
        const newScales = menus.map((_, index) => {
            const cardCenter = (index * cardWidth) + (cardWidth / 2);
            const distance = Math.abs(containerCenter - cardCenter);
            const maxDistance = cardWidth * 1.5; // Cards within 1.5 card widths get scaled
            const normalizedDistance = Math.min(distance / maxDistance, 1);
            const scale = 1.05 - (normalizedDistance * 0.05);
            return scale;
        });
        setCardScales(newScales);
        if (scrollTimeoutRef.current) {
            clearTimeout(scrollTimeoutRef.current);
        }
        scrollTimeoutRef.current = setTimeout(() => {
            updateActiveCard();
        }, 100);
    }, [updateActiveCard, menus]);
    useEffect(() => {
        if (menus.length > 0 && scrollContainerRef.current) {
            handleScroll();
        }
    }, [menus.length, handleScroll]);
    const closeMenuDetails = useCallback(() => {
        isAnimatingRef.current = true;
        setTranslateY(window.innerHeight);
        setTimeout(() => {
            setBackdropOpacity(0);
        }, 50);
        setTimeout(() => {
            setSelectedMenuForDetails(null);
            isAnimatingRef.current = false;
        }, 350);
    }, []);
    const rafRef = useRef<number | null>(null);
    const lastScrollProgress = useRef(0);
    const handleModalScroll = useCallback(() => {
        if (!contentRef.current) return;
        if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
        }
        rafRef.current = requestAnimationFrame(() => {
            if (!contentRef.current) return;
            const scrollTop = contentRef.current.scrollTop;
            setIsAtScrollTop(scrollTop <= 2);
            if (isExpanded) return;
            const rawProgress = Math.min(
                scrollTop / SCROLL_EXPANSION_THRESHOLD,
                1,
            );
            const easedProgress = 1 - Math.pow(1 - rawProgress, 4);
            const progressDiff = Math.abs(
                easedProgress - lastScrollProgress.current,
            );
            if (
                progressDiff < 0.005 &&
                easedProgress !== 0 &&
                easedProgress !== 1
            )
                return;
            lastScrollProgress.current = easedProgress;
            const initialHeight = window.innerHeight - 80; // 80px gap
            const fullHeight = window.innerHeight - 10; // Keep small gap at full expansion
            const heightDifference = fullHeight - initialHeight;
            const currentHeight =
                initialHeight + heightDifference * easedProgress;
            setModalHeight(`${Math.round(currentHeight)}px`);
            if (easedProgress >= 0.95) {
                setIsExpanded(true);
                setModalHeight(`${fullHeight}px`);
            }
        });
    }, [isExpanded]);
    const handleCourseSelectionChange = useCallback((
        courseId: string,
        selections: MenuCourseItemSelection[],
        isValid: boolean,
        optionsData?: { [itemId: string]: Array<{ id: string; name: string; options?: Array<{ id: string; name: string; price_adjustment: number }> }> }
    ) => {
        setCourseSelections(prev => ({
            ...prev,
            [courseId]: selections
        }));
        setCourseValidations(prev => ({
            ...prev,
            [courseId]: isValid
        }));
        if (optionsData) {
            setCachedOptionsData(prev => ({
                ...prev,
                ...optionsData
            }));
        }
    }, []);
    const openMenuDetails = useCallback((menu: Menu) => {
        setSelectedMenuForDetails(menu);
        setCourseSelections({});
        setCourseValidations({});
        setCachedOptionsData({});
    }, []);
    useEffect(() => {
        if (selectedMenuForDetails) {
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
    }, [selectedMenuForDetails]);
    const areAllSelectionsValid = useCallback((menu: Menu): boolean => {
        if (!menu.menu_courses) return true;
        for (const course of menu.menu_courses) {
            const isValid = courseValidations[course.id];
            if (isValid === undefined) {
                return course.is_required ? false : true;
            }
            if (!isValid) return false;
        }
        return true;
    }, [courseValidations]);
    const calculateTotalPriceAdjustment = useCallback((menu: Menu): number => {
        if (!menu.menu_courses) return 0;
        let totalAdjustment = 0;
        menu.menu_courses.forEach(course => {
            const selections = courseSelections[course.id] || [];
            selections.forEach(selection => {
                if (selection.selected && selection.priceAdjustment) {
                    totalAdjustment += selection.priceAdjustment;
                }
            });
        });
        return totalAdjustment;
    }, [courseSelections]);
    const handleAddToCart = useCallback(async (menu: Menu) => {
        if (isAdding) return;
        if (!areAllSelectionsValid(menu)) {
            toast.error(commonT('completeRequiredSelections'));
            return;
        }
        setIsAdding(true);
        setIsPressed(true);
        const restaurantSlug = window.location.pathname.split('/')[1];
        setRestaurant(restaurantSlug);
        const courses = menu.menu_courses?.map(course => {
            const courseSelectionData = courseSelections[course.id] || [];
            const selectedItemIds = new Set(courseSelectionData.filter(s => s.selected).map(s => s.courseItemId));
            const itemsToInclude = selectedItemIds.size > 0
                ? course.menu_course_items?.filter(courseItem => selectedItemIds.has(courseItem.id)) || []
                : course.is_required === false ? [] : course.menu_course_items || [];
            return {
                id: course.id,
                name: course.name,
                description: course.description,
                selectedItems: itemsToInclude.map(courseItem => {
                    const selectionData = courseSelectionData.find(s => s.courseItemId === courseItem.id);
                    const options = selectionData?.selectedOptions ?
                        Object.entries(selectionData.selectedOptions).flatMap(([groupId, selections]) => {
                            const itemOptionsData = cachedOptionsData[courseItem.item.id];
                            const optionGroup = itemOptionsData?.find(group => group.id === groupId);
                            return selections.map(selection => {
                                const option = optionGroup?.options?.find(opt => opt.id === selection.optionId);
                                return {
                                    groupId,
                                    groupName: optionGroup?.name || `Group-${groupId}`,
                                    optionId: selection.optionId,
                                    optionName: option?.name || `Option-${selection.optionId}`,
                                    priceAdjustment: option?.price_adjustment || 0,
                                    quantity: selection.quantity
                                };
                            });
                        })
                        : [];
                    return {
                        id: courseItem.item.id,
                        name: courseItem.item.name,
                        description: courseItem.item.description,
                        image_url: courseItem.item.image_url,
                        allergens: courseItem.item.allergens,
                        options,
                    };
                }),
            };
        }) || [];
        addStructuredMenu({
            type: 'structured_menu',
            structuredMenuId: menu.id,
            name: menu.name,
            description: menu.description,
            price: menu.price,
            quantity: 1,
            restaurantSlug,
            courses,
        });
        await new Promise((resolve) => setTimeout(resolve, 150));
        setShowSuccess(true);
        await new Promise((resolve) => setTimeout(resolve, 150));
        setShowTick(true);
        await new Promise((resolve) => setTimeout(resolve, 500));
        closeMenuDetails();
    }, [addStructuredMenu, setRestaurant, courseSelections, closeMenuDetails, areAllSelectionsValid, cachedOptionsData, isAdding, commonT]);
    useEffect(() => {
        if (selectedMenuForDetails) {
            setIsAdding(false);
            setIsPressed(false);
            setShowSuccess(false);
            setShowTick(false);
            if (isAnimatingRef.current && modalRef.current) {
                modalRef.current.style.transition = "none";
                void modalRef.current.offsetHeight;
                isAnimatingRef.current = false;
            }
            setIsDragging(false);
            setIsScrollDragging(false);
            setIsAtScrollTop(true);
            setIsExpanded(false); // Reset expansion state
            setModalHeight("calc(100dvh - 80px)"); // Reset to initial height with gap
            lastScrollProgress.current = 0; // Reset scroll progress tracking
            setTranslateY(window.innerHeight);
            setBackdropOpacity(0);
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    setTranslateY(0);
                    setBackdropOpacity(1);
                });
            });
            if (modalRef.current) {
                requestAnimationFrame(() => {
                    if (modalRef.current) {
                        modalRef.current.style.transition =
                            "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)";
                    }
                });
            }
            document.body.style.overflow = "hidden";
            document.body.style.overscrollBehavior = "none";
            if (contentRef.current) {
                contentRef.current.scrollTop = 0;
            }
        } else {
            document.body.style.overflow = "";
            document.body.style.overscrollBehavior = "";
        }
    }, [selectedMenuForDetails]);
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
        setIsDragging(true);
    }, []);
    const handleModalTouchMove = useCallback(
        (e: React.TouchEvent) => {
            if (!isDragging) return;
            const currentY = e.touches[0].clientY;
            const deltaY = currentY - touchStartY;
            if (deltaY <= 0 || deltaY < MIN_DRAG_DISTANCE) return;
            const resistance = 0.8;
            setTranslateY(deltaY * resistance);
            setBackdropOpacity(Math.max(0.3, 1 - deltaY * 0.003));
        },
        [isDragging, touchStartY],
    );
    const handleModalTouchEnd = useCallback(() => {
        setIsDragging(false);
        const shouldClose = translateY > window.innerHeight * DRAG_THRESHOLD;
        if (shouldClose) {
            closeMenuDetails();
        } else {
            setTranslateY(0);
            setBackdropOpacity(1);
        }
    }, [translateY, closeMenuDetails]);
    const handleContentTouchStart = useCallback(
        (e: React.TouchEvent) => {
            if (!isAtScrollTop) return;
            setTouchStartY(e.touches[0].clientY);
        },
        [isAtScrollTop],
    );
    const handleContentTouchMove = useCallback(
        (e: React.TouchEvent) => {
            if (!contentRef.current || !isAtScrollTop) return;
            const currentY = e.touches[0].clientY;
            const deltaY = currentY - touchStartY;
            if (deltaY > 30) {
                e.preventDefault();
                e.stopPropagation();
                if (!isScrollDragging) {
                    setIsScrollDragging(true);
                    setIsDragging(true);
                }
                const resistance = 0.6;
                setTranslateY(deltaY * resistance);
                setBackdropOpacity(Math.max(0.3, 1 - deltaY * 0.002));
            }
        },
        [isAtScrollTop, touchStartY, isScrollDragging],
    );
    const handleContentTouchEnd = useCallback(() => {
        if (!isScrollDragging) return;
        setIsScrollDragging(false);
        setIsDragging(false);
        const shouldClose = translateY > window.innerHeight * DRAG_THRESHOLD;
        if (shouldClose) {
            closeMenuDetails();
        } else {
            setTranslateY(0);
            setBackdropOpacity(1);
        }
    }, [isScrollDragging, translateY, closeMenuDetails]);
    const dragBarStyle = {
        backgroundColor: `rgba(156, 163, 175, 1)`,
        width: "48px",
        height: "4px",
    };
    useEffect(() => {
        return () => {
            if (scrollTimeoutRef.current) {
                clearTimeout(scrollTimeoutRef.current);
            }
            if (rafRef.current) {
                cancelAnimationFrame(rafRef.current);
            }
            document.body.style.overflow = "";
        };
    }, []);
    if (!mounted) return null;
    const modalContent = selectedMenuForDetails && (
        <>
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
            <div
                className="fixed inset-0 z-[99] flex items-end justify-center"
                onClick={closeMenuDetails}
                style={{ touchAction: "none" }}
                onTouchMove={(e) => e.stopPropagation()}
            >
                <div
                    ref={modalRef}
                    className="item-modal min-h-[95vh] restaurant-theme relative w-full rounded-t-[24px] overflow-hidden shadow-2xl flex flex-col"
                    style={{
                        transform: `translateY(${translateY}px)`,
                        backgroundColor: restaurantBgColor,
                        height: modalHeight,
                        maxHeight: modalHeight,
                        minHeight: "auto", // Override restaurant-theme min-height
                        paddingBottom: "env(safe-area-inset-bottom)",
                        willChange: "transform, height",
                        backfaceVisibility: "hidden",
                        WebkitBackfaceVisibility: "hidden",
                        transition: isDragging
                            ? "none"
                            : "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div
                        className="header-overlay absolute top-0 left-0 right-0 z-40 overflow-hidden cursor-grab active:cursor-grabbing"
                        style={{
                            height: "120px",
                            backgroundColor: restaurantBgColor,
                            backdropFilter: "saturate(180%) blur(20px)",
                            WebkitBackdropFilter: "saturate(180%) blur(20px)",
                            boxShadow: "0 1px 0 rgba(0, 0, 0, 0.08)",
                        }}
                        onTouchStart={handleModalTouchStart}
                        onTouchMove={handleModalTouchMove}
                        onTouchEnd={handleModalTouchEnd}
                    >
                        <div className="absolute top-0 left-0 right-0 h-12 z-50 pointer-events-none">
                            <div className="flex justify-center items-center h-full">
                                <div
                                    className="bg-gray-300 rounded-full"
                                    style={dragBarStyle}
                                />
                            </div>
                        </div>
                        <div className="relative h-full flex flex-col">
                            <div className="flex items-center justify-between px-4 pt-12 h-16">
                                <div className="flex-1 mx-4">
                                    <h2 className="font-semibold truncate text-lg text-gray-900">
                                        {selectedMenuForDetails.name}
                                    </h2>
                                    <p className="text-sm text-gray-600">
                                        {getMenuTypeLabel(
                                            selectedMenuForDetails.kind,
                                        )}
                                    </p>
                                </div>
                                <div className="flex gap-2">
                                    <div className="text-right mr-2">
                                        <div className="text-xl font-bold text-gray-900">
                                            {formatCurrency(
                                                selectedMenuForDetails.price,
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            closeMenuDetails();
                                        }}
                                        className="flex items-center justify-center w-11 h-11 rounded-full backdrop-blur-md active:scale-95 transition-all duration-300 pointer-events-auto"
                                        style={{
                                            backgroundColor:
                                                "rgba(0, 0, 0, 0.04)",
                                            border: "1px solid rgba(0, 0, 0, 0.06)",
                                        }}
                                    >
                                        <X
                                            className="w-5 h-5 transition-colors duration-300"
                                            style={{ color: "#374151" }}
                                        />
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div
                        ref={contentRef}
                        className="flex-1 overflow-y-auto overscroll-none restaurant-theme"
                        style={{
                            paddingTop: "120px",
                            paddingBottom: "50px",
                            WebkitOverflowScrolling: "touch",
                            overscrollBehavior: isScrollDragging
                                ? "none"
                                : "contain",
                            touchAction: isScrollDragging ? "none" : "pan-y",
                        }}
                        onTouchStart={handleContentTouchStart}
                        onTouchMove={handleContentTouchMove}
                        onTouchEnd={handleContentTouchEnd}
                        onScroll={handleModalScroll}
                    >
                        <div className="min-h-full flex flex-col">
                            {selectedMenuForDetails.description && (
                                <div className="px-4 py-4">
                                    <p className="leading-relaxed text-gray-600">
                                        {selectedMenuForDetails.description}
                                    </p>
                                </div>
                            )}
                            {selectedMenuForDetails.menu_courses &&
                                selectedMenuForDetails.menu_courses.length >
                                    0 && (
                                    <div className="px-4">
                                        <h3 className="font-semibold mb-3 text-lg text-gray-900">
                                            {structuredMenuT("dishesIncluded")} (
                                            {
                                                selectedMenuForDetails
                                                    .menu_courses.length
                                            }
                                            )
                                        </h3>
                                        <div className="space-y-6">
                                            {selectedMenuForDetails.menu_courses.map(
                                                (course) => (
                                                    <div
                                                        key={course.id}
                                                        className="transition-all"
                                                    >
                                                        <MenuCourse
                                                            course={course}
                                                            restaurantSlug={restaurantSlug}
                                                            onSelectionChange={handleCourseSelectionChange}
                                                        />
                                                    </div>
                                                ),
                                            )}
                                        </div>
                                    </div>
                                )}
                            <div className="h-24" />
                        </div>
                    </div>
                    {canOrder && (
                    <div className="absolute left-0 right-0 px-4 pt-6 pb-6 pointer-events-none" style={{
                        bottom: 'env(safe-area-inset-bottom)',
                        background: `linear-gradient(to bottom, transparent 0%, ${restaurantBgColor} 15%, ${restaurantBgColor} 100%)`,
                        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom) + 1.5rem)'
                    }}>
                        <button
                                        onClick={() => areAllSelectionsValid(selectedMenuForDetails) && handleAddToCart(selectedMenuForDetails)}
                                        onMouseDown={() => !isAdding && areAllSelectionsValid(selectedMenuForDetails) && setIsPressed(true)}
                                        onMouseUp={() => setIsPressed(false)}
                                        onMouseLeave={() => setIsPressed(false)}
                                        onTouchStart={() => {
                                            if (!isAdding && areAllSelectionsValid(selectedMenuForDetails)) {
                                                setTimeout(() => setIsPressed(true), 16);
                                            }
                                        }}
                                        onTouchEnd={() => {
                                            setTimeout(() => setIsPressed(false), 50);
                                        }}
                                        disabled={isAdding || !areAllSelectionsValid(selectedMenuForDetails)}
                                        className={`
                                            w-full font-semibold py-4 px-6 rounded-xl flex items-center justify-center gap-3
                                            transition-all duration-300 ease-out transform pointer-events-auto
                                            ${
                                                showSuccess
                                                    ? "bg-green-500 text-white scale-[1.02] shadow-lg shadow-green-500/25"
                                                    : !areAllSelectionsValid(selectedMenuForDetails)
                                                      ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                                                      : isPressed
                                                        ? "bg-gray-800 text-white scale-[0.985] shadow-md"
                                                        : "bg-black hover:bg-gray-900 text-white hover:scale-[1.005] hover:shadow-lg"
                                            }
                                            ${isAdding ? "cursor-not-allowed" : "cursor-pointer"}
                                        `}
                                    >
                                        {showSuccess ? (
                                            <div className="flex items-center gap-3">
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
                                                                strokeDasharray: "100",
                                                                strokeDashoffset: showTick ? "0" : "100",
                                                                transition: "stroke-dashoffset 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
                                                            }}
                                                        />
                                                    </svg>
                                                </div>
                                                <span className="animate-pulse font-medium">
                                                    {commonT('added')}
                                                </span>
                                            </div>
                                        ) : (
                                            <span
                                                className={`transition-all duration-300 ease-out ${isPressed ? "scale-[0.99]" : "scale-100"}`}
                                            >
                                                {!areAllSelectionsValid(selectedMenuForDetails)
                                                    ? commonT('completeRequiredSelections')
                                                    : (() => {
                                                        const priceAdjustment = calculateTotalPriceAdjustment(selectedMenuForDetails);
                                                        const totalPrice = selectedMenuForDetails.price + priceAdjustment;
                                                        return `${commonT('addToOrder')} • ${formatCurrency(totalPrice)}`;
                                                    })()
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
    return (
        <div className="menu-carousel-container h-full relative">
            <div
                ref={scrollContainerRef}
                className="flex gap-4 h-full overflow-x-auto overflow-y-hidden px-4 py-2"
                style={{
                    scrollSnapType: "x mandatory",
                    WebkitOverflowScrolling: "touch",
                    msOverflowStyle: "none",
                    scrollbarWidth: "none",
                }}
                onScroll={handleScroll}
            >
                {menus.length > 0 ? (
                    menus.map((menu, index) => {
                        const scale = cardScales[index] || 1.0;
                        const isActive = activeCardIndex === index;
                        return (
                            <div
                                key={menu.id}
                                className={`menu-card flex-shrink-0 relative bg-white rounded-2xl border border-gray-200/60 overflow-hidden touch-manipulation shadow-sm hover:shadow-md w-72 h-36 ${
                                    isActive
                                        ? "shadow-2xl border-gray-300 ring-1 ring-primary/20 bg-brand-soft"
                                        : ""
                                }`}
                                style={{
                                    scrollSnapAlign: "center",
                                    transform: `scale(${scale})`,
                                    transition: 'transform 0.1s ease-out, box-shadow 0.3s ease-out, border-color 0.3s ease-out'
                                }}
                                onClick={() => openMenuDetails(menu)}
                            >
                            <div className="absolute top-2 right-2 z-20">
                                <div className="relative">
                                    <span className="text-lg font-light tracking-tight">
                                        {formatCurrency(menu.price)}
                                    </span>
                                </div>
                            </div>
                            <div className="p-3 h-full flex flex-col relative overflow-hidden">
                                <div className="mb-2 mt-4">
                                    <h3 className="font-bold text-gray-900 text-sm leading-tight line-clamp-1 tracking-tight">
                                        {menu.name}
                                    </h3>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                        <div className="h-px bg-gradient-to-r from-gray-300 to-transparent flex-1" />
                                        <span className="text-[9px] font-medium text-gray-400 uppercase tracking-widest">
                                            {getMenuTypeLabel(menu.kind)}
                                        </span>
                                    </div>
                                </div>
                                {menu.description && (
                                    <p className="text-[10px] text-gray-600 line-clamp-1 mb-2 leading-relaxed font-medium">
                                        {menu.description}
                                    </p>
                                )}
                                <div className="mt-auto flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        {menu.menu_courses &&
                                            menu.menu_courses.length > 0 && (
                                                <div className="flex items-baseline gap-0.5">
                                                    <span className="text-lg font-bold text-gray-900 tracking-tight">
                                                        {
                                                            menu.menu_courses
                                                                .length
                                                        }
                                                    </span>
                                                    <span className="text-[9px] font-medium text-gray-500 uppercase">
                                                        {structuredMenuT("courseCount", { count: menu.menu_courses.length })}
                                                    </span>
                                                </div>
                                            )}
                                        <div className="flex gap-1">
                                            {isAllInclusive(menu) && (
                                                <div
                                                    className="w-1.5 h-1.5 rounded-full bg-green-500"
                                                    title={structuredMenuT("allInclusive")}
                                                />
                                            )}
                                            {hasVegetarianOptions(menu) && (
                                                <div
                                                    className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                                                    title={structuredMenuT("vegetarian")}
                                                />
                                            )}
                                            {menu.menu_courses?.some(
                                                (c) => c.is_required,
                                            ) && (
                                                <div
                                                    className="w-1.5 h-1.5 rounded-full bg-amber-500"
                                                    title={structuredMenuT("curated")}
                                                />
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                openMenuDetails(menu);
                                            }}
                                            className="bg-brand-gradient text-white text-[9px] font-bold px-2.5 py-1 rounded-md transition-all duration-200 active:scale-95 tracking-wide uppercase"
                                        >
                                            {structuredMenuT("more")}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                        );
                    })
                ) : (
                    /* Empty State */
                    <div className="flex-shrink-0 w-72 h-32 bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200 flex items-center justify-center">
                        <div className="text-center">
                            <MenuIcon className="w-5 h-5 text-gray-300 mx-auto mb-1.5" />
                            <p className="text-xs text-gray-500 font-medium">
                                {structuredMenuT("noMenus")}
                            </p>
                        </div>
                    </div>
                )}
            </div>
            {mounted &&
                modalContent &&
                createPortal(modalContent, document.body)}
            <style jsx>{`
                /* Hide scrollbar but keep functionality */
                .menu-carousel-container ::-webkit-scrollbar {
                    display: none;
                }
                /* Text truncation */
                .line-clamp-1 {
                    display: -webkit-box;
                    -webkit-line-clamp: 1;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                }
                /* Enhanced card transitions */
                .menu-card {
                    -webkit-tap-highlight-color: transparent;
                    will-change: transform;
                    backface-visibility: hidden;
                }
                /* Modal optimizations */
                .item-modal {
                    will-change: transform;
                    -webkit-font-smoothing: antialiased;
                    -webkit-tap-highlight-color: transparent;
                    transform: translateZ(0);
                    backface-visibility: hidden;
                    perspective: 1000px;
                    opacity: 1;
                }
                /* Header overlay styling */
                .header-overlay {
                    backdrop-filter: saturate(180%) blur(20px);
                    -webkit-backdrop-filter: saturate(180%) blur(20px);
                }
                /* Touch manipulation */
                .touch-manipulation {
                    touch-action: manipulation;
                }
                /* Overscroll behavior */
                .overscroll-none {
                    overscroll-behavior: none;
                }
                /* Active states for touch devices */
                @media (hover: none) {
                    .active\\:scale-95:active {
                        transform: scale(0.95);
                    }
                }
            `}</style>
        </div>
    );
});
export { MenuContentComponent as MenuContent };
