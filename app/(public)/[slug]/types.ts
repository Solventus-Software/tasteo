export interface OrderItem {
  id: string;
  menuItemId?: string;
  structured_menu_id?: string;
  name: string;
  price: number;
  image_url?: string;
  quantity: number;
  options?: Array<{
    groupId: string;
    groupName: string;
    optionId: string;
    optionName: string;
    priceAdjustment: number;
    quantity: number;
  }>;
  // Structured menu details
  courses?: Array<{
    id: string;
    name: string;
    selectedItems: Array<{
      id: string;
      name: string;
      allergens: string[];
      options?: Array<{
        groupId: string;
        groupName: string;
        optionId: string;
        optionName: string;
        priceAdjustment: number;
        quantity: number;
      }>;
    }>;
  }>;
}

export interface UserOrder {
  /** Cents still to pay. */
  remainingDue?: number;
  orderId: string;
  orderCode?: string;
  totalAmount: number;
  subtotalAmount?: number;
  tipAmount?: number;
  paymentStatus: 'paid' | 'pending' | 'authorized';
  paymentMethod: 'card' | 'cash';
  status?: 'pending' | 'accepted' | 'preparing' | 'ready' | 'delivered' | 'cancelled' | 'completed';
  restaurantSlug: string;
  customerEmail?: string;
  createdAt: string;
  cartItems?: OrderItem[];
  isUserOrder?: boolean; // Flag to identify if this order belongs to the current user
}

export interface StoredOrderData {
  orderId: string;
  orderCode?: string;
  totalAmount: number;
  subtotalAmount?: number;
  tipAmount?: number;
  paymentStatus: 'paid' | 'pending' | 'authorized';
  paymentMethod: 'card' | 'cash';
  status?: 'pending' | 'accepted' | 'preparing' | 'ready' | 'delivered' | 'cancelled' | 'completed';
  customerEmail?: string;
  cartItems?: OrderItem[];
}