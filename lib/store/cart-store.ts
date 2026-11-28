import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { GuestOrderData, OrderCartItem } from "@/lib/payments/stripe";

export interface CartItem {
    id: string; // Unique ID for this cart item (not just menu item ID)
    type: 'item'; // Type discriminator
    menuItemId: string; // Original menu item ID
    name: string;
    price: number;
    image_url?: string;
    quantity: number;
    options: CartItemOption[];
    totalPrice: number; // Base price + option adjustments * quantity
    restaurantSlug: string;
}

export interface StructuredMenuCartItem {
    id: string; // Unique ID for this cart item
    type: 'structured_menu'; // Type discriminator
    structuredMenuId: string; // Original structured menu ID
    name: string;
    description?: string;
    price: number;
    quantity: number;
    totalPrice: number; // price * quantity
    restaurantSlug: string;
    courses: StructuredMenuCourse[];
}

export interface StructuredMenuCourse {
    id: string;
    name: string;
    description?: string;
    selectedItems: StructuredMenuCourseItem[];
}

export interface StructuredMenuCourseItem {
    id: string;
    name: string;
    description?: string;
    image_url?: string;
    allergens?: string[];
    options?: CartItemOption[];
}

// Union type for all cart items
export type AnyCartItem = CartItem | StructuredMenuCartItem;

// Pending order state for cancellation window
export interface PendingOrder {
    orderId: string;
    items: AnyCartItem[];
    timestamp: number;
    restaurantSlug: string;
}

export interface CartItemOption {
    groupId: string;
    groupName: string;
    optionId: string;
    optionName: string;
    priceAdjustment: number;
    quantity: number;
}

interface CartStore {
    items: AnyCartItem[];
    restaurantSlug: string | null;
    pendingOrder: PendingOrder | null;

    // Actions
    addItem: (item: Omit<CartItem, "id" | "totalPrice">) => void;
    addStructuredMenu: (menu: Omit<StructuredMenuCartItem, "id" | "totalPrice">) => void;
    removeItem: (itemId: string) => void;
    updateItemQuantity: (itemId: string, quantity: number) => void;
    clearCart: () => void;
    setRestaurant: (slug: string) => void;

    // Pending order actions (for cancellation window)
    setPendingOrder: (order: PendingOrder) => void;
    clearPendingOrder: () => void;
    restoreFromPendingOrder: () => void;

    // Getters
    getTotalItems: () => number;
    getTotalPrice: () => number;
    getItemsByMenuItemId: (menuItemId: string) => CartItem[];
    getStructuredMenusByMenuId: (structuredMenuId: string) => StructuredMenuCartItem[];

    // Checkout
    createOrderData: (guestToken: string, restaurantId: string, customerInfo?: { email?: string; name?: string }) => GuestOrderData;
}

const calculateTotalPrice = (
    basePrice: number,
    options: CartItemOption[],
    quantity: number,
): number => {
    const optionPriceAdjustment = options.reduce((sum, option) => {
        return sum + option.priceAdjustment * option.quantity;
    }, 0);

    return (basePrice + optionPriceAdjustment) * quantity;
};

// Calculate total price for structured menu including all option adjustments
const calculateStructuredMenuTotalPrice = (
    basePrice: number,
    courses: StructuredMenuCourse[],
    quantity: number,
): number => {
    const optionPriceAdjustment = courses.reduce((courseSum, course) => {
        const courseOptionsTotal = course.selectedItems.reduce((itemSum, item) => {
            const itemOptionsTotal = (item.options || []).reduce((optSum, option) => {
                return optSum + option.priceAdjustment * option.quantity;
            }, 0);
            return itemSum + itemOptionsTotal;
        }, 0);
        return courseSum + courseOptionsTotal;
    }, 0);

    return (basePrice + optionPriceAdjustment) * quantity;
};

const generateCartItemId = (): string => {
    return `cart_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

// Helper function to compare if two structured menu selections are identical
const areStructuredMenuSelectionsEqual = (courses1: StructuredMenuCourse[], courses2: StructuredMenuCourse[]): boolean => {
    if (courses1.length !== courses2.length) return false;

    for (let i = 0; i < courses1.length; i++) {
        const course1 = courses1[i];
        const course2 = courses2[i];

        if (course1.id !== course2.id) return false;
        if (course1.selectedItems.length !== course2.selectedItems.length) return false;

        // Compare selected items including their options
        // First sort by item id to ensure consistent comparison
        const sortedItems1 = course1.selectedItems.slice().sort((a, b) => a.id.localeCompare(b.id));
        const sortedItems2 = course2.selectedItems.slice().sort((a, b) => a.id.localeCompare(b.id));

        for (let j = 0; j < sortedItems1.length; j++) {
            const item1 = sortedItems1[j];
            const item2 = sortedItems2[j];

            // Compare item IDs
            if (item1.id !== item2.id) return false;

            // Compare item options if they exist
            const options1 = item1.options || [];
            const options2 = item2.options || [];

            if (!areOptionsEqual(options1, options2)) return false;
        }
    }

    return true;
};

// Helper function to compare if two option arrays are identical
const areOptionsEqual = (options1: CartItemOption[], options2: CartItemOption[]): boolean => {
    if (options1.length !== options2.length) return false;
    
    // Sort both arrays to ensure consistent comparison
    const sorted1 = [...options1].sort((a, b) => `${a.groupId}-${a.optionId}`.localeCompare(`${b.groupId}-${b.optionId}`));
    const sorted2 = [...options2].sort((a, b) => `${a.groupId}-${a.optionId}`.localeCompare(`${b.groupId}-${b.optionId}`));
    
    return sorted1.every((option1, index) => {
        const option2 = sorted2[index];
        return option1.groupId === option2.groupId &&
               option1.optionId === option2.optionId &&
               option1.quantity === option2.quantity;
    });
};

export const useCartStore = create<CartStore>()(
    persist(
        (set, get) => ({
            items: [],
            restaurantSlug: null,
            pendingOrder: null,

            addItem: (newItem) => {
                set((state) => {
                    // If different restaurant, clear cart first
                    if (
                        state.restaurantSlug &&
                        state.restaurantSlug !== newItem.restaurantSlug
                    ) {
                        const cartItemId = generateCartItemId();
                        const totalPrice = calculateTotalPrice(
                            newItem.price,
                            newItem.options,
                            newItem.quantity,
                        );

                        const cartItem: CartItem = {
                            ...newItem,
                            type: 'item',
                            id: cartItemId,
                            totalPrice,
                        };

                        return {
                            items: [cartItem],
                            restaurantSlug: newItem.restaurantSlug,
                        };
                    }

                    // Check if item with same menu item ID and options already exists
                    const existingItemIndex = state.items.findIndex(item =>
                        item.type === 'item' && item.menuItemId === newItem.menuItemId &&
                        areOptionsEqual(item.options, newItem.options)
                    );

                    if (existingItemIndex !== -1) {
                        // Update existing item quantity
                        const updatedItems = [...state.items];
                        const existingItem = updatedItems[existingItemIndex];
                        const newQuantity = existingItem.quantity + newItem.quantity;
                        const newTotalPrice = calculateTotalPrice(
                            newItem.price,
                            newItem.options,
                            newQuantity,
                        );

                        updatedItems[existingItemIndex] = {
                            ...existingItem,
                            quantity: newQuantity,
                            totalPrice: newTotalPrice,
                        };

                        return {
                            ...state,
                            items: updatedItems,
                        };
                    } else {
                        // Add new item
                        const cartItemId = generateCartItemId();
                        const totalPrice = calculateTotalPrice(
                            newItem.price,
                            newItem.options,
                            newItem.quantity,
                        );

                        const cartItem: CartItem = {
                            ...newItem,
                            type: 'item',
                            id: cartItemId,
                            totalPrice,
                        };

                        return {
                            items: [...state.items, cartItem],
                            restaurantSlug: newItem.restaurantSlug,
                        };
                    }
                });
            },

            addStructuredMenu: (newMenu) => {
                set((state) => {
                    // If different restaurant, clear cart first
                    if (
                        state.restaurantSlug &&
                        state.restaurantSlug !== newMenu.restaurantSlug
                    ) {
                        const cartItemId = generateCartItemId();
                        const totalPrice = calculateStructuredMenuTotalPrice(
                            newMenu.price,
                            newMenu.courses,
                            newMenu.quantity
                        );

                        const cartItem: StructuredMenuCartItem = {
                            ...newMenu,
                            type: 'structured_menu',
                            id: cartItemId,
                            totalPrice,
                        };

                        return {
                            items: [cartItem],
                            restaurantSlug: newMenu.restaurantSlug,
                        };
                    }

                    // Check if structured menu with same ID and selections already exists
                    const existingItemIndex = state.items.findIndex(item =>
                        item.type === 'structured_menu' &&
                        (item as StructuredMenuCartItem).structuredMenuId === newMenu.structuredMenuId &&
                        areStructuredMenuSelectionsEqual(
                            (item as StructuredMenuCartItem).courses,
                            newMenu.courses
                        )
                    );

                    if (existingItemIndex !== -1) {
                        // Update existing structured menu quantity
                        const updatedItems = [...state.items];
                        const existingItem = updatedItems[existingItemIndex] as StructuredMenuCartItem;
                        const newQuantity = existingItem.quantity + newMenu.quantity;
                        const newTotalPrice = calculateStructuredMenuTotalPrice(
                            newMenu.price,
                            newMenu.courses,
                            newQuantity
                        );

                        updatedItems[existingItemIndex] = {
                            ...existingItem,
                            quantity: newQuantity,
                            totalPrice: newTotalPrice,
                        };

                        return {
                            ...state,
                            items: updatedItems,
                        };
                    } else {
                        // Add new structured menu
                        const cartItemId = generateCartItemId();
                        const totalPrice = calculateStructuredMenuTotalPrice(
                            newMenu.price,
                            newMenu.courses,
                            newMenu.quantity
                        );

                        const cartItem: StructuredMenuCartItem = {
                            ...newMenu,
                            type: 'structured_menu',
                            id: cartItemId,
                            totalPrice,
                        };

                        return {
                            items: [...state.items, cartItem],
                            restaurantSlug: newMenu.restaurantSlug,
                        };
                    }
                });
            },

            removeItem: (itemId) => {
                set((state) => ({
                    items: state.items.filter((item) => item.id !== itemId),
                }));
            },

            updateItemQuantity: (itemId, quantity) => {
                if (quantity <= 0) {
                    get().removeItem(itemId);
                    return;
                }

                set((state) => ({
                    items: state.items.map((item) => {
                        if (item.id === itemId) {
                            if (item.type === 'item') {
                                return {
                                    ...item,
                                    quantity,
                                    totalPrice: calculateTotalPrice(
                                        item.price,
                                        item.options,
                                        quantity,
                                    ),
                                };
                            } else if (item.type === 'structured_menu') {
                                return {
                                    ...item,
                                    quantity,
                                    totalPrice: calculateStructuredMenuTotalPrice(
                                        item.price,
                                        item.courses,
                                        quantity,
                                    ),
                                };
                            }
                        }
                        return item;
                    }),
                }));
            },

            clearCart: () => {
                set({ items: [], restaurantSlug: null });
            },

            setRestaurant: (slug) => {
                set((state) => {
                    // If changing restaurant, clear cart
                    if (state.restaurantSlug && state.restaurantSlug !== slug) {
                        return { items: [], restaurantSlug: slug };
                    }
                    return { restaurantSlug: slug };
                });
            },

            setPendingOrder: (order) => {
                set({ pendingOrder: order });
            },

            clearPendingOrder: () => {
                set({ pendingOrder: null });
            },

            restoreFromPendingOrder: () => {
                const { pendingOrder } = get();
                if (!pendingOrder) return;

                // Deep clone items to avoid mutation issues
                const restoredItems = pendingOrder.items.map(item => ({ ...item }));

                set({
                    items: restoredItems,
                    restaurantSlug: pendingOrder.restaurantSlug,
                    pendingOrder: null,
                });
            },

            getTotalItems: () => {
                return get().items.reduce(
                    (sum, item) => sum + item.quantity,
                    0,
                );
            },

            getTotalPrice: () => {
                return get().items.reduce(
                    (sum, item) => sum + item.totalPrice,
                    0,
                );
            },

            getItemsByMenuItemId: (menuItemId) => {
                return get().items.filter(
                    (item) => item.type === 'item' && (item as CartItem).menuItemId === menuItemId,
                ) as CartItem[];
            },

            getStructuredMenusByMenuId: (structuredMenuId) => {
                return get().items.filter(
                    (item) => item.type === 'structured_menu' && (item as StructuredMenuCartItem).structuredMenuId === structuredMenuId,
                ) as StructuredMenuCartItem[];
            },

            createOrderData: (guestToken, restaurantId, customerInfo) => {
                const state = get();
                
                if (!state.restaurantSlug) {
                    throw new Error('No restaurant selected');
                }
                
                if (state.items.length === 0) {
                    throw new Error('Cart is empty');
                }

                // Convert cart items to order format
                const orderItems: OrderCartItem[] = state.items.map(item => {
                    if (item.type === 'item') {
                        const cartItem = item as CartItem;
                        return {
                            type: 'item',
                            menuItemId: cartItem.menuItemId,
                            name: cartItem.name,
                            price: cartItem.price + cartItem.options.reduce((sum, opt) => sum + opt.priceAdjustment * opt.quantity, 0),
                            quantity: cartItem.quantity,
                            selectedOptions: cartItem.options.reduce((acc, option) => {
                                if (!acc[option.groupId]) {
                                    acc[option.groupId] = [];
                                }
                                // Add option IDs the number of times they were selected
                                for (let i = 0; i < option.quantity; i++) {
                                    acc[option.groupId].push(option.optionId);
                                }
                                return acc;
                            }, {} as { [groupId: string]: string[] }),
                        };
                    } else {
                        // Handle structured menu as separate type
                        const structuredMenu = item as StructuredMenuCartItem;

                        if (!structuredMenu.courses) {
                            console.error('❌ ERROR: structuredMenu.courses is undefined!', {
                                structuredMenuKeys: Object.keys(structuredMenu),
                                originalItem: item
                            });
                            throw new Error(`Structured menu missing courses data: ${structuredMenu.name}`);
                        }

                        return {
                            type: 'structured_menu',
                            structuredMenuId: structuredMenu.structuredMenuId,
                            name: structuredMenu.name,
                            price: structuredMenu.price,
                            quantity: structuredMenu.quantity,
                            courses: structuredMenu.courses?.map(course => ({
                                id: course.id,
                                name: course.name,
                                selectedItems: course.selectedItems?.map(selectedItem => ({
                                    id: selectedItem.id,
                                    name: selectedItem.name,
                                    allergens: selectedItem.allergens || [],
                                    options: selectedItem.options?.map(option => ({
                                        groupId: option.groupId,
                                        groupName: option.groupName,
                                        optionId: option.optionId,
                                        optionName: option.optionName,
                                        priceAdjustment: option.priceAdjustment,
                                        quantity: option.quantity
                                    })) || []
                                })) || []
                            })) || []
                        };
                    }
                });

                return {
                    restaurantSlug: state.restaurantSlug,
                    restaurantId, // Include restaurant ID from parameter
                    guestToken,
                    customerEmail: customerInfo?.email,
                    customerName: customerInfo?.name,
                    items: orderItems,
                    total: state.getTotalPrice(),
                };
            },
        }),
        {
            name: "tasteo-cart-storage",
            // Only persist for the current session, not across restaurant visits
            partialize: (state) => ({
                items: state.items,
                restaurantSlug: state.restaurantSlug,
            }),
        },
    ),
);
