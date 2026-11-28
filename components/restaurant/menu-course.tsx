"use client";

import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { useTranslations, useLocale } from 'next-intl';
import Image from "next/image";
import { isCourseValid } from "@/convex/lib/menuCourses";
import { CourseItem } from "./course-item";
import { usePublicItemOptionsConvex } from "@/lib/hooks/use-public-menu";

interface MenuCourse {
    id: string;
    name: string;
    description?: string;
    course_type: string;
    course_order: number;
    is_required?: boolean;
    min_selections?: number;
    max_selections?: number;
    menu_course_items?: MenuCourseItem[];
}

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

interface MenuCourseItemSelection {
    courseItemId: string;
    selected: boolean;
    selectedOptions?: OptionGroupSelections;
    priceAdjustment?: number;
}

interface OptionSelection {
    optionId: string;
    quantity: number;
}

interface OptionGroupSelections {
    [groupId: string]: OptionSelection[];
}

interface MenuCourseProps {
    course: MenuCourse;
    restaurantSlug: string;
    onSelectionChange?: (
        courseId: string,
        selectedItems: MenuCourseItemSelection[],
        isValid: boolean,
        optionsData?: { [itemId: string]: Array<{ id: string; name: string; options?: Array<{ id: string; name: string; price_adjustment: number }> }> }
    ) => void;
}

export function MenuCourse({ course, restaurantSlug, onSelectionChange }: MenuCourseProps) {
    const t = useTranslations('publicCommon');
    const itemOptionsT = useTranslations('itemOptions');
    const currentLocale = useLocale();

    const [selectedImageItem, setSelectedImageItem] = useState<MenuCourseItem | null>(null);
    const [mounted, setMounted] = useState(false);
    const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());

    // New state for handling item options
    const [expandedItemForOptions, setExpandedItemForOptions] = useState<string | null>(null);
    const [itemOptionsSelections, setItemOptionsSelections] = useState<{[itemId: string]: OptionGroupSelections}>({});
    const [itemOptionsValid, setItemOptionsValid] = useState<{[itemId: string]: boolean}>({});
    const [itemOptionsPriceAdjustments, setItemOptionsPriceAdjustments] = useState<{[itemId: string]: number}>({});

    useEffect(() => {
        setMounted(true);
        return () => {
            document.body.style.overflow = "";
        };
    }, []);

    // Fetch options for the currently expanded item using Convex
    const { optionGroups: expandedItemOptions } = usePublicItemOptionsConvex(
        restaurantSlug,
        expandedItemForOptions || undefined,
        currentLocale
    );

    // Cache to store fetched options data for items (to pass to parent)
    const [cachedItemOptions, setCachedItemOptions] = useState<{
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

    // Update cache when options are loaded for an item
    useEffect(() => {
        if (expandedItemForOptions && expandedItemOptions && expandedItemOptions.length > 0) {
            setCachedItemOptions(prev => ({
                ...prev,
                [expandedItemForOptions]: expandedItemOptions as Array<{
                    id: string;
                    name: string;
                    options?: Array<{
                        id: string;
                        name: string;
                        price_adjustment: number;
                    }>;
                }>
            }));
        }
    }, [expandedItemForOptions, expandedItemOptions]);

    // Initialize selections based on course requirements
    useEffect(() => {
        if (!course.menu_course_items || course.menu_course_items.length === 0) return;
        const newSelectedItems = new Set<string>();
        // Only auto-select if required course with exactly one item (no choice)
        if (course.is_required && course.menu_course_items.length === 1) {
            newSelectedItems.add(course.menu_course_items[0].id);
        }
        setSelectedItems(newSelectedItems);
    }, [course]);

    // Check if selection is complete/valid
    const isSelectionValid = useCallback((): boolean => {
        const selectedCount = selectedItems.size;
        return isCourseValid(course, selectedCount);
    }, [selectedItems, course]);

    // Notify parent of selection changes
    useEffect(() => {
        if (onSelectionChange) {
            const selections: MenuCourseItemSelection[] = Array.from(selectedItems).map(itemId => {
                // Find the corresponding menu item ID from the course item ID
                const courseItem = course.menu_course_items?.find(ci => ci.id === itemId);
                const menuItemId = courseItem?.item.id;

                return {
                    courseItemId: itemId,
                    selected: true,
                    selectedOptions: menuItemId ? itemOptionsSelections[menuItemId] : undefined,
                    priceAdjustment: menuItemId ? (itemOptionsPriceAdjustments[menuItemId] || 0) : 0
                };
            });
            const isValid = isSelectionValid();
            // Pass the cached options data to parent so it can use option names when adding to cart
            onSelectionChange(course.id, selections, isValid, cachedItemOptions);
        }
    }, [selectedItems, itemOptionsSelections, itemOptionsPriceAdjustments, course.id, course.menu_course_items, onSelectionChange, isSelectionValid, cachedItemOptions]);

    // Get smart selection message
    const getSelectionMessage = (): string => {
        const itemCount = course.menu_course_items?.length || 0;

        // If no items, return empty
        if (itemCount === 0) return "";

        // If required course with only one item
        if (course.is_required && itemCount === 1) {
            return t("required");
        }

        // Selection range messages
        if (course.min_selections && course.max_selections) {
            if (course.min_selections === course.max_selections) {
                return itemOptionsT("selectExactly", { count: course.min_selections });
            }
            return itemOptionsT("selectRange", {
                min: course.min_selections,
                max: course.max_selections
            });
        }

        if (course.min_selections) {
            return itemOptionsT("selectAtLeast", { min: course.min_selections });
        }

        if (course.max_selections) {
            return itemOptionsT("selectUpTo", { max: course.max_selections });
        }

        // Default for optional courses
        return "";
    };

    // Toggle logic - handles expansion and selection
    const handleItemToggle = (courseItemId: string): void => {
        // Find the actual menu item ID for this course item
        const courseItem = course.menu_course_items?.find(item => item.id === courseItemId);
        if (!courseItem) return;

        const isCurrentlySelected = selectedItems.has(courseItemId);
        const isCurrentlyExpanded = expandedItemForOptions === courseItem.item.id;

        // Check if item has options using cached data (from previous expansions or current fetch)
        const itemCachedOptions = cachedItemOptions[courseItem.item.id];
        const hasKnownOptions = itemCachedOptions && itemCachedOptions.length > 0;

        // If item is selected and has options, allow toggling the expansion to modify selections
        if (isCurrentlySelected && hasKnownOptions) {
            // Toggle expansion visibility to allow modifying selections
            if (isCurrentlyExpanded) {
                setExpandedItemForOptions(null);
            } else {
                setExpandedItemForOptions(courseItem.item.id);
            }
            return;
        }

        // If item is selected (without options), handle deselection
        if (isCurrentlySelected) {
            // Check deselection constraints
            if (course.is_required !== false && course.min_selections && selectedItems.size <= course.min_selections) {
                return; // Cannot deselect - would violate minimum
            }

            // Deselect item
            const newSelected = new Set(selectedItems);
            newSelected.delete(courseItemId);
            setSelectedItems(newSelected);

            // Clear options data for this item
            const newOptionsSelections = { ...itemOptionsSelections };
            delete newOptionsSelections[courseItem.item.id];
            setItemOptionsSelections(newOptionsSelections);
            const newOptionsValid = { ...itemOptionsValid };
            delete newOptionsValid[courseItem.item.id];
            setItemOptionsValid(newOptionsValid);

            // Close expansion if open
            if (isCurrentlyExpanded) {
                setExpandedItemForOptions(null);
            }
            return;
        }

        // Item not selected - check if it has options (or expand to discover)
        // If we've already fetched options for this item, use that knowledge
        // Otherwise, expand to trigger the fetch and let the user see options if they exist
        if (hasKnownOptions) {
            // Item has options - check if we need to clear other items first
            if (course.max_selections && course.max_selections === 1) {
                // Single selection course - clear all other selections and intermediate states
                setSelectedItems(new Set());
                setItemOptionsSelections({});
                setItemOptionsValid({});
            }

            // Toggle expansion visibility
            if (isCurrentlyExpanded) {
                setExpandedItemForOptions(null);
            } else {
                // Close any other expanded options and open this one
                setExpandedItemForOptions(courseItem.item.id);
            }
            return;
        }

        // No options - select immediately if constraints allow
        // Close any expanded options first
        setExpandedItemForOptions(null);

        // Count total items (selected + intermediate)
        const totalActiveItems = selectedItems.size + Object.keys(itemOptionsSelections).filter(
            key => !selectedItems.has(course.menu_course_items?.find(item => item.item.id === key)?.id || '')
        ).length;

        if (course.max_selections && totalActiveItems >= course.max_selections) {
            // Handle fixed selection counts (replace current selection)
            if (course.min_selections && course.max_selections &&
                course.min_selections === course.max_selections) {
                const newSelected = new Set([courseItemId]);
                setSelectedItems(newSelected);
                // Clear options for previously selected items and intermediate items
                setItemOptionsSelections({});
                setItemOptionsValid({});
            }
            return; // Cannot select more
        }

        // Select item immediately
        const newSelected = new Set(selectedItems);
        newSelected.add(courseItemId);
        setSelectedItems(newSelected);
    };

    // Handle option selection completion
    const handleOptionsComplete = (itemId: string, selections: OptionGroupSelections, isValid: boolean, priceAdjustment: number): void => {
        // Find the course item that corresponds to this menu item
        const courseItem = course.menu_course_items?.find(item => item.item.id === itemId);
        if (!courseItem) return;

        // Update options state
        setItemOptionsSelections(prev => ({
            ...prev,
            [itemId]: selections
        }));

        setItemOptionsValid(prev => ({
            ...prev,
            [itemId]: isValid
        }));

        setItemOptionsPriceAdjustments(prev => ({
            ...prev,
            [itemId]: priceAdjustment
        }));

        // Auto-select/deselect the item based on validation state
        const isCurrentlySelected = selectedItems.has(courseItem.id);

        if (isValid && !isCurrentlySelected) {
            // Options are valid and item not selected - select it
            // For single selection courses, clear everything else
            if (course.max_selections === 1) {
                const newSelected = new Set([courseItem.id]);
                setSelectedItems(newSelected);
                // Clear options for other items but keep current ones
                setItemOptionsSelections({ [itemId]: selections });
                setItemOptionsValid({ [itemId]: isValid });
            }
            // Check if we can select more items (for multi-selection courses)
            else if (course.max_selections && selectedItems.size >= course.max_selections) {
                // For fixed selection counts, replace current selection
                if (course.min_selections && course.max_selections &&
                    course.min_selections === course.max_selections) {
                    const newSelected = new Set([courseItem.id]);
                    setSelectedItems(newSelected);
                    // Clear options for previously selected items but keep current ones
                    setItemOptionsSelections({ [itemId]: selections });
                    setItemOptionsValid({ [itemId]: isValid });
                }
            } else {
                // Add to selection
                const newSelected = new Set(selectedItems);
                newSelected.add(courseItem.id);
                setSelectedItems(newSelected);
            }
        } else if (!isValid && isCurrentlySelected) {
            // Options became invalid and item is selected - deselect it (back to intermediate)
            const newSelected = new Set(selectedItems);
            newSelected.delete(courseItem.id);
            setSelectedItems(newSelected);
        }

        // NOTE: We don't close the expansion here - let the user close it manually
        // This prevents the glitch where it opens and immediately closes
    };

    // Check if item is selectable
    const canToggleItem = (): boolean => {
        // Only disable if it's a required course with exactly one item (no choice)
        if (course.is_required && course.menu_course_items?.length === 1) {
            return false; // No choice available
        }
        // All other items are selectable - the logic handles constraints in handleItemToggle
        return true;
    };

    // Image modal handlers
    const openImageModal = (courseItem: MenuCourseItem) => {
        setSelectedImageItem(courseItem);
        document.body.style.overflow = "hidden";
    };

    const closeImageModal = () => {
        setSelectedImageItem(null);
        document.body.style.overflow = "";
    };

    // Image modal content
    const modalContent = selectedImageItem && (
        <div
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
            onClick={closeImageModal}
        >
            <div className="relative max-w-4xl max-h-full w-full h-full flex items-center justify-center">
                <div
                    className="relative max-w-full max-h-full bg-white rounded-xl overflow-hidden shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                >
                    <Image
                        src={selectedImageItem.item.image_url || "/placeholder.svg"}
                        alt={selectedImageItem.item.name}
                        width={1200}
                        height={800}
                        className="max-w-full max-h-[80vh] w-auto h-auto object-contain"
                    />
                </div>
            </div>
        </div>
    );

    return (
        <div className="">
            <h2 className="text-2xl font-semibold mb-4 text-gray-900">
                {course.name}
            </h2>

            {course.description && (
                <p className="mb-4 text-gray-600">
                    {course.description}
                </p>
            )}

            <div className="mt-2">
                <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-600">
                        {course.menu_course_items && course.menu_course_items.length > 0
                            ? course.menu_course_items.length === 1
                                ? t("oneOption")
                                : t("multipleOptions", { count: course.menu_course_items.length })
                            : t("optionsAvailable")}
                    </span>
                    <div className="flex items-center gap-2">
                        {getSelectionMessage() && (
                            <span className="text-gray-700 font-medium px-2 py-1 rounded-full text-xs">
                                {getSelectionMessage()}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {/* Course Items */}
            {course.menu_course_items && course.menu_course_items.length > 0 ? (
                <div className="mt-4">
                    <div className="space-y-4">
                        {course.menu_course_items.map((courseItem) => {
                            const isSelected = selectedItems.has(courseItem.id);
                            const canToggle = canToggleItem();

                            // Check if item has partial/intermediate selection
                            const hasOptionsData = itemOptionsSelections[courseItem.item.id] &&
                                                   Object.keys(itemOptionsSelections[courseItem.item.id]).length > 0;
                            const isValidOptions = itemOptionsValid[courseItem.item.id];
                            const isIntermediate = hasOptionsData && !isValidOptions && !isSelected;

                            return (
                                <CourseItem
                                    key={courseItem.id}
                                    courseItem={courseItem}
                                    isSelected={isSelected}
                                    isIntermediate={isIntermediate}
                                    canToggle={canToggle}
                                    expandedItemForOptions={expandedItemForOptions}
                                    restaurantSlug={restaurantSlug}
                                    itemOptionsSelections={itemOptionsSelections}
                                    onToggle={handleItemToggle}
                                    onImageClick={openImageModal}
                                    onOptionsComplete={handleOptionsComplete}
                                    onCloseOptions={() => setExpandedItemForOptions(null)}
                                />
                            );
                        })}
                    </div>
                </div>
            ) : (
                <div className="text-gray-500">
                    {t("noOptionsAvailable")}
                </div>
            )}

            {/* Image Modal Portal */}
            {mounted && modalContent && createPortal(modalContent, document.body)}

            <style jsx>{`
                /* Text truncation utilities */
                .line-clamp-2 {
                    display: -webkit-box;
                    -webkit-line-clamp: 2;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                }

                /* Smooth transitions */
                .transition-all {
                    transition-property: all;
                    transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
                }

                /* Touch optimizations */
                @media (hover: none) {
                    .group:active {
                        transform: scale(0.99);
                    }

                    .active\\:scale-95:active {
                        transform: scale(0.95);
                    }
                }

                /* Enhanced hover effects for desktop */
                @media (hover: hover) {
                    .hover\\:scale-105:hover {
                        transform: scale(1.05);
                    }

                    .hover\\:bg-black\\/30:hover {
                        background-color: rgba(0, 0, 0, 0.3);
                    }
                }

                /* Image container responsiveness */
                @media (max-width: 768px) {
                    .max-h-\\[80vh\\] {
                        max-height: 70vh;
                    }
                }

                /* Prevent text selection in modal overlay */
                .fixed * {
                    -webkit-user-select: none;
                    -moz-user-select: none;
                    -ms-user-select: none;
                    user-select: none;
                }

                /* Allow text selection in text content */
                .fixed h3,
                .fixed p {
                    -webkit-user-select: text;
                    -moz-user-select: text;
                    -ms-user-select: text;
                    user-select: text;
                }
            `}</style>
        </div>
    );
}