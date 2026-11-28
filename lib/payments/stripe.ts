import Stripe from 'stripe';

let client: Stripe | undefined;

/** Created on first use: Stripe is optional, so importing this must not need a key. */
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  client ??= new Stripe(key, { apiVersion: '2025-08-27.basil' });
  return client;
}

// Types for guest order checkout
export interface OrderItem {
  type: 'item';
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  selectedOptions: { [groupId: string]: string[] };
}

export interface OrderStructuredMenu {
  type: 'structured_menu';
  structuredMenuId: string;
  name: string;
  price: number;
  quantity: number;
  courses: {
    id: string;
    name: string;
    selectedItems: {
      id: string;
      name: string;
      allergens: string[];
    }[];
  }[];
}

export type OrderCartItem = OrderItem | OrderStructuredMenu;

export interface GuestOrderData {
  restaurantSlug: string;
  restaurantId: string;
  guestToken: string;
  customerEmail?: string;
  customerName?: string;
  items: OrderCartItem[];
  total: number;
}