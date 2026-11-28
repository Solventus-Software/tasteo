"use client";

import { useState, useMemo, memo } from "react";
import { useLocale, useTranslations } from 'next-intl';
import { Flame } from "lucide-react";
import { usePublicMenuConvex } from "@/lib/hooks/use-public-menu";
import { ItemDetailModal } from "./item-detail-modal";
import Image from "next/image";
import { formatCurrency } from "@/lib/utils/currency";

interface PopularItem {
    id: string;
    name: string;
    description: string;
    price: number;
    image_url: string;
    is_popular: boolean;
    is_available: boolean;
    preparation_time?: number;
    allergens?: string[];
}

interface PopularItemsProps {
    restaurantSlug: string;
    activeAllergenFilters?: string[];
    activeDietaryFilters?: string[];
    canOrder?: boolean;
}

const PopularItemsComponent = memo(function PopularItems({ restaurantSlug, canOrder }: PopularItemsProps) {
    // Modal state
    const [selectedItem, setSelectedItem] = useState<PopularItem | null>(null);
    const [isModalVisible, setIsModalVisible] = useState(false);

    // Use current locale for translations
    const t = useTranslations("publicCommon");
    const currentLocale = useLocale();

    // Fetch menu data (we already have this from parent component)
    const {
        categories,
        isLoading,
        error,
    } = usePublicMenuConvex(restaurantSlug, currentLocale);

    // Extract popular items from all categories
    const popularItems = useMemo(() => {
        if (!categories) return [];

        const items: PopularItem[] = [];
        categories.forEach((category) => {
            if (category.items) {
                category.items.forEach((item) => {
                    if (item.is_popular) {
                        items.push(item as PopularItem);
                    }
                });
            }
        });

        return items.slice(0, 10); // Limit to 10 items like the original API
    }, [categories]);

    // Handle item click
    const handleItemClick = (item: PopularItem) => {
        setSelectedItem(item);
        setIsModalVisible(true);
    };

    // Handle modal close
    const handleModalClose = () => {
        setIsModalVisible(false);
        setSelectedItem(null);
    };

    // Handle loading state
    if (isLoading) {
        return (
            <div className="h-full overflow-hidden">
                <div className="mb-0 mx-2">
                    <div className="overflow-x-auto pb-2 -mx-2 px-4 scrollbar-hide">
                        <div className="flex gap-4 w-max relative">
                            {[...Array(3)].map((_, index) => (
                                <div
                                    key={index}
                                    className="flex-shrink-0 w-[200px] h-32 rounded-3xl bg-restaurant-background-accent animate-pulse"
                                />
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Handle error or no items
    if (error || !popularItems || popularItems.length === 0) {
        return (
            <div className="h-full overflow-hidden flex items-center justify-center">
                <div className="text-center text-restaurant-text-muted">
                    {error
                        ? t("popularLoadError")
                        : t("noPopularItems")}
                </div>
            </div>
        );
    }

    return (
        <div className="h-full overflow-y-auto">
            <div className="mb-0 mx-2">
                {/* Modern Clipped Card Design with SVG Filter */}
                <div className="overflow-x-auto pb-2 -mx-2 px-4 scrollbar-hide">
                    <div className="flex gap-4 w-max relative py-2">
                        {popularItems.map((item) => (
                            <div
                                key={item.id}
                                className="modern-card relative flex-shrink-0 w-[200px] h-32 rounded-3xl overflow-hidden transition-all duration-300 transform active:scale-[0.98] cursor-pointer"
                                onClick={() => handleItemClick(item)}
                            >
                                {/* Background Layer */}
                                <div className="absolute inset-0">
                                    <div className="filter-parent overflow-hidden w-full h-full">
                                        {/* Full Background Image with Clip Path */}
                                        <div className="clipped-image w-full h-full">
                                            <Image
                                                width={200}
                                                height={128}
                                                src={item.image_url}
                                                alt={item.name}
                                                className="w-full h-full object-cover transition-transform duration-700"
                                                loading="lazy"
                                            />

                                            {/* Sophisticated gradient overlay */}
                                            <div className="absolute inset-0 bg-gradient-to-br from-black/10 via-black/20 to-black/70"></div>
                                        </div>
                                    </div>
                                </div>

                                {/* Content Overlay - Outside filtered container */}
                                <div className="absolute inset-0 z-10 h-full flex flex-col justify-between pointer-events-none">
                                    {/* Top Section: Popular Badge */}
                                    <div className="flex justify-end p-2">
                                        <div className="flex items-center gap-1 bg-white/95 backdrop-blur-sm rounded-full px-2.5 py-1 shadow-md">
                                            <Flame className="h-3.5 w-3.5 text-orange-500 fill-orange-500" />
                                            <span className="text-xs font-semibold text-gray-900">{t("popular")}</span>
                                        </div>
                                    </div>

                                    {/* Bottom Section: Content */}
                                    <div className="flex items-end justify-between px-4 py-1">
                                        {/* Text Content */}
                                        <div className="flex-1 mr-3">
                                            <h3 className="popular-item-text text-base line-clamp-1 leading-tight mb-[0.1rem]">
                                                {item.name}
                                            </h3>
                                            <span className="popular-item-price-text text-lg">
                                                {formatCurrency(item.price)}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {/* Shine Effect on Hover */}
                                <div className="shine-effect absolute inset-0 pointer-events-none z-20"></div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Item Detail Modal */}
            <ItemDetailModal
                isVisible={isModalVisible}
                selectedItem={selectedItem}
                restaurantSlug={restaurantSlug}
                onClose={handleModalClose}
                canOrder={canOrder}
            />
        </div>
    );
});

export { PopularItemsComponent as PopularItems };
