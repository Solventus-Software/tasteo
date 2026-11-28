"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import Image from "next/image";
import { AllergenTrigger } from "../ui/allergen-trigger";
import { ItemOptions } from "./item-options";

interface MenuCourseItem {
    id: string;
    sort_order?: number;
    item: {
        id: string;
        name: string;
        description?: string;
        price: number;
        image_url?: string;
        is_available: boolean;
        is_popular?: boolean;
        preparation_time?: number;
        allergens?: string[];
        dietary_restrictions?: string[];
        category?: {
            id: string;
            name: string;
            description?: string;
        } | null;
    };
}

interface OptionSelection {
    optionId: string;
    quantity: number;
}

interface OptionGroupSelections {
    [groupId: string]: OptionSelection[];
}

interface CourseItemProps {
    courseItem: MenuCourseItem;
    isSelected: boolean;
    isIntermediate: boolean;
    canToggle: boolean;
    expandedItemForOptions: string | null;
    restaurantSlug: string;
    itemOptionsSelections: {[itemId: string]: OptionGroupSelections};
    onToggle: (courseItemId: string) => void;
    onImageClick: (courseItem: MenuCourseItem) => void;
    onOptionsComplete: (itemId: string, selections: OptionGroupSelections, isValid: boolean, priceAdjustment: number) => void;
    onCloseOptions: () => void;
}

export function CourseItem({
    courseItem,
    isSelected,
    isIntermediate,
    canToggle,
    expandedItemForOptions,
    restaurantSlug,
    itemOptionsSelections,
    onToggle,
    onImageClick,
    onOptionsComplete,
}: CourseItemProps) {
    const optionsContainerRef = useRef<HTMLDivElement>(null);

    const handleImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
        const img = event.currentTarget;
        const fallbackUrl = "/placeholder.svg?height=80&width=80";
        if (img.src !== fallbackUrl) {
            img.src = fallbackUrl;
        }
    };

    const isExpanded = expandedItemForOptions === courseItem.item.id;

    // Scroll to options container when it expands
    useEffect(() => {
        if (isExpanded && optionsContainerRef.current) {
            // Small delay to allow the expansion animation to start
            setTimeout(() => {
                const container = optionsContainerRef.current;
                if (!container) return;

                // Get the parent item container (the div with "relative" class)
                const itemContainer = container.parentElement;
                if (!itemContainer) return;

                // Find the scrollable content container (parent with overflow-y-auto)
                let scrollableParent = itemContainer.parentElement;
                while (scrollableParent && scrollableParent !== document.body) {
                    const style = window.getComputedStyle(scrollableParent);
                    if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
                        break;
                    }
                    scrollableParent = scrollableParent.parentElement;
                }

                if (scrollableParent) {
                    const itemContainerRect = itemContainer.getBoundingClientRect();
                    const parentRect = scrollableParent.getBoundingClientRect();

                    // Account for the 120px header offset and 16px padding
                    const headerHeight = 120;
                    const topPadding = 16;

                    // Calculate scroll position to show the entire item container at the top
                    const targetScrollTop = scrollableParent.scrollTop + itemContainerRect.top - parentRect.top - headerHeight - topPadding;

                    scrollableParent.scrollTo({
                        top: targetScrollTop,
                        behavior: 'smooth'
                    });
                }
            }, 150);
        }
    }, [isExpanded]);

    return (
        <div className="relative">
            {/* Main Item Container - with scale animations */}
            <div
                className={`group relative transition-all duration-200 rounded-xl border ${
                    isSelected
                        ? 'border-blue-300 bg-blue-50 ring-2 ring-blue-200'
                        : isIntermediate
                        ? 'border-gray-400 bg-gray-50 ring-2 ring-gray-300'
                        : 'border-gray-200/60 bg-white hover:shadow-sm hover:border-gray-300/60'
                } ${
                    canToggle
                        ? 'hover:scale-[1.02] active:scale-[0.98]'
                        : 'opacity-50'
                }`}
            >
                {/* Main clickable area for selection/expansion toggle */}
                <div
                    className={`p-4 cursor-pointer ${canToggle ? '' : 'cursor-not-allowed'}`}
                    onClick={() => canToggle && onToggle(courseItem.id)}
                >
                    <div className={`flex ${courseItem.item.image_url ? 'gap-4' : 'gap-0'}`}>
                        {/* Item Image - only show if image exists */}
                        {courseItem.item.image_url && (
                            <div className="flex-shrink-0">
                                <div
                                    className="relative w-24 h-24 rounded-xl overflow-hidden bg-gray-100 cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95 shadow-sm hover:shadow-md"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onImageClick(courseItem);
                                    }}
                                >
                                    <Image
                                        width={96}
                                        height={96}
                                        src={courseItem.item.image_url}
                                        alt={courseItem.item.name}
                                        className="w-full h-full object-cover transition-transform duration-300"
                                        onError={handleImageError}
                                    />
                                    {/* Zoom indicator */}
                                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors duration-200 flex items-center justify-center">
                                        <div className="w-6 h-6 rounded-full bg-white/60 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
                                            <svg
                                                className="w-3 h-3 text-gray-700"
                                                fill="none"
                                                stroke="currentColor"
                                                viewBox="0 0 24 24"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth="2"
                                                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"
                                                />
                                            </svg>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Item Content */}
                        <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between mb-2">
                                {/* Item Name */}
                                <div className="flex-1 min-w-0 pr-2">
                                    <h4 className="font-semibold text-lg leading-tight text-gray-900 mb-2">
                                        {courseItem.item.name}
                                    </h4>
                                </div>

                                {/* Selection Indicator - Right sized */}
                                <div className="flex-shrink-0">
                                    <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all duration-200 ${
                                        isSelected
                                            ? 'bg-blue-500 border-blue-500'
                                            : isIntermediate
                                            ? 'bg-gray-400 border-gray-400'
                                            : 'border-gray-300 bg-white'
                                    }`}>
                                        {isSelected && (
                                            <Check className="w-4 h-4 text-white" />
                                        )}
                                        {isIntermediate && (
                                            <div className="w-2 h-2 rounded-full bg-white"></div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Item Description */}
                            {courseItem.item.description && (
                                <div className="mb-3">
                                    <p className="text-sm leading-relaxed text-gray-600">
                                        {courseItem.item.description}
                                    </p>
                                </div>
                            )}

                            {/* Allergens - bottom left only */}
                            {courseItem.item.allergens && courseItem.item.allergens.length > 0 && (
                                <div className="mt-3">
                                    <AllergenTrigger
                                        allergens={courseItem.item.allergens}
                                        variant="icons"
                                        iconSize={16}
                                        className="opacity-80 hover:opacity-100"
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Expandable Options Container - appears to extend from item */}
            {isExpanded && (
                <div
                    ref={optionsContainerRef}
                    className="-mt-3 pt-4 bg-white border border-gray-200 rounded-b-xl shadow-sm overflow-hidden transition-all duration-300 ease-out animate-in slide-in-from-top-2 fade-in"
                >
                    <div className="px-4 bg-white">
                        <ItemOptions
                            itemId={courseItem.item.id}
                            restaurantSlug={restaurantSlug}
                            initialSelections={itemOptionsSelections[courseItem.item.id]}
                            onSelectionChange={(selections, totalPriceAdjustment, isValid) => {
                                // Pass the validation state and price adjustment from ItemOptions
                                onOptionsComplete(courseItem.item.id, selections, isValid, totalPriceAdjustment);
                            }}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
