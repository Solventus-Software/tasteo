"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Category {
    id: string;
    name: string;
}

interface CategoryTabsProps {
    categories: Category[];
    activeTab: string;
    onTabClick: (categoryId: string) => void;
}

export function CategoryTabs({
    categories,
    activeTab,
    onTabClick,
}: CategoryTabsProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const [currentTabIndex, setCurrentTabIndex] = useState(0);
    const isManualTabClickRef = useRef(false);

    // Find current tab index from activeTab id
    const getCurrentTabIndex = useCallback(() => {
        const index = categories.findIndex((cat) => cat.id === activeTab);
        return index >= 0 ? index : 0;
    }, [categories, activeTab]);

    // Update when activeTab changes
    useEffect(() => {
        // Skip updates during manual tab clicks to prevent conflicts
        if (isManualTabClickRef.current) return;

        const newIndex = getCurrentTabIndex();
        setCurrentTabIndex(newIndex);

        // Auto-scroll tab into view - use instant scroll to avoid interrupting main scroll
        if (tabRefs.current[newIndex] && containerRef.current) {
            const tab = tabRefs.current[newIndex];
            const container = containerRef.current;
            const tabLeft = tab!.offsetLeft;
            const tabWidth = tab!.offsetWidth;
            const containerWidth = container.offsetWidth;
            const scrollLeft = container.scrollLeft;
            
            // Only scroll if tab is not fully visible
            const tabRight = tabLeft + tabWidth;
            const visibleLeft = scrollLeft;
            const visibleRight = scrollLeft + containerWidth;
            
            if (tabLeft < visibleLeft || tabRight > visibleRight) {
                // Use instant scroll instead of smooth to not interrupt main scroll
                const targetScroll = tabLeft - (containerWidth / 2) + (tabWidth / 2);
                container.scrollLeft = targetScroll;
            }
        }
    }, [activeTab, categories, getCurrentTabIndex]);

    const activateTab = (index: number) => {
        const categoryId = categories[index]?.id;
        if (!categoryId) return;

        // Set manual click flag to prevent scroll-based updates
        isManualTabClickRef.current = true;

        setCurrentTabIndex(index);

        // Scroll to the corresponding category section
        const categoryElement = document.getElementById(
            `category-${categoryId}`,
        );
        if (categoryElement) {
            const offset = 120; // Account for sticky header height
            const elementPosition = categoryElement.getBoundingClientRect().top;
            const offsetPosition =
                elementPosition + window.pageYOffset - offset;

            window.scrollTo({
                top: offsetPosition,
                behavior: "smooth",
            });
        }

        // Smoothly scroll tab into view
        tabRefs.current[index]?.scrollIntoView({
            behavior: "smooth",
            inline: "center",
            block: "nearest",
        });

        // Track category click for analytics

        // Notify parent component
        onTabClick(categoryId);

        // Reset flag after scroll animation completes (1.5s timeout)
        setTimeout(() => {
            isManualTabClickRef.current = false;
        }, 1500);
    };

    return (
        <div className="sticky -top-24 z-50 bg-restaurant-background/95 backdrop-blur-md border-b border-gray-100">
            <div className="py-3">
                <div
                    ref={containerRef}
                    className="flex overflow-x-auto scrollbar-hide px-4 gap-2"
                    style={{
                        WebkitOverflowScrolling: "touch",
                    }}
                >
                    {categories.map((category, index) => {
                        const isActive = index === currentTabIndex;
                        
                        return (
                            <button
                                key={category.id}
                                ref={(el) => {
                                    tabRefs.current[index] = el;
                                }}
                                className={`
                                    px-6 py-2.5
                                    whitespace-nowrap transition-all duration-200
                                    flex-shrink-0 rounded-xl font-medium text-sm
                                    ${isActive
                                        ? 'bg-gray-900 text-white shadow-sm'
                                        : 'bg-transparent text-gray-600 hover:bg-gray-100'
                                    }
                                `}
                                onClick={() => activateTab(index)}
                            >
                                {category.name}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
