"use client";

import { memo, useState, useEffect, useRef } from "react";
import { useTranslations, useLocale } from "next-intl";
import Image from "next/image";
import { Plus } from "lucide-react";
import { ItemDetailModal } from "./item-detail-modal";
import { AllergenIcon } from "@/components/ui/allergen-icon";
import { useCartStore } from "@/lib/store/cart-store";
import { useSession } from "@/lib/hooks/use-session";
import { usePublicItemOptionsConvex } from "@/lib/hooks/use-public-menu";
import type { Id } from "@/convex/_generated/dataModel";
import { formatCurrency } from "@/lib/utils/currency";

// Types that support both Convex Id types and string ids (for compatibility)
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

// Helper to get ID (supports both _id and id, handles Convex Id types)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getId = (obj: { _id?: any; id?: any } | null | undefined): string =>
    String(obj?._id || obj?.id || '');


interface Subcategory {
    _id?: Id<"categories"> | string;
    id?: Id<"categories"> | string;
    name: string;
    description: string | undefined;
    sort_order: number;
    items: MenuItem[];
}

interface Category {
    _id?: Id<"categories"> | string;
    id?: Id<"categories"> | string;
    name: string;
    description: string | undefined;
    is_active: boolean;
    sort_order: number;
    restaurant_id?: Id<"restaurants"> | string;
    items: MenuItem[];
    subcategories?: Subcategory[];
}

interface MenuItemsProps {
    categories: Category[];
    restaurantSlug: string;
    canOrder?: boolean;
}

const MenuItemsComponent = ({ categories, restaurantSlug, canOrder: canOrderProp }: MenuItemsProps) => {
    const t = useTranslations("publicCommon");
    const allergenT = useTranslations("allergens");
    const currentLocale = useLocale();

    // Modal state
    const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [openedFromQuickAdd, setOpenedFromQuickAdd] = useState(false);

    // Cart functionality
    const { addItem } = useCartStore();
    const { canOrder: sessionCanOrder } = useSession(restaurantSlug);

    // Use prop if provided (combines restaurant.can_order + session), fallback to session only
    const canOrder = canOrderProp !== undefined ? canOrderProp : sessionCanOrder;
    
    // Track which items are being added (for animation)
    const [addingItems, setAddingItems] = useState<Set<string>>(new Set());
    const [addedItems, setAddedItems] = useState<Set<string>>(new Set());

    // Handle item click to open modal (for details)
    const handleItemClick = (item: MenuItem, categoryName: string, e: React.MouseEvent) => {
        // Prevent opening modal if clicking the add button
        if ((e.target as HTMLElement).closest('button')) {
            return;
        }

        // Track menu item view for analytics

        setSelectedItem(item);
        setIsModalVisible(true);
        setOpenedFromQuickAdd(false);
    };

    // Handle modal close
    const handleModalClose = () => {
        setIsModalVisible(false);
        setSelectedItem(null);
        setOpenedFromQuickAdd(false);
    };

    // Fetch options for the item being clicked to check for required options
    const [checkingItemId, setCheckingItemId] = useState<string | null>(null);
    type ItemOptionGroupType = {
        id: string;
        min_selections: number;
        max_selections?: number | null;
        [key: string]: unknown;
    };
    const itemOptionsRef = useRef<ItemOptionGroupType[] | null | undefined>(null);

    // Use Convex hook for fetching item options
    const { optionGroups: itemOptions } = usePublicItemOptionsConvex(
        restaurantSlug,
        checkingItemId || undefined,
        currentLocale
    );

    // Update ref whenever itemOptions changes
    useEffect(() => {
        itemOptionsRef.current = itemOptions;
    }, [itemOptions]);

    // Note: Prefetching is not needed with Convex as it handles reactivity automatically
    // Convex queries are cached and will be fetched when needed

    // Quick add to cart (without options) - or open modal if has required options
    const handleQuickAdd = async (item: MenuItem, categoryName: string, e: React.MouseEvent) => {
        e.stopPropagation();

        // Prevent clicking if already adding or in success animation
        const itemId = getId(item);
        if (!canOrder || addingItems.has(itemId) || addedItems.has(itemId)) return;

        // Set the item ID to trigger the query
        setCheckingItemId(itemId);

        // Wait for the query to fetch data using the ref
        let attempts = 0;
        const maxAttempts = 30; // 3 seconds max

        while (attempts < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 100));

            // Check if we have data via ref (which gets updated by useEffect)
            if (itemOptionsRef.current !== null && itemOptionsRef.current !== undefined) {
                break;
            }
            attempts++;
        }

        // Use the ref to get the latest data
        const currentOptions = itemOptionsRef.current;

        // Check if item has option groups with required selections
        const hasRequiredOptions = currentOptions && currentOptions.length > 0 &&
            currentOptions.some((group: ItemOptionGroupType) => group.min_selections > 0);

        if (hasRequiredOptions) {
            // Open modal to configure required options
            setSelectedItem(item);
            setIsModalVisible(true);
            setOpenedFromQuickAdd(true);
            return;
        }

        // No required options - proceed with quick add
        setAddingItems(prev => new Set(prev).add(itemId));

        // Track add to cart event

        // Add to cart with no options
        addItem({
            type: 'item',
            menuItemId: itemId,
            name: item.name,
            price: item.price,
            image_url: item.image_url,
            quantity: 1,
            options: [],
            restaurantSlug,
        });

        // Show success state briefly
        await new Promise(resolve => setTimeout(resolve, 150));

        setAddingItems(prev => {
            const next = new Set(prev);
            next.delete(itemId);
            return next;
        });

        setAddedItems(prev => new Set(prev).add(itemId));

        // Clear success state after animation completes (1000ms)
        setTimeout(() => {
            setAddedItems(prev => {
                const next = new Set(prev);
                next.delete(itemId);
                return next;
            });
        }, 1000);
    };

    if (!categories || categories.length === 0) {
        return (
            <div className="px-6 py-8">
                <div
                    className="text-center"
                    style={{ color: "rgb(var(--restaurant-text-muted))" }}
                >
                    <p>{t('noCategoriesAvailable')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="restaurant-theme">
            {categories.map((category, index) => {
                const categoryId = getId(category);
                return (
                <section
                    key={categoryId}
                    id={`category-${categoryId}`}
                    className={
                        index === categories.length - 1 ? "mb-24" : "mb-8"
                    }
                    aria-labelledby={`category-title-${categoryId}`}
                >
                    {/* Category Title */}
                    <div className="px-6 py-4">
                        <h2
                            id={`category-title-${categoryId}`}
                            className="text-xl font-bold mb-1"
                            style={{
                                color: "rgb(var(--restaurant-text-primary))",
                            }}
                        >
                            {category.name}
                        </h2>
                        <p
                            className="text-sm"
                            style={{
                                color: "rgb(var(--restaurant-text-secondary))",
                            }}
                        >
                            {category.description}
                        </p>
                    </div>

                    {/* Category Items - Grid Layout */}
                    <div className="px-4 py-4">
                        {(!category.items || category.items.length === 0) && (!category.subcategories || category.subcategories.length === 0) ? (
                            <div
                                className="text-center py-8"
                                style={{
                                    color: "rgb(var(--restaurant-text-muted))",
                                }}
                            >
                                <p>
                                    {t('noItemsInCategory')}
                                </p>
                            </div>
                        ) : (
                            <>
                            {/* Direct items (not in subcategories) */}
                            {category.items && category.items.length > 0 && (
                            <div className="grid grid-cols-2 gap-4">
                                {category.items.map((item, itemIndex) => {
                                    const itemId = getId(item);
                                    const isAdding = addingItems.has(itemId);
                                    const isAdded = addedItems.has(itemId);

                                    return (
                                    <div
                                        key={itemId}
                                        className="relative bg-white rounded-[32px] p-2 shadow-sm border border-gray-100 group cursor-pointer hover:shadow-md transition-shadow duration-200"
                                        onClick={(e) => handleItemClick(item, category.name, e)}
                                    >
                                        {/* Image - Rounded with margins from card edges */}
                                        {item.image_url && item.image_url.startsWith("http") ? (
                                            <div className="relative w-full aspect-square overflow-hidden bg-gray-100 rounded-[24px] mb-3">
                                                <Image
                                                    src={item.image_url}
                                                    alt={item.name}
                                                    fill
                                                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                                                    sizes="(max-width: 768px) 50vw, 33vw"
                                                    quality={75}
                                                    priority={index === 0 && itemIndex < 4}
                                                    placeholder="blur"
                                                    blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAhEAACAQMDBQAAAAAAAAAAAAABAgMABAUGIWGRkrHB0f/EABUBAQEAAAAAAAAAAAAAAAAAAAMF/8QAGhEAAgIDAAAAAAAAAAAAAAAAAAECEgMRkf/aAAwDAQACEQMRAD8AltJagyeH0AthI5xdrLcNM91BF5pX2HaH9bcfaSXWGaRmknyJckliyjqTzSlT54b6bk+h0R+Wj7+AA4weeU1j32GNW/c9p0g1aOzPSG4SgFJYl/Jql2ARg8Ag="
                                                    onError={(e) => {
                                                        e.currentTarget.style.display = "none";
                                                    }}
                                                />
                                                {!item.is_available && (
                                                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                                                        <span className="text-white text-xs font-semibold px-3 py-1.5 bg-black/40 rounded-full backdrop-blur-sm">
                                                            {t('unavailable')}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="relative w-full aspect-square bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center rounded-[24px] mb-3">
                                                <svg
                                                    className="w-12 h-12 text-gray-300"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    viewBox="0 0 24 24"
                                                >
                                                    <path
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                        strokeWidth={1.5}
                                                        d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                                                    />
                                                </svg>
                                            </div>
                                        )}

                                        {/* Info Below Image */}
                                        <div className="px-2 pb-2">
                                            {/* Item Name */}
                                            <h3
                                                className="font-semibold text-sm leading-snug line-clamp-1 mb-1"
                                                style={{
                                                    color: "rgb(var(--restaurant-text-primary))",
                                                }}
                                            >
                                                {item.name}
                                            </h3>

                                            {/* Allergen Icons - Show max 4 */}
                                            <div className="mb-3 min-h-[16px]">
                                                {item.allergens && item.allergens.length > 0 && (() => {
                                                    const allergensToShow = item.allergens.slice(0, 4);

                                                    return (
                                                        <div className="flex items-center gap-1 -ml-1">
                                                            {allergensToShow.map((allergen) => (
                                                                <AllergenIcon
                                                                    key={allergen}
                                                                    allergen={allergen}
                                                                    size={16}
                                                                    variant="outline"
                                                                    title={allergenT(`items.${allergen}.name`)}
                                                                />
                                                            ))}
                                                            {item.allergens.length > 4 && (
                                                                <span className="text-[9px] text-gray-500 ml-0.5">
                                                                    +{item.allergens.length - 4}
                                                                </span>
                                                            )}
                                                        </div>
                                                    );
                                                })()}
                                            </div>

                                            {/* Price */}
                                            <div className="flex items-baseline gap-1">
                                                <span
                                                    className="text-lg font-bold"
                                                    style={{
                                                        color: "rgb(var(--restaurant-text-primary))",
                                                    }}
                                                >
                                                    {formatCurrency(item.price)}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Add to Cart Button */}
                                        {canOrder && (
                                            <>
                                                <button
                                                    onClick={(e) => handleQuickAdd(item, category.name, e)}
                                                    disabled={!item.is_available || isAdding}
                                                    aria-label={isAdded ? t('addedToCart') : t('addToCart')}
                                                    title={isAdded ? t('addedToCart') : t('addToCart')}
                                                    className={`
                                                        absolute bottom-3 right-3 z-10
                                                        w-9 h-9 rounded-full flex items-center justify-center
                                                        transition-all duration-200 shadow-md
                                                        ${isAdded
                                                            ? 'bg-green-500 text-white scale-110'
                                                            : !item.is_available
                                                                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                                                : 'bg-gray-900 text-white hover:scale-105 active:scale-95'
                                                        }
                                                    `}
                                                >
                                                    {isAdded ? (
                                                        <svg
                                                            className="checkmark-icon"
                                                            xmlns="http://www.w3.org/2000/svg"
                                                            viewBox="0 0 52 52"
                                                            width="24"
                                                            height="24"
                                                        >
                                                            <path
                                                                className="checkmark-path"
                                                                fill="none"
                                                                stroke="white"
                                                                strokeWidth="4"
                                                                strokeLinecap="round"
                                                                strokeLinejoin="round"
                                                                d="M14.1 27.2l7.1 7.2 16.7-16.8"
                                                                style={{
                                                                    strokeDasharray: 48,
                                                                    strokeDashoffset: 48,
                                                                    animation: 'checkmark-draw 0.3s cubic-bezier(0.65, 0, 0.45, 1) forwards'
                                                                }}
                                                            />
                                                        </svg>
                                                    ) : (
                                                        <Plus className="w-4.5 h-4.5" strokeWidth={2.5} />
                                                    )}
                                                </button>
                                                <style jsx>{`
                                                    @keyframes checkmark-draw {
                                                        to {
                                                            stroke-dashoffset: 0;
                                                        }
                                                    }
                                                `}</style>
                                            </>
                                        )}
                                    </div>
                                    );
                                })}
                            </div>
                            )}

                            {/* Subcategory sections */}
                            {category.subcategories && category.subcategories.length > 0 && (
                                category.subcategories.map((subcategory) => {
                                    const subId = getId(subcategory);
                                    return (
                                        <div key={subId} className="mt-6">
                                            {/* Subcategory Header */}
                                            <div className="px-2 pb-3">
                                                <h3
                                                    className="text-base font-semibold"
                                                    style={{
                                                        color: "rgb(var(--restaurant-text-primary))",
                                                    }}
                                                >
                                                    {subcategory.name}
                                                </h3>
                                                {subcategory.description && (
                                                    <p
                                                        className="text-xs mt-0.5"
                                                        style={{
                                                            color: "rgb(var(--restaurant-text-secondary))",
                                                        }}
                                                    >
                                                        {subcategory.description}
                                                    </p>
                                                )}
                                            </div>
                                            {/* Subcategory Items */}
                                            <div className="grid grid-cols-2 gap-4">
                                                {subcategory.items.map((item, itemIndex) => {
                                                    const itemId = getId(item);
                                                    const isAdding = addingItems.has(itemId);
                                                    const isAdded = addedItems.has(itemId);

                                                    return (
                                                    <div
                                                        key={itemId}
                                                        className="relative bg-white rounded-[32px] p-2 shadow-sm border border-gray-100 group cursor-pointer hover:shadow-md transition-shadow duration-200"
                                                        onClick={(e) => handleItemClick(item, subcategory.name, e)}
                                                    >
                                                        {/* Image */}
                                                        {item.image_url && item.image_url.startsWith("http") ? (
                                                            <div className="relative w-full aspect-square overflow-hidden bg-gray-100 rounded-[24px] mb-3">
                                                                <Image
                                                                    src={item.image_url}
                                                                    alt={item.name}
                                                                    fill
                                                                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                                                                    sizes="(max-width: 768px) 50vw, 33vw"
                                                                    quality={75}
                                                                    priority={itemIndex < 4}
                                                                    placeholder="blur"
                                                                    blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAhEAACAQMDBQAAAAAAAAAAAAABAgMABAUGIWGRkrHB0f/EABUBAQEAAAAAAAAAAAAAAAAAAAMF/8QAGhEAAgIDAAAAAAAAAAAAAAAAAAECEgMRkf/aAAwDAQACEQMRAD8AltJagyeH0AthI5xdrLcNM91BF5pX2HaH9bcfaSXWGaRmknyJckliyjqTzSlT54b6bk+h0R+Wj7+AA4weeU1j32GNW/c9p0g1aOzPSG4SgFJYl/Jql2ARg8Ag="
                                                                    onError={(e) => {
                                                                        e.currentTarget.style.display = "none";
                                                                    }}
                                                                />
                                                                {!item.is_available && (
                                                                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                                                                        <span className="text-white text-xs font-semibold px-3 py-1.5 bg-black/40 rounded-full backdrop-blur-sm">
                                                                            {t('unavailable')}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div className="relative w-full aspect-square bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center rounded-[24px] mb-3">
                                                                <svg className="w-12 h-12 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                                </svg>
                                                            </div>
                                                        )}

                                                        {/* Info */}
                                                        <div className="px-2 pb-2">
                                                            <h3 className="font-semibold text-sm leading-snug line-clamp-1 mb-1" style={{ color: "rgb(var(--restaurant-text-primary))" }}>
                                                                {item.name}
                                                            </h3>
                                                            <div className="mb-3 min-h-[16px]">
                                                                {item.allergens && item.allergens.length > 0 && (() => {
                                                                    const allergensToShow = item.allergens.slice(0, 4);
                                                                    return (
                                                                        <div className="flex items-center gap-1 -ml-1">
                                                                            {allergensToShow.map((allergen) => (
                                                                                <AllergenIcon key={allergen} allergen={allergen} size={16} variant="outline" title={allergenT(`items.${allergen}.name`)} />
                                                                            ))}
                                                                            {item.allergens.length > 4 && (
                                                                                <span className="text-[9px] text-gray-500 ml-0.5">+{item.allergens.length - 4}</span>
                                                                            )}
                                                                        </div>
                                                                    );
                                                                })()}
                                                            </div>
                                                            <div className="flex items-baseline gap-1">
                                                                <span className="text-lg font-bold" style={{ color: "rgb(var(--restaurant-text-primary))" }}>
                                                                    {formatCurrency(item.price)}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {/* Add to Cart Button */}
                                                        {canOrder && (
                                                            <>
                                                                <button
                                                                    onClick={(e) => handleQuickAdd(item, subcategory.name, e)}
                                                                    disabled={!item.is_available || isAdding}
                                                                    aria-label={isAdded ? t('addedToCart') : t('addToCart')}
                                                                    title={isAdded ? t('addedToCart') : t('addToCart')}
                                                                    className={`
                                                                        absolute bottom-3 right-3 z-10
                                                                        w-9 h-9 rounded-full flex items-center justify-center
                                                                        transition-all duration-200 shadow-md
                                                                        ${isAdded
                                                                            ? 'bg-green-500 text-white scale-110'
                                                                            : !item.is_available
                                                                                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                                                                : 'bg-gray-900 text-white hover:scale-105 active:scale-95'
                                                                        }
                                                                    `}
                                                                >
                                                                    {isAdded ? (
                                                                        <svg className="checkmark-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52" width="24" height="24">
                                                                            <path className="checkmark-path" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" d="M14.1 27.2l7.1 7.2 16.7-16.8" style={{ strokeDasharray: 48, strokeDashoffset: 48, animation: 'checkmark-draw 0.3s cubic-bezier(0.65, 0, 0.45, 1) forwards' }} />
                                                                        </svg>
                                                                    ) : (
                                                                        <Plus className="w-4.5 h-4.5" strokeWidth={2.5} />
                                                                    )}
                                                                </button>
                                                                <style jsx>{`
                                                                    @keyframes checkmark-draw {
                                                                        to { stroke-dashoffset: 0; }
                                                                    }
                                                                `}</style>
                                                            </>
                                                        )}
                                                    </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                            </>
                        )}
                    </div>
                </section>
            )})}

            {/* Item Detail Modal */}
            <ItemDetailModal
                isVisible={isModalVisible}
                selectedItem={selectedItem}
                restaurantSlug={restaurantSlug}
                onClose={handleModalClose}
                openedFromQuickAdd={openedFromQuickAdd}
                canOrder={canOrder}
            />
        </div>
    );
};

export const MenuItems = memo(MenuItemsComponent);
