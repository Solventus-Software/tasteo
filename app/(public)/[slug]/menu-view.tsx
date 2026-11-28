"use client";

import { msg } from '@/lib/i18n/msg';
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useLocale } from 'next-intl';
import { RestaurantHeader } from "@/components/restaurant/restaurant-header";
import { PopularItems } from "@/components/restaurant/popular-items";
import { CategoryTabs } from "@/components/restaurant/category-tabs";
import { MenuItems } from "@/components/restaurant/menu-items";
import { MenuContent } from "@/components/restaurant/menu-content";
import { CompactMenuHeader } from "@/components/restaurant/compact-menu-header";
import { TasteoLoadingScreen } from "@/components/restaurant/tasteo-loading-screen";
import { TasteoLogo } from "@/components/ui/tasteo-logo";
import { FloatingCart } from "@/components/restaurant/floating-cart";
import { SessionCodeBanner } from "@/components/restaurant/session-code-banner";
import {
    usePublicRestaurantConvex,
    usePublicMenuConvex,
    usePublicStructuredMenusConvex,
} from "@/lib/hooks/use-public-menu";
import { useSession } from "@/lib/hooks/use-session";
import { DIETARY_FILTER_IDS } from "@/lib/data/dietary-filters-i18n";
import { ALLERGEN_IDS } from "@/lib/data/allergens-i18n";

interface PublicMenuViewProps {
    restaurantSlug: string;
}

export function PublicMenuView({ restaurantSlug }: PublicMenuViewProps) {
    const [activeFilters, setActiveFilters] = useState<string[]>([]);
    
    // Separate filters into allergens and dietary preferences
    const activeAllergenFilters = useMemo(() => {
        return activeFilters.filter((filterId): filterId is typeof ALLERGEN_IDS[number] => 
            (ALLERGEN_IDS as readonly string[]).includes(filterId)
        );
    }, [activeFilters]);
    
    const activeDietaryFilters = useMemo(() => {
        return activeFilters.filter((filterId): filterId is string => 
            DIETARY_FILTER_IDS.includes(filterId as typeof DIETARY_FILTER_IDS[number])
        );
    }, [activeFilters]);
    const [scrollY, setScrollY] = useState(0);
    const [activeTab, setActiveTab] = useState<string>("popular");
    const [showLoadingScreen, setShowLoadingScreen] = useState(true);
    const [isDataLoaded, setIsDataLoaded] = useState(false);
    const [searchQuery, setSearchQuery] = useState<string>("");

    // Use existing i18n system for language
    const browserLocale = useLocale();

    // Use existing session system for ordering
    const { canOrder: sessionCanOrder } = useSession(restaurantSlug);

    // First, fetch restaurant data with browser locale to get supported languages using Convex
    const {
        restaurant,
        isLoading: restaurantLoading,
        error: restaurantError,
    } = usePublicRestaurantConvex(restaurantSlug, browserLocale);

    // Compute effective locale based on restaurant's supported languages
    const effectiveLocale = useMemo(() => {
        if (!restaurant || !restaurant.supported_languages) {
            return browserLocale; // Default to browser locale if no restaurant data
        }

        const isSupported = restaurant.supported_languages.includes(browserLocale);

        if (isSupported) {
            return browserLocale;
        } else {
            // Fall back to first supported language (usually 'es')
            return restaurant.supported_languages[0] || 'es';
        }
    }, [restaurant, browserLocale]);

    // Combined canOrder check: restaurant must allow ordering AND session must be valid
    const canOrder = useMemo(() => {
        return Boolean(restaurant?.can_order && sessionCanOrder);
    }, [restaurant?.can_order, sessionCanOrder]);

    // Fetch menu data using Convex with effective locale
    const {
        categories,
        isLoading: menuLoading,
        error: menuError,
    } = usePublicMenuConvex(restaurant ? restaurantSlug : undefined, effectiveLocale);

    // Track when data is fully loaded - no artificial delays
    useEffect(() => {
        if (restaurant && categories && !restaurantLoading && !menuLoading) {
            setIsDataLoaded(true);
        }
    }, [restaurant, categories, restaurantLoading, menuLoading]);


    // Handle loading screen completion
    const handleLoadingComplete = () => {
        setShowLoadingScreen(false);
    };

    // Hide loading screen immediately when data is ready
    useEffect(() => {
        if (isDataLoaded) {
            setShowLoadingScreen(false);
        }
    }, [isDataLoaded]);

    // Fetch structured menus using Convex with effective locale
    const {
        menus: structuredMenus,
        isLoading: structuredMenusLoading,
    } = usePublicStructuredMenusConvex(restaurant ? restaurantSlug : undefined, effectiveLocale);
    const structuredMenusError = null; // Convex throws errors via error boundary

    const [activeCategoryTab, setActiveCategoryTab] = useState<string>("");
    const isManualScrollRef = useRef(false);

    // Calculate if there are popular items (considering filters)
    const hasPopularItems = useMemo(() => {
        if (!categories) return false;

        // Check if any popular items pass the current filters
        for (const category of categories) {
            if (!category.items) continue;

            for (const item of category.items) {
                if (!item.is_popular) continue;

                // Apply allergen filters
                if (activeAllergenFilters.length > 0) {
                    const itemAllergens = item.allergens || [];
                    const hasSelectedAllergen = activeAllergenFilters.some(filterId =>
                        itemAllergens.includes(filterId)
                    );
                    if (hasSelectedAllergen) continue; // Skip this item
                }

                // Apply dietary filters
                if (activeDietaryFilters.length > 0) {
                    const itemDietaryRestrictions = item.dietary_restrictions as string[] | null | undefined;
                    if (!itemDietaryRestrictions || !Array.isArray(itemDietaryRestrictions) || itemDietaryRestrictions.length === 0) {
                        continue; // Skip items without dietary restrictions
                    }
                    const hasSelectedDietaryRestriction = activeDietaryFilters.some(filterId =>
                        itemDietaryRestrictions.includes(filterId)
                    );
                    if (!hasSelectedDietaryRestriction) continue; // Skip this item
                }

                // If we get here, this item passes all filters
                return true;
            }
        }

        return false;
    }, [categories, activeAllergenFilters, activeDietaryFilters]);

    // Set default active category when categories load
    useEffect(() => {
        if (categories && categories.length > 0 && !activeCategoryTab) {
            setActiveCategoryTab(categories[0].id);
        }
    }, [categories, activeCategoryTab]);

    // Smart tab switching: switch away from tabs that have no content
    useEffect(() => {
        const hasMenus = structuredMenus && structuredMenus.length > 0;

        // If popular tab is active but no popular items, switch to menus (if available)
        if (activeTab === "popular" && !hasPopularItems) {
            if (hasMenus) {
                setActiveTab("menus");
            }
        }

        // If menus tab is active but no menus, switch to popular (if available)
        if (activeTab === "menus" && !hasMenus) {
            if (hasPopularItems) {
                setActiveTab("popular");
            }
        }
    }, [activeTab, structuredMenus, hasPopularItems]);

    // Category detection is now consolidated with main scroll handler

    useEffect(() => {
        let rafId: number;
        let lastScrollY = 0;
        let ticking = false;

        // Cache element positions for category detection
        const elementPositions = categories
            ? categories
                  .map((category) => {
                      const element = document.getElementById(
                          `category-${category.id}`,
                      );
                      return {
                          id: category.id,
                          top: element ? element.offsetTop : 0,
                      };
                  })
                  .filter((item) => item.top > 0)
            : [];

        const handleScroll = () => {
            lastScrollY = window.scrollY;

            if (!ticking) {
                ticking = true;
                rafId = requestAnimationFrame(() => {
                    // Update scroll position every 10px for smooth parallax effects
                    if (Math.abs(lastScrollY - scrollY) > 10) {
                        setScrollY(lastScrollY);
                    }

                    // Category detection - immediate but throttled by RAF
                    if (
                        !isManualScrollRef.current &&
                        categories &&
                        categories.length > 0
                    ) {
                        const categoryTabsHeight = 80;
                        const scrollOffset = lastScrollY + categoryTabsHeight;

                        let newActiveCategory = "";
                        for (
                            let i = elementPositions.length - 1;
                            i >= 0;
                            i--
                        ) {
                            const item = elementPositions[i];
                            if (scrollOffset >= item.top) {
                                newActiveCategory = item.id;
                                break;
                            }
                        }

                        if (
                            newActiveCategory &&
                            newActiveCategory !== activeCategoryTab
                        ) {
                            setActiveCategoryTab(newActiveCategory);
                        }
                    }
                    
                    ticking = false;
                });
            }
        };

        window.addEventListener("scroll", handleScroll, { passive: true });
        return () => {
            window.removeEventListener("scroll", handleScroll);
            if (rafId) {
                cancelAnimationFrame(rafId);
            }
        };
    }, [scrollY, categories, activeCategoryTab]);

    const handleFilterToggle = (filterId: string) => {
        setActiveFilters((prev) =>
            prev.includes(filterId)
                ? prev.filter((id) => id !== filterId)
                : [...prev, filterId],
        );
    };

    const handleFiltersClear = () => {
        setActiveFilters([]);
    };

    // const handleItemClick = (itemId: string) => {
    //     console.log("Item clicked:", itemId);
    //     // TODO: Handle item click (open modal, navigate, etc.)
    // };

    const handleTabClick = (tabId: string) => {
        setActiveTab(tabId);
    };

    const handleCategoryTabClick = useCallback((categoryId: string) => {
        // Set manual scroll flag to prevent intersection observer interference
        isManualScrollRef.current = true;
        setActiveCategoryTab(categoryId);

        // Reset flag after scroll animation completes
        setTimeout(() => {
            isManualScrollRef.current = false;
        }, 1000);
    }, []);

    // Handle search
    const handleSearch = useCallback((query: string) => {
        setSearchQuery(query);
    }, []);

    // Filter categories and items based on search query and dietary filters
    const filteredCategories = useMemo(() => {
        if (!categories) return categories;

        let filtered = categories;

        // Apply search filter
        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase().trim();
            filtered = filtered
                .map((category) => {
                    const filteredItems = category.items?.filter((item) => {
                        // Search in item name
                        if (item.name.toLowerCase().includes(query)) return true;

                        // Search in item description
                        if (item.description?.toLowerCase().includes(query)) return true;

                        // Search in category name
                        if (category.name.toLowerCase().includes(query)) return true;

                        return false;
                    }) || [];

                    return {
                        ...category,
                        items: filteredItems
                    };
                })
                .filter((category) => category.items && category.items.length > 0);
        }

        // Apply allergen filters (exclude items WITH selected allergens)
        if (activeAllergenFilters.length > 0) {
            filtered = filtered
                .map((category) => {
                    const filteredItems = category.items?.filter((item) => {
                        // Check if item has any of the selected allergens
                        // If it does, exclude it (return false)
                        const itemAllergens = item.allergens || [];

                        // Return true only if item doesn't have ANY of the selected allergens
                        const hasSelectedAllergen = activeAllergenFilters.some(filterId =>
                            itemAllergens.includes(filterId)
                        );

                        return !hasSelectedAllergen; // Exclude items WITH selected allergens
                    }) || [];

                    return {
                        ...category,
                        items: filteredItems
                    };
                })
                .filter((category) => category.items && category.items.length > 0);
        }

        // Apply dietary preference filters (include items WITH selected dietary restrictions)
        if (activeDietaryFilters.length > 0) {
            filtered = filtered
                .map((category) => {
                    const filteredItems = category.items?.filter((item) => {
                        // Check if item has any of the selected dietary restrictions
                        // Handle both snake_case and camelCase field names, and null/undefined
                        const itemDietaryRestrictions = item.dietary_restrictions as string[] | null | undefined;

                        // If item has no dietary restrictions field or it's empty, exclude it
                        if (!itemDietaryRestrictions || !Array.isArray(itemDietaryRestrictions) || itemDietaryRestrictions.length === 0) {
                            return false;
                        }

                        // Return true only if item has AT LEAST ONE of the selected dietary restrictions
                        const hasSelectedDietaryRestriction = activeDietaryFilters.some(filterId =>
                            itemDietaryRestrictions.includes(filterId)
                        );

                        return hasSelectedDietaryRestriction; // Include items WITH selected dietary restrictions
                    }) || [];

                    return {
                        ...category,
                        items: filteredItems
                    };
                })
                .filter((category) => category.items && category.items.length > 0);
        }

        return filtered;
    }, [categories, searchQuery, activeAllergenFilters, activeDietaryFilters]);

    // Fixed: Single transform calculation with proper memoization
    const contentTransformData = useMemo(() => {
        // Much more aggressive throttling: updates only every 10px
        const heavyThrottledScrollY = Math.round(scrollY / 10) * 10;
        const clampedScrollY = Math.min(heavyThrottledScrollY, 1000);
        const transformValue = Math.max(
            -Math.round(clampedScrollY * 0.3),
            -105,
        );
        const transformString = `translate3d(0, ${200 + transformValue}px, 0)`;

        return { transformValue, transformString };
    }, [scrollY]);

    const { transformString: contentTransformString } = contentTransformData;

    // Handle loading with our custom loader - only show loader for initial states
    if (restaurantLoading || menuLoading || structuredMenusLoading) {
        return (
            <TasteoLoadingScreen
                isLoading={!isDataLoaded}
                onAnimationComplete={handleLoadingComplete}
            />
        );
    }

    if (restaurantError || !restaurant) {
        return (
            <div className="min-h-screen bg-restaurant-background flex items-center justify-center">
                <div className="text-restaurant-text">{msg("Restaurante no encontrado")}</div>
            </div>
        );
    }

    if (menuError || structuredMenusError) {
        return (
            <div className="min-h-screen bg-restaurant-background flex items-center justify-center">
                <div className="text-restaurant-text">
                    {menuError
                        ? "Error loading menu"
                        : "Error loading structured menus"}
                </div>
            </div>
        );
    }

    return (
        <>
            {/* Loading screen that crossfades directly to menu */}
            <div className="relative min-h-screen">
                {/* Tasteo Loading Screen */}
                <div
                    className={`fixed inset-0 z-50 transition-opacity duration-500 ease-out ${
                        showLoadingScreen
                            ? "opacity-100"
                            : "opacity-0 pointer-events-none"
                    }`}
                    style={{
                        background:
                            "linear-gradient(135deg, #FF944D 0%, #F74557 100%)",
                    }}
                >
                    <div className="flex items-center justify-center h-full">
                        <div className="animate-pulse-smooth">
                            <TasteoLogo className="w-20 h-20 text-white drop-shadow-2xl" />
                        </div>
                    </div>
                </div>

                {/* Main content - fades in as loading fades out */}
                <div
                    className={`min-h-screen bg-restaurant-background select-none transition-opacity duration-500 ease-out ${
                        showLoadingScreen ? "opacity-0" : "opacity-100"
                    }`}
                >
                    <RestaurantHeader
                        restaurantSlug={restaurantSlug}
                        restaurant={restaurant}
                        activeFilters={activeFilters}
                        onFilterToggle={handleFilterToggle}
                        onFiltersClear={handleFiltersClear}
                        scrollY={scrollY}
                    />

                    {/* Session Code Banner */}
                    <div className="px-4 py-2">
                        <SessionCodeBanner restaurantSlug={restaurantSlug} />
                    </div>

                    {/* Scrollable Content - iOS Safari Optimized */}
                    <main
                        className="relative z-20 bg-restaurant-background min-h-screen rounded-t-[2rem] shadow-restaurant-xl mt-[1rem] pb-12"
                        style={{
                            transform: contentTransformString,
                            willChange: "transform",
                            backfaceVisibility: "hidden",
                            WebkitBackfaceVisibility: "hidden",
                        }}
                    >
                        <div className="pt-3 pb-2 my-0">
                            {/* Compact Menu Header - Search, Filters, and Tabs in one row */}
                            <CompactMenuHeader
                                onSearch={handleSearch}
                                placeholder="Buscar platos, ingredientes..."
                                activeFilters={activeFilters}
                                onFilterToggle={handleFilterToggle}
                                onFiltersClear={handleFiltersClear}
                                activeTab={activeTab}
                                onTabClick={handleTabClick}
                                hasPopularItems={hasPopularItems}
                                hasMenus={structuredMenus && structuredMenus.length > 0}
                            />
                        </div>

                        {/* Tab Content - Fixed height container to prevent layout shifts - Only show if tabs are shown and no filters active */}
                        {(hasPopularItems || (structuredMenus && structuredMenus.length > 0)) && activeFilters.length === 0 && (
                            <div className="h-[160px] overflow-hidden relative">
                            {/* Popular Items Tab */}
                            <div className={`absolute inset-0 transition-opacity duration-200 ${
                                activeTab === "popular" ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
                            }`}>
                                {activeTab === "popular" && (
                                    <div className="h-full">
                                        <PopularItems restaurantSlug={restaurantSlug} canOrder={canOrder} />
                                    </div>
                                )}
                            </div>

                            {/* Structured Menus Tab */}
                            <div className={`absolute inset-0 transition-opacity duration-200 ${
                                activeTab === "menus" ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
                            }`}>
                                {activeTab === "menus" && (
                                    <div className="h-full">
                                        {structuredMenus &&
                                        structuredMenus.length > 0 ? (
                                            <MenuContent menus={structuredMenus} canOrder={canOrder} />
                                        ) : (
                                            <div className="px-6 py-8 h-full flex items-center justify-center">
                                                <div className="text-center text-restaurant-text-muted">
                                                    <p>
                                                        No hay menús estructurados
                                                        disponibles
                                                    </p>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/*{activeTab === "promociones" && (
                        <div className="px-6 py-8">
                            <div className="text-center text-restaurant-text-muted">
                                <p>{msg("Promociones próximamente...")}</p>
                            </div>
                        </div>
                    )}*/}
                            </div>
                        )}

                        {/* Show search/filter results or normal menu */}
                        {searchQuery || activeFilters.length > 0 ? (
                            <div className="px-4 py-4">
                                {/* Results Header */}
                                <div className="mb-4">
                                    <h2 className="text-lg font-semibold text-gray-900">
                                        {searchQuery ? 'Resultados de búsqueda' : 'Resultados de filtros'}
                                    </h2>
                                    <p className="text-sm text-gray-600">
                                        {filteredCategories?.reduce((acc, cat) => acc + (cat.items?.length || 0), 0) || 0} {" "}
                                        platos {
                                            searchQuery 
                                                ? 'encontrados'
                                                : activeAllergenFilters.length > 0 && activeDietaryFilters.length > 0
                                                    ? 'que cumplen los filtros'
                                                    : activeAllergenFilters.length > 0
                                                        ? 'sin alérgenos seleccionados'
                                                        : activeDietaryFilters.length > 0
                                                            ? 'que cumplen las preferencias dietéticas'
                                                            : 'encontrados'
                                        }
                                    </p>
                                </div>

                                {/* Filtered Results */}
                                {filteredCategories && filteredCategories.length > 0 ? (
                                    <MenuItems
                                        categories={filteredCategories.map((category) => ({
                                            ...category,
                                            description: category.description || "",
                                            sort_order: category.sort_order || 0,
                                            items: (category.items || []).map(
                                                (item) => ({
                                                    ...item,
                                                    description:
                                                        item.description || "",
                                                }),
                                            ),
                                        }))}
                                        restaurantSlug={restaurantSlug}
                                        canOrder={canOrder}
                                    />
                                ) : (
                                    <div className="text-center py-12">
                                        <svg
                                            className="w-16 h-16 text-gray-300 mx-auto mb-4"
                                            fill="none"
                                            stroke="currentColor"
                                            viewBox="0 0 24 24"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                strokeWidth={1.5}
                                                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                                            />
                                        </svg>
                                        <p className="text-gray-600 font-medium">
                                            No se encontraron resultados
                                        </p>
                                        <p className="text-sm text-gray-500 mt-1">
                                            {searchQuery 
                                                ? 'Intenta con otros términos de búsqueda'
                                                : activeAllergenFilters.length > 0 && activeDietaryFilters.length > 0
                                                    ? 'No hay platos disponibles que cumplan todos los filtros'
                                                    : activeAllergenFilters.length > 0
                                                        ? 'No hay platos disponibles sin estos alérgenos'
                                                        : activeDietaryFilters.length > 0
                                                            ? 'No hay platos disponibles con estas preferencias dietéticas'
                                                            : 'No se encontraron resultados'
                                            }
                                        </p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            categories && categories.length > 0 && (
                                <>
                                    <CategoryTabs
                                        categories={categories}
                                        activeTab={activeCategoryTab}
                                        onTabClick={handleCategoryTabClick}
                                    />

                                    <MenuItems
                                        categories={categories.map((category) => ({
                                            ...category,
                                            description: category.description || "",
                                            sort_order: category.sort_order || 0,
                                            items: (category.items || []).map(
                                                (item) => ({
                                                    ...item,
                                                    description:
                                                        item.description || "",
                                                }),
                                            ),
                                        }))}
                                        restaurantSlug={restaurantSlug}
                                        canOrder={canOrder}
                                    />
                                </>
                            )
                        )}

                        {/* Bottom spacing for scroll */}
                    </main>

                    {/* Floating Shopping Cart */}
                    <FloatingCart
                        restaurant={restaurant}
                    />
                </div>

                {/* CSS Animation for smooth pulse */}
                <style jsx>{`
                    @keyframes pulse-smooth {
                        0%,
                        100% {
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
        </>
    );
}
