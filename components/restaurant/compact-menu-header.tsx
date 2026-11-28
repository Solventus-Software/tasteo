"use client";

import { msg } from "@/lib/i18n/msg"
import { useState, useCallback } from "react";
import { Search, SlidersHorizontal, X, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { useDietaryFilters } from "@/lib/data/dietary-filters-i18n";
import { useAllergens } from "@/lib/data/allergens-i18n";
import { AllergenIcon } from "@/components/ui/allergen-icon";
import { AllergenModal } from "@/components/ui/allergen-modal";

interface CompactMenuHeaderProps {
    onSearch: (query: string) => void;
    placeholder?: string;
    activeFilters?: string[];
    onFilterToggle?: (filterId: string) => void;
    onFiltersClear?: () => void;
    activeTab: string;
    onTabClick: (tabId: string) => void;
    hasPopularItems?: boolean;
    hasMenus?: boolean;
}

export function CompactMenuHeader({
    onSearch,
    placeholder,
    activeFilters = [],
    onFilterToggle,
    onFiltersClear,
    activeTab,
    onTabClick,
    hasPopularItems = true,
    hasMenus = true,
}: CompactMenuHeaderProps) {
    const t = useTranslations("filters");
    const [query, setQuery] = useState("");
    const [isSearchExpanded, setIsSearchExpanded] = useState(false);
    const [showFilters, setShowFilters] = useState(false);
    const [filterType, setFilterType] = useState<"dietary" | "allergens">("dietary");
    const [allergenPage, setAllergenPage] = useState(0);
    const [dietaryPage, setDietaryPage] = useState(0);
    const [allergenModalOpen, setAllergenModalOpen] = useState(false);

    const dietaryFilters = useDietaryFilters();
    const allergenFilters = useAllergens();

    // Pagination settings
    const DIETARY_ITEMS_PER_PAGE = 3; // Only 3 items (1 row) for dietary
    const ALLERGEN_ITEMS_PER_PAGE = 6; // 6 items (1 row) for allergens

    // Pagination for allergens
    const totalAllergenPages = Math.ceil(allergenFilters.length / ALLERGEN_ITEMS_PER_PAGE);
    const paginatedAllergens = allergenFilters.slice(
        allergenPage * ALLERGEN_ITEMS_PER_PAGE,
        (allergenPage + 1) * ALLERGEN_ITEMS_PER_PAGE
    );

    // Pagination for dietary filters
    const totalDietaryPages = Math.ceil(dietaryFilters.length / DIETARY_ITEMS_PER_PAGE);
    const paginatedDietary = dietaryFilters.slice(
        dietaryPage * DIETARY_ITEMS_PER_PAGE,
        (dietaryPage + 1) * DIETARY_ITEMS_PER_PAGE
    );

    const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setQuery(value);
        onSearch(value);
    }, [onSearch]);

    const handleClear = useCallback(() => {
        setQuery("");
        onSearch("");
        setIsSearchExpanded(false);
    }, [onSearch]);

    const toggleSearch = useCallback(() => {
        if (isSearchExpanded) {
            // When closing, clear the input
            handleClear();
            // Wait for animation to complete before collapsing
            setTimeout(() => {
                setIsSearchExpanded(false);
            }, 50);
        } else {
            // When opening, expand immediately
            setIsSearchExpanded(true);
        }
    }, [isSearchExpanded, handleClear]);

    const toggleFilters = useCallback(() => {
        setShowFilters(prev => !prev);
    }, []);

    const handleFilterToggle = useCallback((filterId: string) => {
        onFilterToggle?.(filterId);
    }, [onFilterToggle]);

    const handleFilterTypeChange = useCallback((type: "dietary" | "allergens") => {
        setFilterType(type);
        setAllergenPage(0);
        setDietaryPage(0);
    }, []);

    // Swipe handling for pages
    const [touchStart, setTouchStart] = useState(0);
    const [touchEnd, setTouchEnd] = useState(0);

    const handleTouchStart = (e: React.TouchEvent) => {
        setTouchStart(e.targetTouches[0].clientX);
        setTouchEnd(e.targetTouches[0].clientX);
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        setTouchEnd(e.targetTouches[0].clientX);
    };

    const handleTouchEnd = () => {
        const swipeDistance = touchStart - touchEnd;

        // Very easy swipe - just 20px movement in any direction
        if (Math.abs(swipeDistance) > 20) {
            if (swipeDistance > 0) {
                // Swipe left - next page
                if (filterType === "allergens" && allergenPage < totalAllergenPages - 1) {
                    setAllergenPage(prev => prev + 1);
                } else if (filterType === "dietary" && dietaryPage < totalDietaryPages - 1) {
                    setDietaryPage(prev => prev + 1);
                }
            } else {
                // Swipe right - previous page
                if (filterType === "allergens" && allergenPage > 0) {
                    setAllergenPage(prev => prev - 1);
                } else if (filterType === "dietary" && dietaryPage > 0) {
                    setDietaryPage(prev => prev - 1);
                }
            }
        }

        // Reset touch state
        setTouchStart(0);
        setTouchEnd(0);
    };

    // Filter tabs to show
    const tabs = [
        { id: "popular", name: t("tabs.popular"), show: hasPopularItems },
        { id: "menus", name: t("tabs.menus"), show: hasMenus },
    ].filter(tab => tab.show);

    return (
        <div className="overflow-x-hidden overflow-y-hidden" style={{ contain: 'layout' }}>
            {/* Main Row: Search Icon, Filter Icon, and Tabs */}
            <div className="flex items-center gap-2 relative overflow-visible px-6 pt-4 pb-2 min-h-[60px]">
                {/* Search Button - Stays in same position, icon changes, same size as filter */}
                <button
                    onClick={toggleSearch}
                    className="p-3 rounded-2xl bg-white hover:bg-gray-50 transition-colors shadow-sm h-11 w-11 flex-shrink-0 relative z-10 flex items-center justify-center"
                    aria-label={isSearchExpanded ? msg("Cerrar búsqueda") : t("searchLabel")}
                >
                    <div className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-in-out ${
                        isSearchExpanded ? 'opacity-0 rotate-90 scale-0' : 'opacity-100 rotate-0 scale-100'
                    }`}>
                        <Search className="w-5 h-5 text-gray-700" />
                    </div>
                    <div className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-in-out ${
                        isSearchExpanded ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-0'
                    }`}>
                        <X className="w-5 h-5 text-gray-700" />
                    </div>
                </button>

                {/* Search Input - Expands simultaneously with tabs collapse, fully hidden when collapsed */}
                <div className={`relative transition-all duration-300 ease-in-out ${
                    isSearchExpanded 
                        ? 'flex-1 opacity-100 min-w-0 pointer-events-auto max-w-full' 
                        : 'w-0 opacity-0 min-w-0 pointer-events-none max-w-0'
                }`} style={{ contain: 'layout', overflow: 'visible' }}>
                    <div className={`relative transition-opacity duration-300 ${
                        isSearchExpanded ? 'opacity-100' : 'opacity-0'
                    }`}>
                        <input
                            type="text"
                            value={query}
                            onChange={handleChange}
                            placeholder={placeholder || t("searchPlaceholder")}
                            autoFocus={isSearchExpanded}
                            className="w-full pl-4 pr-10 h-11 rounded-2xl border-none bg-white shadow-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-gray-300 flex items-center"
                            style={{ lineHeight: '44px' }}
                        />
                        <button
                            onClick={handleClear}
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-gray-700"
                        >
                            <Search className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Filter Button - Moves along with expanding search, same size as search button */}
                <button
                    onClick={toggleFilters}
                    className={`relative p-3 rounded-2xl transition-colors shadow-sm h-11 w-11 flex-shrink-0 flex items-center justify-center ${
                        showFilters || activeFilters.length > 0
                            ? 'bg-gray-900 text-white'
                            : 'bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                    aria-label={msg("Filtros")}
                >
                    <SlidersHorizontal className="w-5 h-5" />
                    {activeFilters.length > 0 && (
                        <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-semibold">
                            {activeFilters.length}
                        </span>
                    )}
                </button>

                {/* Tabs - Collapse width simultaneously with search expansion, delayed opacity on reappearance, hide when filters are active */}
                {tabs.length > 0 && (
                    <div className={`flex items-center gap-2 justify-end ${
                        isSearchExpanded || activeFilters.length > 0
                            ? 'opacity-0 translate-x-8 pointer-events-none w-0 min-w-0 overflow-hidden flex-none transition-all duration-300 ease-in-out'
                            : 'opacity-100 translate-x-0 flex-1 min-w-0 transition-[opacity] duration-300 ease-in-out delay-100'
                    }`}>
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                onClick={() => onTabClick(tab.id)}
                                className={`px-6 py-3 rounded-2xl font-bold text-sm transition-all duration-200 shadow-sm ${
                                    activeTab === tab.id
                                        ? 'bg-gray-900 text-white'
                                        : 'bg-white text-gray-600 hover:bg-gray-50'
                                }`}
                            >
                                {tab.name}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Filter Panel */}
            <div className={`overflow-visible transition-all duration-300 ease-in-out ${
                showFilters ? 'max-h-[400px] opacity-100 mt-3 pb-2' : 'max-h-0 opacity-0 mt-0 pb-0'
            }`}>
                <div
                    className="bg-white rounded-2xl border border-gray-200 shadow-sm mx-6"
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Filter Type Tabs */}
                    <div className="flex gap-2 px-4 pt-3">
                        <button
                            onClick={() => handleFilterTypeChange("dietary")}
                            className={`flex-1 pb-3 text-sm font-semibold transition-colors border-b-2 ${
                                filterType === "dietary"
                                    ? "text-gray-900 border-gray-900"
                                    : "text-gray-500 border-transparent"
                            }`}
                        >
                            {t("filterTypes.dietary")}
                        </button>
                        <button
                            onClick={() => handleFilterTypeChange("allergens")}
                            className={`flex-1 pb-3 text-sm font-semibold transition-colors border-b-2 ${
                                filterType === "allergens"
                                    ? "text-gray-900 border-gray-900"
                                    : "text-gray-500 border-transparent"
                            }`}
                        >
                            {t("filterTypes.allergens")}
                        </button>
                    </div>

                    {/* Separator line */}
                    <div className="border-b border-gray-200 mx-4"></div>

                    {/* Filter Content */}
                    <div
                        className="px-4 pt-3 pb-2 flex flex-col"
                        onTouchStart={handleTouchStart}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                    >
                        {filterType === "dietary" ? (
                            <div className="grid grid-cols-3 gap-2 w-full">
                                {paginatedDietary.map((filter) => (
                                    <button
                                        key={filter.id}
                                        onClick={() => handleFilterToggle(filter.id)}
                                        className={`h-[40px] px-2 rounded-xl text-xs font-medium transition-all duration-200 ${
                                            activeFilters.includes(filter.id)
                                                ? "bg-gray-900 text-white"
                                                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                        }`}
                                    >
                                        {filter.name}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <div className="grid grid-cols-6 gap-2 w-full">
                                {paginatedAllergens.map((allergen) => (
                                    <button
                                        key={allergen.id}
                                        onClick={() => handleFilterToggle(allergen.id)}
                                        className={`h-[40px] aspect-square rounded-xl transition-all duration-200 flex items-center justify-center p-2 ${
                                            activeFilters.includes(allergen.id)
                                                ? "bg-gray-900"
                                                : "bg-gray-100 hover:bg-gray-200"
                                        }`}
                                    >
                                        <AllergenIcon
                                            allergen={allergen.id}
                                            size={20}
                                            variant="outline"
                                            className={activeFilters.includes(allergen.id) ? "brightness-0 invert" : ""}
                                        />
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* Bottom Row: Pagination Dots and Info */}
                        <div className="flex items-center justify-between mt-4 h-[20px]">
                            {/* Left side - Info button (only for allergens) */}
                            <div className="flex-1">
                                {filterType === "allergens" && (
                                    <button
                                        onClick={() => setAllergenModalOpen(true)}
                                        className="flex items-center gap-1 text-xs text-gray-600 hover:text-gray-900 transition-colors h-[20px] mb-1"
                                    >
                                        <Info className="h-3 w-3" />
                                        <span>{t("moreInfo")}</span>
                                    </button>
                                )}
                            </div>

                            {/* Center - Pagination Dots */}
                            <div className="flex-1 flex justify-center h-[20px] items-center">
                                {((filterType === "allergens" && totalAllergenPages > 1) ||
                                    (filterType === "dietary" && totalDietaryPages > 1)) && (
                                    <div className="flex gap-2">
                                        {Array.from({
                                            length: filterType === "allergens" ? totalAllergenPages : totalDietaryPages
                                        }).map((_, index) => (
                                            <button
                                                key={index}
                                                onClick={() => {
                                                    if (filterType === "allergens") {
                                                        setAllergenPage(index);
                                                    } else {
                                                        setDietaryPage(index);
                                                    }
                                                }}
                                                className={`h-1.5 rounded-full transition-all duration-200 ${
                                                    (filterType === "allergens" ? allergenPage : dietaryPage) === index
                                                        ? "bg-gray-900 w-6"
                                                        : "bg-gray-300 w-1.5"
                                                }`}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Right side - Empty for balance */}
                            <div className="flex-1"></div>
                        </div>
                    </div>

                    {/* Clear Filters */}
                    {activeFilters.length > 0 && (
                        <div className="px-4 pb-3">
                            <button
                                onClick={onFiltersClear}
                                className="w-full py-2 text-sm font-medium text-red-600 hover:text-red-700 transition-colors"
                            >
                                {t("clearAll")} ({activeFilters.length})
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Allergen Information Modal */}
            <AllergenModal
                open={allergenModalOpen}
                onOpenChange={setAllergenModalOpen}
            />
        </div>
    );
}
