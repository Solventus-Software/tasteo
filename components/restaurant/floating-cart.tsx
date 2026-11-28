"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/hooks/use-session";
import { useCartStore } from "@/lib/store/cart-store";
import { CartDrawer } from "./cart-drawer";
import { useTableOrders } from "@/lib/hooks/use-guest-orders";
import { formatCurrency } from "@/lib/utils/currency";

interface FloatingCartProps {
    restaurant: {
        id: string;
        name: string;
        slug: string;
        can_order?: boolean;
        can_pay_table?: boolean;
    } | null;
    className?: string;
}

export function FloatingCart({
    restaurant,
    className,
}: FloatingCartProps) {
    const t = useTranslations("cart.floatingCart");
    const router = useRouter();

    // Cart drawer state
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);

    // Check for active session
    const { canOrder, hasActiveSession, guestToken } = useSession(restaurant?.slug || "");

    // Get cart state
    const { getTotalItems, getTotalPrice } = useCartStore();
    const itemCount = getTotalItems();
    const totalPrice = getTotalPrice();

    // Get user orders count from server (via Convex)
    const tableOrdersData = useTableOrders(
        (!!restaurant?.slug && !!guestToken) ? guestToken : undefined
    );

    // Get order count from server data
    const orderCount = Array.isArray(tableOrdersData) ? tableOrdersData.length : 0;

    // Only show if restaurant allows ordering AND user has active session
    const shouldShow = restaurant?.can_order && hasActiveSession && canOrder;

    // Don't render if no valid session for ordering
    if (!shouldShow) {
        return null;
    }

    // Handle orders button click
    const handleOrdersClick = (e: React.MouseEvent) => {
        e.stopPropagation(); // Prevent opening cart drawer
        router.push(`/${restaurant?.slug}/orders`);
    };

    return (
        <>
            <div
                className={cn(
                    "fixed bottom-6 left-4 right-4 z-50",
                    "bg-white/50 backdrop-blur-sm border border-white/30",
                    "rounded-3xl shadow-2xl",
                    "transition-all duration-500 ease-in-out",
                    "cursor-pointer select-none",
                    "active:scale-95",
                    "h-[4.25rem] flex items-center justify-between px-6",
                    className,
                )}
                onClick={() => {
                    setIsDrawerOpen(true);
                }}
                role="button"
                aria-label={t("cartLabel", { count: itemCount })}
            >
            {/* Left: Orders Button */}
            <div className="w-20 flex justify-start">
                <button
                    onClick={handleOrdersClick}
                    className="relative flex flex-col items-center p-2 rounded-xl transition-colors"
                    aria-label={t("viewOrders")}
                >
                    <div className="relative">
                      <svg className="text-red-300" xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="#161618" viewBox="0 0 256 256"><path d="M72,104a8,8,0,0,1,8-8h96a8,8,0,0,1,0,16H80A8,8,0,0,1,72,104Zm8,40h96a8,8,0,0,0,0-16H80a8,8,0,0,0,0,16ZM232,56V208a8,8,0,0,1-11.58,7.15L192,200.94l-28.42,14.21a8,8,0,0,1-7.16,0L128,200.94,99.58,215.15a8,8,0,0,1-7.16,0L64,200.94,35.58,215.15A8,8,0,0,1,24,208V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56Zm-16,0H40V195.06l20.42-10.22a8,8,0,0,1,7.16,0L96,199.06l28.42-14.22a8,8,0,0,1,7.16,0L160,199.06l28.42-14.22a8,8,0,0,1,7.16,0L216,195.06Z"></path></svg>
                        {/* Order count badge */}
                        {orderCount > 0 && (
                            <div className="absolute -top-2 -right-[0.45rem] h-4 w-4 bg-[#161618] rounded-full flex items-center justify-center">
                                <span className="text-white text-[10px] font-semibold">
                                    {Math.min(orderCount, 9)}
                                </span>
                            </div>
                        )}
                    </div>
                    <span className="text-[#161618] text-[10px] font-medium mt-1 leading-none">
                        {t("orders")}
                    </span>
                </button>
            </div>

            {/* Center: Cart Button */}
            <div className="absolute left-1/2 transform -translate-x-1/2 -translate-y-4">
                <button className="relative h-14 w-14 rounded-2xl bg-brand-gradient border-0 shadow-xl transition-all duration-200 ease-out active:scale-95 flex items-center justify-center">
                  <ShoppingBag className="w-6 h-6 text-white" strokeWidth={2} />
                </button>
                {/* Item count badge */}
                {itemCount > 0 && (
                    <div className="absolute -top-2 -right-2 h-6 w-6 bg-red-500 rounded-full flex items-center justify-center shadow-lg border-2 border-white">
                        <span className="text-white text-xs font-bold">
                            {Math.min(itemCount, 99)}
                        </span>
                    </div>
                )}
            </div>

            {/* Right: Price Display */}
            <div className="flex flex-col w-20 items-end">
                <span className="text-gray-800 text-xs font-medium">{t("total")}</span>
                <span className="text-gray-800 text-lg font-bold truncate">
                    {formatCurrency(totalPrice)}
                </span>
            </div>
            </div>

            {/* Cart Drawer */}
            <CartDrawer
                isOpen={isDrawerOpen}
                onClose={() => {
                    setIsDrawerOpen(false);
                }}
            />
        </>
    );
}
