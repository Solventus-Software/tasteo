"use client";

import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ChevronDown, ChevronUp, ArrowLeft, X, Check } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

import { useCartStore, type AnyCartItem } from '@/lib/store/cart-store';
import { useSession } from '@/lib/hooks/use-session';
import { usePublicRestaurantConvex } from '@/lib/hooks/use-public-menu';
import { useCancelOrder, useCreatePendingOrder, useUpdateOrderPaymentMethod } from '@/lib/hooks/use-guest-orders';
import { StripeElementsModal } from '@/components/restaurant/stripe-elements-modal';
import { formatCurrency } from '@/lib/utils/currency';
import { toast } from 'sonner';

export function CheckoutView() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const t = useTranslations('checkout');

  // State management
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);
  const [createdForKey, setCreatedForKey] = useState<string | null>(null);
  const [isCartLoading, setIsCartLoading] = useState(true);

  // Tip system state
  const [showTipOptions, setShowTipOptions] = useState(false);
  const [tipAmount, setTipAmount] = useState(0);
  const [customTipInput, setCustomTipInput] = useState('');
  const [showCustomTip, setShowCustomTip] = useState(false);
  const [hasInteractedWithTip, setHasInteractedWithTip] = useState(false);

  // Email system state
  const [email, setEmail] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [showEmailInput, setShowEmailInput] = useState(false);

  // Create pending order mutation (now using Convex)
  const createPendingOrderMutation = useCreatePendingOrder();

  // Get cart and session data
  const { items, getTotalPrice } = useCartStore();
  const { guestToken, canOrder, sessionStatus } = useSession(slug);

  // Get restaurant data using Convex
  const { restaurant } = usePublicRestaurantConvex(slug);

  // Conditional cash payment based on restaurant settings
  const enableCashPayment = restaurant?.can_pay_cash ?? false;
  const enableCardPayment = restaurant?.can_pay_card ?? false;
  const canPay = enableCashPayment || enableCardPayment;
  const updateOrderPaymentMethod = useUpdateOrderPaymentMethod();
  const cancelOrder = useCancelOrder();

  // Redirect if ordering is disabled or table payment is disabled
  useEffect(() => {
    if (restaurant && (!restaurant.can_order || !restaurant.can_pay_table)) {
      router.push(`/${slug}/menu`);
    }
  }, [restaurant, slug, router]);

  // Handle cart loading state
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsCartLoading(false);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  // Calculate values first
  const subtotalPrice = getTotalPrice();
  const totalPrice = subtotalPrice + tipAmount;

  // The same cart always asks for the same order, also after a reload. Every
  // added line has its own id, so a later identical order gets a new key.
  const idempotencyKey = useMemo(
    () => [...items.map((item) => `${item.id}x${item.quantity}:${item.totalPrice}`), `tip${tipAmount}`].join('|'),
    [items, tipAmount]
  );

  // Track checkout start only once
  const hasTrackedCheckoutStart = useRef(false);
  useEffect(() => {
    if (items.length > 0 && !hasTrackedCheckoutStart.current) {
      hasTrackedCheckoutStart.current = true;
    }
  }, [items.length, totalPrice]);

  const canProceed = canOrder && items.length > 0 && guestToken && restaurant;
  const isDataLoading = isCartLoading || !restaurant;

  // Tip calculation functions
  const calculatePercentageTip = (percentage: number) => {
    return Math.round(subtotalPrice * percentage);
  };

  const handleTipSelection = (percentage: number, closeOptions = true) => {
    const tip = calculatePercentageTip(percentage);
    setTipAmount(tip);
    setHasInteractedWithTip(true);

    // Track tip selection for analytics

    if (closeOptions) {
      setShowTipOptions(false);
    }
    setShowCustomTip(false);
  };

  const getSelectedTipPercentage = () => {
    if (tipAmount === 0) return null;
    const fivePercent = calculatePercentageTip(0.05);
    const tenPercent = calculatePercentageTip(0.10);

    if (Math.abs(tipAmount - fivePercent) < 0.01) return 0.05;
    if (Math.abs(tipAmount - tenPercent) < 0.01) return 0.10;
    return 'custom';
  };

  const handleCustomTip = () => {
    // Typed in euros, kept in cents like every other amount.
    const customAmount = parseFloat(customTipInput.replace(',', '.')) || 0;
    setTipAmount(Math.max(0, Math.round(customAmount * 100)));
    setHasInteractedWithTip(true);

    // Track custom tip selection for analytics

    setShowCustomTip(false);
    setShowTipOptions(false);
    setCustomTipInput('');
  };

  const closeCustomTip = () => {
    setShowCustomTip(false);
    setCustomTipInput('');
  };

  const resetTipKeepOpen = () => {
    setTipAmount(0);
    setHasInteractedWithTip(true);

    // Track no tip selection for analytics

    setShowCustomTip(false);
    setCustomTipInput('');
  };

  // Email functions
  const handleEmailClick = () => {
    setShowEmailInput(true);
  };

  const confirmEmail = () => {
    if (emailInput.trim()) {
      setEmail(emailInput.trim());
    }
    setShowEmailInput(false);
    setEmailInput('');
  };

  const closeEmailInput = () => {
    setShowEmailInput(false);
    setEmailInput('');
  };

  const removeEmail = () => {
    setEmail('');
    setShowEmailInput(false);
    setEmailInput('');
  };

  // Helper function to create cart data for order creation - now supports both item types
  const createOrderCartData = useCallback(() => {
    if (!restaurant || !guestToken) {
      throw new Error('Missing restaurant or guest token');
    }

    return {
      items: items.map(item => {
        if (item.type === 'item') {
          return {
            type: 'item' as const,
            menu_item_id: item.menuItemId,
            name: item.name,
            quantity: item.quantity,
            unit_price: item.price / item.quantity,
            total_price: item.totalPrice,
            selected_options: item.options?.reduce((acc: { [groupId: string]: string[] }, option) => {
              if (!acc[option.groupId]) acc[option.groupId] = [];
              for (let i = 0; i < option.quantity; i++) {
                acc[option.groupId].push(option.optionId);
              }
              return acc;
            }, {} as { [groupId: string]: string[] }) || {},
            special_instructions: null
          };
        } else {
          // Structured menu
          return {
            type: 'structured_menu' as const,
            structured_menu_id: item.structuredMenuId,
            name: item.name,
            quantity: item.quantity,
            unit_price: item.price / item.quantity,
            total_price: item.totalPrice,
            courses: item.courses?.map(course => ({
              id: course.id,
              name: course.name,
              selectedItems: course.selectedItems?.map(selectedItem => ({
                id: selectedItem.id,
                name: selectedItem.name,
                allergens: selectedItem.allergens || [],
                selected_options: selectedItem.options?.reduce((acc: { [groupId: string]: string[] }, option) => {
                  if (!acc[option.groupId]) acc[option.groupId] = [];
                  for (let i = 0; i < option.quantity; i++) {
                    acc[option.groupId].push(option.optionId);
                  }
                  return acc;
                }, {} as { [groupId: string]: string[] }) || {}
              })) || []
            })) || [],
            special_instructions: null
          };
        }
      }),
      total: totalPrice,
      tipAmount: tipAmount
    };
  }, [items, restaurant, guestToken, totalPrice, tipAmount]);

  // Handle "Pedir" button - creates order once and opens payment modal
  const handlePedir = useCallback(async () => {
    if (!canProceed) return;
    const isSameCart = createdForKey === idempotencyKey;

    // If we already have an order, just reopen the modal
    if (createdOrderId && isSameCart && enableCardPayment) {
      setShowCheckoutModal(true);
      return;
    }

    setIsCreatingOrder(true);

    // Without card payments there is nothing to choose: the guest pays the staff.
    const startPayment = async (orderId: string) => {
      if (enableCardPayment) {
        setShowCheckoutModal(true);
        return;
      }
      await updateOrderPaymentMethod.mutateAsync({ orderId, guestToken: guestToken!, paymentMethod: 'cash' });
      router.push(`/${slug}/order-success?order_id=${orderId}&payment_method=cash`);
    };

    try {
      if (createdOrderId && isSameCart) {
        await startPayment(createdOrderId);
        return;
      }
      if (createdOrderId) {
        // The guest went back and changed the cart: the old, unpaid order goes.
        await cancelOrder
          .mutateAsync({ orderId: createdOrderId, guestToken: guestToken! })
          .catch((error) => console.error('Could not drop the previous order:', error));
      }

      const orderCartData = createOrderCartData();

      // Create pending order for Stripe payments (no paymentMethod specified)
      const result = await createPendingOrderMutation.mutateAsync({
        restaurantId: restaurant!.id,
        guestToken: guestToken!,
        idempotencyKey, // Prevent duplicate orders on retry
        cartData: orderCartData,
        customerEmail: email || undefined
      });

      if (result.success && result.orderId) {
        setCreatedOrderId(result.orderId);
        setCreatedForKey(idempotencyKey);

        // Store complete order data in localStorage for order history and success page
        const completeOrderData = {
          orderId: result.orderId,
          orderCode: result.orderCode, // Restaurant-specific 3-digit code
          totalAmount: totalPrice, // This includes tip
          subtotalAmount: subtotalPrice, // Cart total without tip
          tipAmount: tipAmount,
          paymentStatus: 'pending' as const,
          paymentMethod: 'unknown' as const, // Will be updated on payment success
          status: 'pending' as const, // Initial order status
          restaurantSlug: restaurant!.slug,
          customerEmail: email || undefined,
          createdAt: new Date().toISOString(),
          cartItems: items.map(item => {
            if (item.type === 'structured_menu') {
              return {
                id: item.id,
                structured_menu_id: item.structuredMenuId,
                name: item.name,
                price: item.price,
                quantity: item.quantity,
                courses: item.courses
              };
            } else {
              return {
                id: item.id,
                menuItemId: item.menuItemId,
                name: item.name,
                price: item.price,
                image_url: item.image_url,
                quantity: item.quantity,
                options: item.options
              };
            }
          })
        };

        // Store in a temporary location for this order
        localStorage.setItem(`order_${result.orderId}`, JSON.stringify(completeOrderData));

        await startPayment(result.orderId);
      } else {
        throw new Error(result.message || 'Failed to create order');
      }
    } catch (error: unknown) {
      console.error('Error creating pending order:', error);
      // Check for SESSION_CLOSED error from the server
      const errorData = (error as { data?: { code?: string } })?.data;
      if (errorData?.code === "SESSION_CLOSED") {
        toast.error(t('errors.sessionClosed'));
      } else {
        toast.error(getErrorMessage(error));
      }
    } finally {
      setIsCreatingOrder(false);
    }
  }, [canProceed, createdOrderId, createOrderCartData, restaurant, guestToken, createPendingOrderMutation, email, items, subtotalPrice, tipAmount, totalPrice, idempotencyKey, createdForKey, cancelOrder, t, enableCardPayment, updateOrderPaymentMethod, router, slug]);

  // Close checkout modal (but keep orderId for reopening)
  const handleCloseCheckoutModal = useCallback(() => {
    setShowCheckoutModal(false);
    // Don't reset createdOrderId here - keep it for modal reopening
  }, []);

  // Reset orderId on unmount or navigation
  useEffect(() => {
    return () => {
      // Component unmounting, clean up
      setCreatedOrderId(null);
    };
  }, []);

  // Create modal cart data - now supports both item types for Stripe
  const modalCartData = useMemo(() => {

    return {
      items: items.map(item => {
        if (item.type === 'item') {
          return {
            menuItemId: item.menuItemId,
            name: item.name,
            price: item.totalPrice,
            quantity: item.quantity,
            selectedOptions: item.options?.reduce((acc: { [groupId: string]: string[] }, option) => {
              if (!acc[option.groupId]) acc[option.groupId] = [];
              for (let i = 0; i < option.quantity; i++) {
                acc[option.groupId].push(option.optionId);
              }
              return acc;
            }, {} as { [groupId: string]: string[] }) || {}
          };
        } else {
          // Structured menu - simplified for Stripe modal
          return {
            menuItemId: item.structuredMenuId, // Use structured menu ID as menuItemId
            name: item.name,
            price: item.totalPrice,
            quantity: item.quantity,
            selectedOptions: {} // Structured menus don't have simple option selections
          };
        }
      }),
      total: totalPrice,
      tipAmount: tipAmount,
      email: email
    };
  }, [items, totalPrice, tipAmount, email]);

  return (
    <>
      <div className="min-h-screen bg-white">
        {/* Header with Back Button */}
        <div className="bg-white border-b border-gray-100 px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.back()}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-gray-600" />
            </button>
            <h1 className="text-lg font-medium text-gray-900">
              {t('title')}
            </h1>
          </div>
        </div>

        {/* Session Closed Banner */}
        {sessionStatus && sessionStatus !== "active" && (
          <div className="mx-4 mt-3 rounded-xl bg-red-50 border border-red-200 p-4">
            <h3 className="font-semibold text-red-800 text-sm">{t('errors.sessionClosedTitle')}</h3>
            <p className="text-red-700 text-xs mt-1">{t('errors.sessionClosedDescription')}</p>
            <button
              onClick={() => router.push(`/${slug}/menu`)}
              className="mt-3 w-full bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-sm font-medium transition-colors"
            >
              {t('errors.backToMenu')}
            </button>
          </div>
        )}

        <div className="px-4 py-3 space-y-3">
          {/* Total Card - Top Right */}
          <div className="relative flex justify-end rounded-xl bg-gray-50">
            {/* Email Display - Absolute Top Left */}
            {email && (
              <div className="absolute top-3 left-4 text-xs text-gray-600">
                {email}
              </div>
            )}

            {/* Total - Top Right */}
            <div className="px-4 pt-8 pb-3 min-w-[160px]">
              <div className="text-right">
                <p className="text-xs text-gray-500 mb-1">{t('total')}</p>
                <p className="text-3xl font-bold text-gray-900">
                  {formatCurrency(totalPrice)}
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons Row with Sliding Tip System */}
          <div className="relative overflow-hidden">
            <div className={`flex gap-2 transition-transform duration-300 ease-in-out ${showTipOptions ? '-translate-x-full' : 'translate-x-0'}`}>
              {/* Email Receipt Button */}
              <button
                onClick={() => {
                  if (email) {
                    removeEmail(); // Remove email if already set
                  } else {
                    handleEmailClick(); // Show email input
                  }
                }}
                className={`flex-1 rounded-full py-3 px-4 font-medium text-sm transition-colors ${
                  email
                    ? 'bg-green-50 border border-green-500 text-green-700'
                    : 'bg-black text-white hover:bg-gray-800'
                }`}
              >
                {t('addEmail')}
              </button>

              {/* Tip Button */}
              <button
                onClick={() => {
                  if (tipAmount === 0 && !hasInteractedWithTip) {
                    handleTipSelection(0.05, false); // Apply 5% but keep options open only on first interaction
                    setHasInteractedWithTip(true);
                  }
                  setShowTipOptions(true);
                }}
                className={`flex-1 border rounded-full py-3 px-4 font-medium text-sm transition-colors ${
                  tipAmount > 0
                    ? 'bg-green-50 border-green-500 text-green-700'
                    : 'border-black text-black hover:bg-gray-50'
                }`}
              >
                {tipAmount > 0 ? `${t('tip')}: ${formatCurrency(tipAmount)}` : t('addTip')}
              </button>
            </div>

            {/* Sliding Tip Options */}
            <div className={`absolute inset-0 grid grid-cols-4 gap-2 transition-transform duration-300 ease-in-out ${showTipOptions ? 'translate-x-0' : 'translate-x-full'}`}>
              {/* Close Button */}
              <button
                onClick={() => setShowTipOptions(false)}
                className="bg-gray-100 text-gray-700 rounded-full py-3 px-2 font-medium text-sm hover:bg-gray-200 transition-colors flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>

              {/* 5% Tip */}
              <button
                onClick={() => {
                  if (getSelectedTipPercentage() === 0.05) {
                    resetTipKeepOpen(); // Remove tip but keep pills open
                  } else {
                    handleTipSelection(0.05); // Apply 5% tip
                  }
                }}
                className={`rounded-full py-3 px-2 font-medium text-xs transition-colors ${
                  getSelectedTipPercentage() === 0.05
                    ? 'bg-green-500 border border-green-500 text-white'
                    : 'bg-white border border-black text-black hover:bg-gray-50'
                }`}
              >
                5%
              </button>

              {/* 10% Tip */}
              <button
                onClick={() => {
                  if (getSelectedTipPercentage() === 0.10) {
                    resetTipKeepOpen(); // Remove tip but keep pills open
                  } else {
                    handleTipSelection(0.10); // Apply 10% tip
                  }
                }}
                className={`rounded-full py-3 px-2 font-medium text-xs transition-colors ${
                  getSelectedTipPercentage() === 0.10
                    ? 'bg-green-500 border border-green-500 text-white'
                    : 'bg-white border border-black text-black hover:bg-gray-50'
                }`}
              >
                10%
              </button>

              {/* Other/Custom Button */}
              <button
                onClick={() => {
                  if (getSelectedTipPercentage() === 'custom') {
                    resetTipKeepOpen(); // Remove tip but keep pills open
                  } else {
                    setShowCustomTip(true); // Open custom input
                  }
                }}
                className={`rounded-full py-3 px-2 font-medium text-xs transition-colors ${
                  getSelectedTipPercentage() === 'custom'
                    ? 'bg-green-500 border border-green-500 text-white'
                    : 'bg-white border border-black text-black hover:bg-gray-50'
                }`}
              >
                {t('other')}
              </button>
            </div>

            {/* Custom Tip Input Overlay - No Animation, White Background */}
            {showCustomTip && (
              <div className="absolute inset-0 bg-white flex gap-2">
                {/* Input Pill */}
                <div className="flex-1 bg-white border border-black rounded-full flex items-center px-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={customTipInput}
                    onChange={(e) => setCustomTipInput(e.target.value)}
                    className="w-full bg-transparent outline-none text-xs font-medium text-center"
                    autoFocus
                  />
                  <span className="text-xs font-medium text-gray-600 ml-1">€</span>
                </div>

                {/* Confirm Pill - Smaller */}
                <button
                  onClick={handleCustomTip}
                  className="w-12 bg-black border border-black rounded-full flex items-center justify-center hover:bg-gray-800 transition-colors"
                >
                  <Check className="w-4 h-4 text-white" />
                </button>

                {/* Close Pill - Smaller */}
                <button
                  onClick={closeCustomTip}
                  className="w-12 bg-white border border-black rounded-full flex items-center justify-center hover:bg-gray-50 transition-colors"
                >
                  <X className="w-4 h-4 text-black" />
                </button>
              </div>
            )}

            {/* Email Input Overlay - No Animation, White Background */}
            {showEmailInput && (
              <div className="absolute inset-0 bg-white flex gap-2">
                {/* Email Input Pill */}
                <div className="flex-1 bg-white border border-black rounded-full flex items-center px-4">
                  <input
                    type="email"
                    placeholder="your@email.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="w-full bg-transparent outline-none text-sm font-medium"
                    autoFocus
                  />
                </div>

                {/* Confirm Pill */}
                <button
                  onClick={confirmEmail}
                  className="w-12 bg-black border border-black rounded-full flex items-center justify-center hover:bg-gray-800 transition-colors"
                >
                  <Check className="w-4 h-4 text-white" />
                </button>

                {/* Close Pill */}
                <button
                  onClick={closeEmailInput}
                  className="w-12 bg-white border border-black rounded-full flex items-center justify-center hover:bg-gray-50 transition-colors"
                >
                  <X className="w-4 h-4 text-black" />
                </button>
              </div>
            )}
          </div>

          {/* Compact Cart Items */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden max-h-[55vh] pb-20">
            {isDataLoading ? (
              <div className="flex justify-center py-6">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-gray-900"></div>
              </div>
            ) : items.length === 0 ? (
              <div className="text-center py-6 text-gray-500">
                <p className="text-sm">{t('emptyCart')}</p>
              </div>
            ) : (
              <div className="space-y-0">
                {items.map((item, index) => (
                  <CartItemRow key={item.id} item={item} isLast={index === items.length - 1} />
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Fixed Order Button */}
        <div className="fixed bottom-0 left-0 right-0 p-4">
          {restaurant && !canPay && (
            <p className="mb-2 text-center text-sm text-gray-600">{t('noPaymentMethods')}</p>
          )}
          <button
            onClick={handlePedir}
            disabled={!canProceed || !canPay || isCreatingOrder}
            className="w-full bg-brand-gradient disabled:cursor-not-allowed text-white py-4 rounded-2xl font-medium text-base shadow-lg hover:shadow-xl transition-all"
          >
            {isCreatingOrder ? t('processing') : t('placeOrder')}
          </button>
        </div>
      </div>

      {/* Stripe Elements Modal */}
      {showCheckoutModal && createdOrderId && restaurant && (
        <StripeElementsModal
          isOpen={showCheckoutModal}
          onClose={handleCloseCheckoutModal}
          restaurantSlug={slug}
          cartData={modalCartData}
          enableCashPayment={enableCashPayment}
          restaurant={restaurant}
          guestToken={guestToken}
          orderId={createdOrderId}
        />
      )}
    </>
  );
}

// Compact CartItemRow Component with minimal design
interface CartItemRowProps {
  item: AnyCartItem;
  isLast: boolean;
}

function CartItemRow({ item, isLast }: CartItemRowProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  // Calculate pricing based on item type
  const totalItemPrice = item.totalPrice;
  const hasOptions = item.type === 'item' && item.options?.length > 0;
  const hasSelections = item.type === 'structured_menu';
  const isExpandable = hasOptions || hasSelections;
  const basePricePerUnit = item.price;

  return (
    <div className={`py-3 ${!isLast ? 'border-b border-gray-100' : ''}`}>
      {/* Main Item Row - Clickable */}
      <div
        className={`flex items-center gap-3 ${isExpandable ? 'cursor-pointer hover:bg-gray-50' : ''} -mx-4 px-4 py-1 rounded-lg transition-colors`}
        onClick={() => isExpandable && setIsExpanded(!isExpanded)}
      >
        {/* Item Image */}
        {item.type === 'item' && item.image_url && (
          <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0">
            <Image
              src={item.image_url}
              alt={item.name}
              width={40}
              height={40}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Item Details */}
        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-gray-900 text-sm truncate">{item.name}</h3>
          {item.quantity > 1 && (
            <p className="text-xs text-gray-500">x{item.quantity}</p>
          )}
        </div>

        {/* Total Price (base + options) */}
        <div className="text-right">
          <p className="font-medium text-gray-900 text-sm">{formatCurrency(totalItemPrice)}</p>
        </div>

        {/* Expand Arrow - always reserve space for alignment */}
        <div className="ml-1 w-4 flex justify-center">
          {isExpandable && (
            isExpanded ? (
              <ChevronUp className="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-400" />
            )
          )}
        </div>
      </div>

      {/* Expandable Details - for items with options */}
      {hasOptions && isExpanded && item.type === 'item' && (
        <div className="mt-2 pl-13 space-y-1">
          {/* Base Price - no label, just the price */}
          <div className="flex justify-end text-xs">
            <span className="text-gray-700">{formatCurrency(basePricePerUnit)}</span>
          </div>

          {/* Options */}
          {item.options?.map((option, index) => (
            <div key={index} className="flex justify-between text-xs">
              <span className="text-gray-500">
                {option.optionName}
                {option.quantity > 1 && ` x${option.quantity}`}
              </span>
              <span className="text-gray-700">
                +{formatCurrency(option.priceAdjustment * option.quantity)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Expandable Details - for structured menus */}
      {hasSelections && isExpanded && item.type === 'structured_menu' && (
        <div className="mt-2 space-y-2">
          {/* Base Price */}
          <div className="flex justify-end text-xs">
            <span className="text-gray-700">{formatCurrency(basePricePerUnit)}</span>
          </div>

          {/* Courses and Selected Items */}
          {item.courses?.map((course, courseIndex) => (
            <div key={courseIndex} className="space-y-1">
              {/* Course Name */}
              <div className="text-xs font-medium text-gray-700">
                {course.name}
              </div>

              {/* Selected Items in Course */}
              {course.selectedItems?.map((selectedItem, itemIndex) => (
                <div key={`${courseIndex}-${itemIndex}`} className="space-y-0.5">
                  {/* Item Name */}
                  <div className="text-xs text-gray-600 pl-1">
                    • {selectedItem.name}
                  </div>

                  {/* Item Options with Price Adjustments */}
                  {selectedItem.options && selectedItem.options.length > 0 && (
                    <div className="pl-6 space-y-0.5">
                      {selectedItem.options.map((option, optIndex) => (
                        <div key={optIndex} className="flex justify-between text-xs">
                          <span className="text-gray-500">
                            {option.optionName}
                            {option.quantity > 1 && ` x${option.quantity}`}
                          </span>
                          {option.priceAdjustment !== 0 && (
                            <span className="text-gray-700">
                              {option.priceAdjustment > 0 ? '+' : ''}{formatCurrency(option.priceAdjustment * option.quantity)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
